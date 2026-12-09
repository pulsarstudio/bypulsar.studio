import type { APIRoute } from "astro";
import { withViewer } from "../../../lib/proposals/embed";
import { FRAMED_HEADERS, PRIVATE_HEADERS, tokenFor } from "../../../lib/proposals/http";
import { deck } from "../../../lib/proposals/store";

export const GET: APIRoute = async ({ params, cookies }) => {
  const slug = params.slug ?? "";
  try {
    const found = await deck(slug, tokenFor(cookies, slug));
    if (!found) return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
    return new Response(await withViewer(found.html, found.quote), {
      headers: { ...FRAMED_HEADERS, "Content-Type": "text/html; charset=utf-8" },
    });
  } catch (error) {
    console.error("[proposals] deck", error);
    return new Response("Unavailable", { status: 503, headers: PRIVATE_HEADERS });
  }
};
