// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Converts a built site/dist directory into canonical redirect stubs for GitHub Pages,
// so any visit to *.github.io/vlint/... lands on the canonical https://vapor.town/vlint/... URL
// without duplicating pages in search engines.

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const repo = join(import.meta.dirname, "..");
const out = process.argv[2] ?? join(repo, "site", "dist");
const pkg = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as { homepage: string };
const targetBase = pkg.homepage.replace(/\/+$/, "");

function walk(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) results.push(...walk(full));
    else results.push(full);
  }
  return results;
}

const htmlFiles = walk(out).filter((file) => file.endsWith(".html"));
for (const file of htmlFiles) {
  const rel = relative(out, file).split(sep).join("/");
  const is404 = rel === "404.html";
  const suffix = is404 ? "/" : `/${rel.replace(/(?:^|\/)index\.html$/, (m) => (m.startsWith("/") ? "/" : ""))}`;
  const dest = `${targetBase}${suffix === "/" ? "/" : suffix}`;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <link rel="canonical" href="${dest}" />
    <meta http-equiv="refresh" content="0; url=${dest}" />
    <title>vlint has moved to vapor.town/vlint</title>
    <script>location.replace(${JSON.stringify(dest)} + location.search + location.hash);</script>
  </head>
  <body>
    <p>vlint documentation now lives at <a href="${dest}">${dest}</a>.</p>
  </body>
</html>
`;
  writeFileSync(file, html, "utf8");
}

// Disallow indexing of the deprecated github.io mirror so search engines consolidate on vapor.town/vlint.
writeFileSync(join(out, "robots.txt"), "User-agent: *\nDisallow: /\n", "utf8");
