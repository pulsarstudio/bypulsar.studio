// What the site adds to a proposal before sending it: the view tracker and
// the closing card that points at the studio's work.

import { brand } from "../../config";
import { readProjects } from "../cadence/client";
import { homeProjects } from "../work";
import viewer from "./viewer.client.js?raw";

const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export async function withViewer(html: string, slug: string): Promise<string> {
  const read = await readProjects();
  const work = (read.state === "ok" ? homeProjects(read.data) : []).slice(0, 3).map((project) => ({
    name: project.name,
    client: project.client,
    cover: project.cover?.w400 ?? null,
    href: `/work/${project.slug}`,
  }));

  const config = { track: `/quotes/${slug}/t`, workUrl: "/work", brand: brand.shortName.toLowerCase(), work };
  const tags =
    `<meta name="robots" content="noindex,nofollow">` +
    `<script type="application/json" id="pulsar-proposal">${safeJson(config)}</script>` +
    `<script>${viewer}</script>`;

  const end = html.toLowerCase().lastIndexOf("</body>");
  return end === -1 ? html + tags : html.slice(0, end) + tags + html.slice(end);
}
