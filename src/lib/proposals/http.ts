// Firebase Hosting forwards one cookie only, the one named `__session`, so
// every unlocked proposal of this browser lives in it: { slug: token }.

import type { AstroCookies } from "astro";
import { proposals } from "../../config";

const COOKIE = "__session";
const MAX_PROPOSALS = 5;

export const PRIVATE_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
};

// A quote's demo is a small page of its own, shown in a frame of the quote.
// `sandbox` keeps it apart from the site: no cookies, no reach into the page.
export const EMBED_HEADERS: Record<string, string> = {
  ...PRIVATE_HEADERS,
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:",
};

function tokens(cookies: AstroCookies): Record<string, string> {
  try {
    const raw = cookies.get(COOKIE)?.value;
    if (!raw) return {};
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, token]) => typeof token === "string")) as Record<string, string>;
  } catch {
    return {};
  }
}

export const tokenFor = (cookies: AstroCookies, slug: string): string | undefined => tokens(cookies)[slug];

export function keepToken(cookies: AstroCookies, slug: string, token: string): void {
  const kept = Object.entries(tokens(cookies)).filter(([other]) => other !== slug);
  const value = Object.fromEntries([...kept.slice(-(MAX_PROPOSALS - 1)), [slug, token]]);
  cookies.set(COOKIE, Buffer.from(JSON.stringify(value)).toString("base64url"), {
    path: "/quotes",
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: "lax",
    maxAge: proposals.sessionDays * 86_400,
  });
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...PRIVATE_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });

export async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = (await request.json()) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A browser only posts here from our own pages; anything else is refused. */
export function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

export const viewerOf = (request: Request) => ({
  userAgent: request.headers.get("user-agent") ?? undefined,
  country: request.headers.get("x-country-code") ?? request.headers.get("x-appengine-country") ?? undefined,
});
