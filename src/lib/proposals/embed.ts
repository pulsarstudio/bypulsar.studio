// What the site adds to a quote's own presentation before sending it: the
// reading tracker, the PDF behind its download button and the closing card
// that points at the studio's work.

import { brand } from "../../config";
import { readProjects } from "../cadence/client";
import { homeProjects } from "../work";
import type { Quote } from "./store";
import viewer from "./viewer.client.js?raw";

const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export async function withViewer(html: string, quote: Quote): Promise<string> {
  const read = await readProjects();
  const work = (read.state === "ok" ? homeProjects(read.data) : []).slice(0, 3).map((project) => ({
    name: project.name,
    cover: project.cover?.w400 ?? null,
    href: `/work/${project.slug}`,
  }));

  const config = {
    track: `/quotes/${quote.slug}/t`,
    slug: quote.slug,
    pdf: quote.hasPdf ? `/quotes/${quote.slug}/pdf` : null,
    card: { lang: quote.lang, workUrl: "/work", brand: brand.shortName.toLowerCase(), work },
  };
  const tags =
    `<meta name="robots" content="noindex,nofollow">` +
    `<script type="application/json" id="pulsar-proposal">${safeJson(config)}</script>` +
    `<script>${viewer}</script>`;

  const end = html.toLowerCase().lastIndexOf("</body>");
  return end === -1 ? html + tags : html.slice(0, end) + tags + html.slice(end);
}
