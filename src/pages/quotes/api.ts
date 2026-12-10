import type { APIRoute } from "astro";
import { body, json, sameOrigin } from "../../lib/proposals/http";
import { grant, isAdmin, publish, revoke, setArchived, stats } from "../../lib/proposals/store";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const files = (raw: unknown) =>
  (Array.isArray(raw) ? raw : []).slice(0, 12).map((file) => ({ name: text(file?.name), bytes: Buffer.from(text(file?.data), "base64") }));
const KNOWN_ERRORS = new Set(["bad_slug", "missing_fields", "not_found", "weak_code", "bad_pdf", "bad_asset"]);

export const POST: APIRoute = async ({ request }) => {
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);
  const input = await body(request);
  if (!isAdmin(input.key)) return json({ ok: false, error: "forbidden" }, 403);

  try {
    switch (input.action) {
      case "stats":
        return json({ ok: true, proposals: await stats() });
      case "publish":
        return json({
          ok: true,
          ...(await publish({
            slug: text(input.slug),
            title: text(input.title),
            client: text(input.client),
            intro: text(input.intro),
            lang: text(input.lang),
            services: input.services,
            pdf: text(input.pdf) ? Buffer.from(text(input.pdf), "base64") : undefined,
            blocks: input.blocks,
            assets: files(input.assets),
          })),
        });
      case "grant":
        return json({ ok: true, ...(await grant(text(input.slug), text(input.label), text(input.code) || undefined)) });
      case "revoke":
        await revoke(text(input.slug), text(input.accessId));
        return json({ ok: true });
      case "archive":
        await setArchived(text(input.slug), input.archived === true);
        return json({ ok: true });
      default:
        return json({ ok: false, error: "unknown_action" }, 400);
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (KNOWN_ERRORS.has(code)) return json({ ok: false, error: code }, 400);
    console.error("[proposals] api", error);
    // Only a caller holding the key gets here, so the cause can be told.
    const detail = error instanceof Error ? `${(error as { code?: unknown }).code ?? ""} ${error.message}`.trim().slice(0, 400) : "";
    return json({ ok: false, error: "unavailable", detail }, 503);
  }
};
