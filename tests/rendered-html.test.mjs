import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { Miniflare } from "miniflare";

test("the offline dashboard renders the free weekly review before market data", async t => {
  const modulesRoot = "dist/server";
  const chunks = (await readdir(modulesRoot, { recursive: true }))
    .filter(path => path.endsWith(".js") && path !== "index.js");
  const worker = new Miniflare({
    modulesRoot,
    modules: ["index.js", ...chunks].map(file => ({ type: "ESModule", path: join(modulesRoot, file) })),
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    outboundService: () => new Response("Offline", { status: 503 }),
  });
  t.after(() => worker.dispose());
  const response = await worker.dispatchFetch("http://localhost/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  const html = await response.text();
  assert.match(html, /<title>趋势决策台<\/title>/);
  assert.match(html, /href="#weekly-review"[^>]*>.*看模拟周报.*市场整体情况/s);
  assert.doesNotMatch(html, /登记试用意向|回访邮箱/);
});
