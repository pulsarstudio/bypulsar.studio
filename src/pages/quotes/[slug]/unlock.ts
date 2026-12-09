import type { APIRoute } from "astro";
import { body, json, keepToken, sameOrigin, viewerOf } from "../../../lib/proposals/http";
import { unlock } from "../../../lib/proposals/store";

export const POST: APIRoute = async ({ params, request, cookies }) => {
  if (!sameOrigin(request)) return json({ ok: false, reason: "invalid" }, 403);
  const { code } = await body(request);
  const slug = params.slug ?? "";

  try {
    const result = await unlock(slug, typeof code === "string" ? code : "", viewerOf(request));
    if (!result.ok) return json(result, result.reason === "locked" ? 429 : 401);
    keepToken(cookies, slug, result.token);
    return json({ ok: true });
  } catch (error) {
    console.error("[proposals] unlock", error);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
};
