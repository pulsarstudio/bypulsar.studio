import type { APIRoute } from "astro";
import { PRIVATE_HEADERS, tokenFor } from "../../../lib/proposals/http";
import { download } from "../../../lib/proposals/store";

export const GET: APIRoute = async ({ params, cookies }) => {
  const slug = params.slug ?? "";
  try {
    const file = await download(slug, tokenFor(cookies, slug));
    if (!file) return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(file.bytes.length),
        "Content-Disposition": `attachment; filename="${file.name.replace(/[^\w.-]/g, "-")}"`,
      },
    });
  } catch (error) {
    console.error("[proposals] download", error);
    return new Response("Unavailable", { status: 503, headers: PRIVATE_HEADERS });
  }
};
