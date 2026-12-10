import type { APIRoute } from "astro";
import { EMBED_HEADERS, PRIVATE_HEADERS, tokenFor } from "../../../../lib/proposals/http";
import { asset } from "../../../../lib/proposals/store";

export const GET: APIRoute = async ({ params, cookies, request }) => {
  const slug = params.slug ?? "";
  try {
    const file = await asset(slug, tokenFor(cookies, slug), params.name ?? "");
    if (!file) return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });

    const headers: Record<string, string> = {
      ...(file.type.startsWith("text/html") ? EMBED_HEADERS : PRIVATE_HEADERS),
      "Content-Type": file.type,
      "Accept-Ranges": "bytes",
    };
    const size = file.bytes.length;
    // Safari only plays a video it can ask for in ranges.
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
      return new Response(new Uint8Array(file.bytes.subarray(start, end + 1)), {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
      });
    }
    return new Response(new Uint8Array(file.bytes), { headers: { ...headers, "Content-Length": String(size) } });
  } catch (error) {
    console.error("[proposals] asset", error);
    return new Response("Unavailable", { status: 503, headers: PRIVATE_HEADERS });
  }
};
