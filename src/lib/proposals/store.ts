// Private quotes: who may open one, what it presents (the services the client
// asked us to quote, and the PDF with the price), and what each viewer did. Server only; a browser never talks to Firebase here.
//
// Firestore
//   proposals/{slug}                 title, client, intro, lang, services, pdfPath, archived
//   proposals/{slug}/access/{id}     label (who the code was given to), salt, hash, revoked
//   proposals/{slug}/events/{id}     type, data, accessId, label, session, at
//   proposalSessions/{sha256(token)} slug, accessId, label, expiresAt
//   proposalAttempts/{slug}          failed unlocks, for the lock
// Storage
//   proposals/{slug}/{version}.pdf

import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { proposals as settings, services as studioServices } from "../../config";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "../../i18n/dict";
import { bucket, db } from "./firebase";

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const SLUG = /^[a-z0-9][a-z0-9-]{2,62}$/;
const RESERVED = new Set(["admin", "api"]);
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_DECK_BYTES = 12 * 1024 * 1024;
const MAX_EVENTS_PER_SESSION = 5_000;
const MAX_EVENTS_PER_CALL = 40;
const STATS_EVENTS = 5_000;

export const VIEWER_EVENTS = ["slide", "end", "click", "cta"] as const;
export type ViewerEventType = (typeof VIEWER_EVENTS)[number];
export type EventType = ViewerEventType | "unlock" | "unlock_fail" | "open" | "download";

export interface QuoteService {
  /** A service of the studio: `i18nKey` in config.ts → services. */
  key: string;
  /** What this service means for this client, in our own words. */
  note: string;
}

export interface Quote {
  slug: string;
  title: string;
  client: string;
  intro: string;
  lang: Locale;
  services: QuoteService[];
  hasPdf: boolean;
  hasDeck: boolean;
}

export interface Session {
  id: string;
  slug: string;
  accessId: string;
  label: string;
}

export const isSlug = (value: unknown): value is string =>
  typeof value === "string" && SLUG.test(value) && !RESERVED.has(value);

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const normalizeCode = (code: string) => code.trim().toLowerCase().replace(/\s+/g, "");
const proposalRef = (slug: string) => db().collection("proposals").doc(slug);
const sessionRef = (token: string) => db().collection("proposalSessions").doc(sha256(token));
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : undefined);

function generateCode(): string {
  const bytes = randomBytes(12);
  const chars = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((part) => part.join("")).join("-");
}

async function hashCode(code: string, salt: Buffer): Promise<Buffer> {
  return scrypt(normalizeCode(code), salt, 32);
}

function logEvent(slug: string, type: EventType, session: Partial<Session> | null, data: Record<string, unknown> = {}) {
  return proposalRef(slug).collection("events").add({
    type,
    data,
    accessId: session?.accessId ?? null,
    label: session?.label ?? null,
    session: session?.id ?? null,
    at: FieldValue.serverTimestamp(),
  });
}

// ─── Unlock ────────────────────────────────────────────────────────

export type Unlock = { ok: true; token: string } | { ok: false; reason: "invalid" | "locked" };

async function recentFailures(slug: string): Promise<number> {
  const snap = await db().collection("proposalAttempts").doc(slug).get();
  const since = Date.now() - settings.lockMinutes * 60_000;
  return ((snap.data()?.fails as number[] | undefined) ?? []).filter((at) => at > since).length;
}

async function recordFailure(slug: string): Promise<void> {
  const ref = db().collection("proposalAttempts").doc(slug);
  const since = Date.now() - settings.lockMinutes * 60_000;
  await db().runTransaction(async (tx) => {
    const fails = (((await tx.get(ref)).data()?.fails as number[] | undefined) ?? []).filter((at) => at > since);
    tx.set(ref, { fails: [...fails, Date.now()].slice(-50) });
  });
}

/**
 * The same answer for a wrong code and for a proposal that does not exist,
 * after the same work: the page never says which slugs are real.
 */
export async function unlock(
  slug: string,
  code: string,
  viewer: { userAgent?: string; country?: string },
): Promise<Unlock> {
  if (!isSlug(slug) || typeof code !== "string" || code.length === 0 || code.length > 200) {
    return { ok: false, reason: "invalid" };
  }
  if ((await recentFailures(slug)) >= settings.maxFailedUnlocks) return { ok: false, reason: "locked" };

  const proposal = await proposalRef(slug).get();
  const live = proposal.exists && proposal.data()?.archived !== true;
  const accesses = live ? (await proposalRef(slug).collection("access").where("revoked", "==", false).get()).docs : [];

  let match: { id: string; label: string } | null = null;
  for (const access of accesses) {
    const { salt, hash, label } = access.data() as { salt: string; hash: string; label: string };
    const given = await hashCode(code, Buffer.from(salt, "hex"));
    const kept = Buffer.from(hash, "hex");
    if (given.length === kept.length && timingSafeEqual(given, kept)) match = { id: access.id, label };
  }
  if (accesses.length === 0) await hashCode(code, Buffer.alloc(16));

  if (!match) {
    await recordFailure(slug);
    if (live) await logEvent(slug, "unlock_fail", null, { country: viewer.country });
    return { ok: false, reason: "invalid" };
  }

  const token = randomBytes(32).toString("base64url");
  const session: Session = { id: sha256(token).slice(0, 16), slug, accessId: match.id, label: match.label };
  await sessionRef(token).set({
    slug,
    accessId: match.id,
    label: match.label,
    events: 0,
    userAgent: clip(viewer.userAgent, 300) ?? null,
    country: clip(viewer.country, 8) ?? null,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + settings.sessionDays * 86_400_000),
  });
  await logEvent(slug, "unlock", session, { userAgent: clip(viewer.userAgent, 300), country: clip(viewer.country, 8) });
  return { ok: true, token };
}

// ─── Open ──────────────────────────────────────────────────────────

async function sessionOf(slug: string, token: string | undefined): Promise<Session | null> {
  if (!isSlug(slug) || !token || token.length > 100) return null;
  const snap = await sessionRef(token).get();
  const data = snap.data();
  if (!data || data.slug !== slug) return null;
  if ((data.expiresAt as Timestamp).toMillis() < Date.now()) return null;
  return { id: snap.id.slice(0, 16), slug, accessId: data.accessId as string, label: data.label as string };
}

function quoteOf(slug: string, data: FirebaseFirestore.DocumentData): Quote {
  return {
    slug,
    title: (data.title as string | undefined) ?? "",
    client: (data.client as string | undefined) ?? "",
    intro: (data.intro as string | undefined) ?? "",
    lang: LOCALES.some((locale) => locale.code === data.lang) ? (data.lang as Locale) : DEFAULT_LOCALE,
    services: Array.isArray(data.services) ? (data.services as QuoteService[]) : [],
    hasPdf: typeof data.pdfPath === "string",
    hasDeck: typeof data.deckPath === "string",
  };
}

/** The quote's own record, only for a live session of a code that still stands. */
async function allowed(slug: string, token: string | undefined) {
  const session = await sessionOf(slug, token);
  if (!session) return null;

  const [proposal, access] = await Promise.all([
    proposalRef(slug).get(),
    proposalRef(slug).collection("access").doc(session.accessId).get(),
  ]);
  const data = proposal.data();
  if (!data || data.archived === true || !access.exists || access.data()?.revoked !== false) return null;
  return { session, data };
}

/** What the page presents. Records the view. */
export async function open(slug: string, token: string | undefined): Promise<Quote | null> {
  const found = await allowed(slug, token);
  if (!found) return null;
  await logEvent(slug, "open", found.session);
  return quoteOf(slug, found.data);
}

/** The PDF with the price. Records the download. */
export async function download(slug: string, token: string | undefined): Promise<{ bytes: Buffer; name: string } | null> {
  const found = await allowed(slug, token);
  if (!found || typeof found.data.pdfPath !== "string") return null;
  const [bytes] = await bucket().file(found.data.pdfPath).download();
  await logEvent(slug, "download", found.session);
  return { bytes, name: (found.data.pdfName as string | undefined) ?? `${slug}.pdf` };
}

/** The quote's own presentation, when it was published with one. */
export async function deck(slug: string, token: string | undefined): Promise<{ html: string; quote: Quote } | null> {
  const found = await allowed(slug, token);
  if (!found || typeof found.data.deckPath !== "string") return null;
  const [bytes] = await bucket().file(found.data.deckPath).download();
  return { html: bytes.toString("utf8"), quote: quoteOf(slug, found.data) };
}

// ─── Track ─────────────────────────────────────────────────────────

const number = (value: unknown, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : undefined;

function cleanEvent(raw: unknown): { type: ViewerEventType; data: Record<string, unknown> } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { type, data } = raw as { type?: unknown; data?: Record<string, unknown> };
  if (!VIEWER_EVENTS.includes(type as ViewerEventType)) return null;
  const d = typeof data === "object" && data !== null ? data : {};
  switch (type as ViewerEventType) {
    case "slide":
      return { type: "slide", data: { i: number(d.i, 500), n: number(d.n, 500), ms: number(d.ms, 3_600_000) } };
    case "click":
      return { type: "click", data: { href: clip(d.href, 300), text: clip(d.text, 80) } };
    case "cta":
      return { type: "cta", data: { target: clip(d.target, 300) } };
    case "end":
      return { type: "end", data: {} };
  }
}

export async function track(slug: string, token: string | undefined, rawEvents: unknown): Promise<boolean> {
  const session = await sessionOf(slug, token);
  if (!session || !token || !Array.isArray(rawEvents)) return false;

  const events = rawEvents.slice(0, MAX_EVENTS_PER_CALL).map(cleanEvent).filter((event) => event !== null);
  if (events.length === 0) return true;

  const counted = ((await sessionRef(token).get()).data()?.events as number | undefined) ?? 0;
  if (counted + events.length > MAX_EVENTS_PER_SESSION) return false;

  const batch = db().batch();
  for (const event of events) {
    batch.set(proposalRef(slug).collection("events").doc(), {
      ...event,
      accessId: session.accessId,
      label: session.label,
      session: session.id,
      at: FieldValue.serverTimestamp(),
    });
  }
  batch.update(sessionRef(token), { events: FieldValue.increment(events.length) });
  await batch.commit();
  return true;
}

// ─── Admin ─────────────────────────────────────────────────────────

export function isAdmin(key: unknown): boolean {
  if (!settings.adminKeyHash || typeof key !== "string" || key.length < 32 || key.length > 200) return false;
  const given = Buffer.from(sha256(key), "hex");
  const kept = Buffer.from(settings.adminKeyHash, "hex");
  return given.length === kept.length && timingSafeEqual(given, kept);
}

export interface PublishInput {
  slug: string;
  title: string;
  client: string;
  intro: string;
  lang: string;
  services: unknown;
  /** Omitted when republishing keeps the PDF already there. */
  pdf?: Buffer;
  /** A presentation made for this client, shown instead of the site's own. */
  html?: string;
}

function cleanServices(raw: unknown): QuoteService[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(studioServices.map((service) => service.i18nKey));
  return raw
    .filter((entry): entry is { key: string; note?: unknown } => typeof entry === "object" && entry !== null && known.has((entry as { key?: string }).key ?? ""))
    .map((entry) => ({ key: entry.key, note: (clip(entry.note, 1_000) ?? "").trim() }));
}

export async function publish(input: PublishInput) {
  const { slug, pdf } = input;
  const html = input.html?.trim() ? input.html : undefined;
  const title = input.title.trim().slice(0, 200);
  const client = input.client.trim().slice(0, 120);
  const services = cleanServices(input.services);
  if (!isSlug(slug)) throw new Error("bad_slug");
  if (!title || !client) throw new Error("missing_fields");
  if (html && (Buffer.byteLength(html) > MAX_DECK_BYTES || !/<html[\s>]/i.test(html.slice(0, 2_000)))) throw new Error("bad_html");
  if (pdf && (pdf.length > MAX_PDF_BYTES || pdf.subarray(0, 5).toString("latin1") !== "%PDF-")) throw new Error("bad_pdf");

  const ref = proposalRef(slug);
  const existing = await ref.get();
  const previous = existing.data()?.pdfPath as string | undefined;
  const previousDeck = existing.data()?.deckPath as string | undefined;
  if (services.length === 0 && !html && !previousDeck) throw new Error("missing_fields");
  const pdfPath = pdf ? `proposals/${slug}/${Date.now()}.pdf` : previous;
  const deckPath = html ? `proposals/${slug}/${Date.now()}.html` : previousDeck;
  if (html && deckPath) {
    await bucket().file(deckPath).save(html, { contentType: "text/html; charset=utf-8", metadata: { cacheControl: "private, no-store" } });
  }
  if (pdf && pdfPath) {
    await bucket().file(pdfPath).save(pdf, { contentType: "application/pdf", metadata: { cacheControl: "private, no-store" } });
  }

  await ref.set(
    {
      title,
      client,
      intro: input.intro.trim().slice(0, 2_000),
      lang: LOCALES.some((locale) => locale.code === input.lang) ? input.lang : DEFAULT_LOCALE,
      services,
      ...(pdfPath ? { pdfPath, pdfName: `pulsar-${slug}.pdf` } : {}),
      ...(deckPath ? { deckPath } : {}),
      archived: false,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );
  if (pdf && previous) await bucket().file(previous).delete({ ignoreNotFound: true });
  if (html && previousDeck) await bucket().file(previousDeck).delete({ ignoreNotFound: true });
  return { slug, created: !existing.exists };
}

/** A new access code for one person. The code is returned once and never kept. */
export async function grant(slug: string, label: string, code?: string) {
  if (!isSlug(slug) || !(await proposalRef(slug).get()).exists) throw new Error("not_found");
  const who = label.trim().slice(0, 80);
  if (!who) throw new Error("missing_fields");
  const plain = code?.trim() ? normalizeCode(code) : generateCode();
  if (plain.length < 8) throw new Error("weak_code");

  const salt = randomBytes(16);
  const ref = await proposalRef(slug)
    .collection("access")
    .add({
      label: who,
      salt: salt.toString("hex"),
      hash: (await hashCode(plain, salt)).toString("hex"),
      revoked: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  return { id: ref.id, label: who, code: plain };
}

async function endSessions(slug: string, accessId?: string) {
  const sessions = await db().collection("proposalSessions").where("slug", "==", slug).get();
  const batch = db().batch();
  for (const session of sessions.docs) {
    if (!accessId || session.data().accessId === accessId) batch.delete(session.ref);
  }
  await batch.commit();
}

export async function revoke(slug: string, accessId: string) {
  if (!isSlug(slug) || !/^[\w-]{1,64}$/.test(accessId)) throw new Error("not_found");
  await proposalRef(slug).collection("access").doc(accessId).update({ revoked: true });
  await endSessions(slug, accessId);
}

export async function setArchived(slug: string, archived: boolean) {
  if (!isSlug(slug)) throw new Error("not_found");
  await proposalRef(slug).update({ archived });
  if (archived) await endSessions(slug);
}

// ─── Stats ─────────────────────────────────────────────────────────

export interface ViewerStats {
  accessId: string;
  label: string;
  revoked: boolean;
  unlocks: number;
  opens: number;
  sessions: number;
  firstSeen: string | null;
  lastSeen: string | null;
  activeMs: number;
  furthestSlide: number;
  slides: number;
  reachedEnd: boolean;
  downloads: number;
  workClicks: number;
  clicks: { href: string; count: number }[];
  countries: string[];
}

export interface ProposalStats extends Quote {
  archived: boolean;
  updatedAt: string | null;
  failedUnlocks: number;
  slideMs: number[];
  viewers: ViewerStats[];
  recent: { at: string | null; type: string; label: string | null; detail: string }[];
}

const iso = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString() : null);

function detailOf(type: string, data: Record<string, unknown>): string {
  if (type === "slide") return `section ${Number(data.i ?? 0) + 1}/${data.n ?? "?"} · ${Math.round(Number(data.ms ?? 0) / 1000)}s`;
  if (type === "click") return String(data.href ?? "");
  if (type === "cta") return String(data.target ?? "");
  if (type === "unlock" || type === "unlock_fail") return String(data.country ?? "");
  return "";
}

export async function stats(): Promise<ProposalStats[]> {
  const all = await db().collection("proposals").get();
  const result = await Promise.all(
    all.docs.map(async (proposal): Promise<ProposalStats> => {
      const [accesses, events] = await Promise.all([
        proposal.ref.collection("access").get(),
        proposal.ref.collection("events").orderBy("at", "desc").limit(STATS_EVENTS).get(),
      ]);

      const viewers = new Map<string, ViewerStats & { sessionIds: Set<string>; hrefs: Map<string, number> }>();
      for (const access of accesses.docs) {
        viewers.set(access.id, {
          accessId: access.id,
          label: access.data().label as string,
          revoked: access.data().revoked === true,
          unlocks: 0,
          opens: 0,
          sessions: 0,
          firstSeen: null,
          lastSeen: null,
          activeMs: 0,
          furthestSlide: 0,
          slides: 0,
          reachedEnd: false,
          downloads: 0,
          workClicks: 0,
          clicks: [],
          countries: [],
          sessionIds: new Set(),
          hrefs: new Map(),
        });
      }

      let failedUnlocks = 0;
      const slideMs: number[] = [];
      const recent: ProposalStats["recent"] = [];

      for (const doc of events.docs) {
        const event = doc.data() as { type: EventType; data?: Record<string, unknown>; accessId: string | null; label: string | null; session: string | null; at: unknown };
        const data = event.data ?? {};
        const at = iso(event.at);
        if (recent.length < 40 && (event.type !== "slide" || Number(data.ms ?? 0) >= 3_000)) {
          recent.push({ at, type: event.type, label: event.label, detail: detailOf(event.type, data) });
        }
        if (event.type === "unlock_fail") failedUnlocks += 1;

        const viewer = event.accessId ? viewers.get(event.accessId) : undefined;
        if (!viewer) continue;
        if (event.session) viewer.sessionIds.add(event.session);
        if (at) {
          viewer.lastSeen ??= at;
          viewer.firstSeen = at;
        }
        const country = clip(data.country, 8);
        if (country && !viewer.countries.includes(country)) viewer.countries.push(country);

        if (event.type === "unlock") viewer.unlocks += 1;
        if (event.type === "open") viewer.opens += 1;
        if (event.type === "end") viewer.reachedEnd = true;
        if (event.type === "download") viewer.downloads += 1;
        if (event.type === "cta") viewer.workClicks += 1;
        if (event.type === "click" && typeof data.href === "string") {
          viewer.hrefs.set(data.href, (viewer.hrefs.get(data.href) ?? 0) + 1);
        }
        if (event.type === "slide") {
          const i = Number(data.i ?? 0);
          const ms = Number(data.ms ?? 0);
          viewer.activeMs += ms;
          viewer.furthestSlide = Math.max(viewer.furthestSlide, i + 1);
          viewer.slides = Math.max(viewer.slides, Number(data.n ?? 0));
          slideMs[i] = (slideMs[i] ?? 0) + ms;
        }
      }

      return {
        ...quoteOf(proposal.id, proposal.data()),
        archived: proposal.data().archived === true,
        updatedAt: iso(proposal.data().updatedAt),
        failedUnlocks,
        slideMs: Array.from(slideMs, (ms) => ms ?? 0),
        viewers: [...viewers.values()].map(({ sessionIds, hrefs, ...viewer }) => ({
          ...viewer,
          sessions: sessionIds.size,
          clicks: [...hrefs].map(([href, count]) => ({ href, count })).sort((a, b) => b.count - a.count),
        })),
        recent,
      };
    }),
  );
  return result.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}
