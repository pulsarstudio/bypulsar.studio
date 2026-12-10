#!/usr/bin/env node
// Publishes a private quote and hands out access codes through /quotes/api,
// until Cadence does it. The quote file stays out of this repo (it is public).
//
//   QUOTES_KEY=… node scripts/quote.mjs publish quote.json [quote.pdf] [files the blocks use…]
//   QUOTES_KEY=… node scripts/quote.mjs grant <slug> "<person>"
//   QUOTES_KEY=… node scripts/quote.mjs revoke <slug> <accessId>
//   QUOTES_KEY=… node scripts/quote.mjs archive <slug> [off]
//   QUOTES_KEY=… node scripts/quote.mjs list
//
// quote.json: { "slug", "client", "title", "intro", "lang": "es|en|fr",
//               "services": [{ "key": "web", "note": "…" }],
//               "blocks": [{ "type": "scope|feature|steps|schedule|list", … }] }
// "blocks" are sections written for this client (see QuoteBlock in
// src/lib/proposals/store.ts); with them "services" can be left out.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const site = process.env.QUOTES_SITE ?? "https://bypulsar.studio";
const key = process.env.QUOTES_KEY;
const [action, ...args] = process.argv.slice(2);

if (!key || !action) {
  console.error("Usage: QUOTES_KEY=… node scripts/quote.mjs publish|grant|revoke|archive|list …");
  process.exit(1);
}

const call = async (payload) => {
  const response = await fetch(`${site}/quotes/api`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, ...payload }),
  });
  const result = await response.json().catch(() => ({ ok: false, error: `http_${response.status}` }));
  if (!result.ok) {
    console.error(`Failed: ${result.error}${result.detail ? ` — ${result.detail}` : ""}`);
    process.exit(1);
  }
  return result;
};

if (action === "publish") {
  const quote = JSON.parse(await readFile(args[0], "utf8"));
  const files = args.slice(1);
  const pdfFile = files.find((file) => file.toLowerCase().endsWith(".pdf"));
  const pdf = pdfFile ? (await readFile(pdfFile)).toString("base64") : undefined;
  const assets = await Promise.all(
    files.filter((file) => file !== pdfFile).map(async (file) => ({ name: basename(file).toLowerCase(), data: (await readFile(file)).toString("base64") })),
  );
  await call({ action: "publish", ...quote, pdf, assets });
  console.log(`Published: ${site}/quotes/${quote.slug}`);
} else if (action === "grant") {
  const result = await call({ action: "grant", slug: args[0], label: args[1] });
  console.log(`Code for ${args[1]} (shown once): ${result.code}`);
} else if (action === "revoke") {
  await call({ action: "revoke", slug: args[0], accessId: args[1] });
  console.log("Revoked.");
} else if (action === "archive") {
  await call({ action: "archive", slug: args[0], archived: args[1] !== "off" });
  console.log(args[1] === "off" ? "Restored." : "Archived.");
} else if (action === "list") {
  const { proposals } = await call({ action: "stats" });
  for (const quote of proposals) {
    console.log(`${quote.slug} · ${quote.client}${quote.archived ? " · archived" : ""}`);
    for (const viewer of quote.viewers ?? []) console.log(`  ${viewer.accessId} · ${viewer.label}${viewer.revoked ? " · revoked" : ""}`);
  }
} else {
  console.error(`Unknown action: ${action}`);
  process.exit(1);
}
