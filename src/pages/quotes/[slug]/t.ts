import type { APIRoute } from "astro";
import { body, json, sameOrigin, tokenFor } from "../../../lib/proposals/http";
import { track } from "../../../lib/proposals/store";

export const POST: APIRoute = async ({ params, request, cookies }) => {
  if (!sameOrigin(request)) return json({ ok: false }, 403);
  const slug = params.slug ?? "";
  const { events } = await body(request);

  try {
    const ok = await track(slug, tokenFor(cookies, slug), events);
    return json({ ok }, ok ? 200 : 401);
  } catch (error) {
    console.error("[proposals] track", error);
    return json({ ok: false }, 503);
  }
};
