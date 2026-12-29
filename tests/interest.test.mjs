import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Miniflare } from "miniflare";
import { build } from "vite";
import { quote } from "../review/quote.ts";

test("private opt-in is gated, write-only, rate limited and idempotent in local D1", async t => {
  const [bundle] = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    build: { write: false, lib: { entry: "worker/review.ts", formats: ["es"] } },
  });
  const worker = new Miniflare({
    modules: true,
    script: bundle.output[0].code,
    compatibilityDate: "2026-05-15",
    d1Databases: ["DB"],
    ratelimits: { INTEREST_LIMIT: { simple: { limit: 5, period: 60 } } },
    outboundService: () => new Response("Offline", { status: 503 }),
  });
  t.after(() => worker.dispose());
  const db = await worker.getD1Database("DB");
  const origin = "https://review.test";
  const url = origin + "/api/interest";
  const submit = (fields = {}, source = origin) => worker.dispatchFetch(url, {
    method: "POST",
    headers: { origin: source, "content-type": "application/json" },
    body: JSON.stringify({ email: "local@example.invalid", quote, consent: true, ...fields }),
  });

  assert.equal((await worker.dispatchFetch(url)).status, 503);
  const migration = await readFile("drizzle/0001_weekly_interests.sql", "utf8");
  await db.prepare(migration).run();
  assert.deepEqual(await (await worker.dispatchFetch(url)).json(), { quote });
  assert.equal((await submit({}, "https://other.test")).status, 403);
  assert.equal((await submit({ email: "x".repeat(513) })).status, 413);
  assert.equal((await submit({ consent: false })).status, 400);
  assert.equal((await submit({ quote: "other" })).status, 400);
  assert.equal((await submit({ watch: [] })).status, 400);
  const receipts = await Promise.all([submit(), submit({ email: "LOCAL@example.invalid" })]);
  for (const receipt of receipts) {
    assert.equal(receipt.status, 200);
    assert.deepEqual(await receipt.json(), { accepted: true, quote });
  }
  assert.equal((await submit()).status, 429);
  assert.deepEqual(await (await worker.dispatchFetch(url)).json(), { quote });
  assert.equal((await worker.dispatchFetch(url, { method: "DELETE" })).status, 405);
  const { results } = await db.prepare("SELECT * FROM weekly_interests").all();
  assert.equal(results.length, 1);
  assert.equal(results[0].email, "local@example.invalid");
  assert.equal(results[0].quote_version, quote);
  assert.ok(results[0].consented_at > 0);
  await db.prepare("DELETE FROM weekly_interests WHERE email = ?").bind(results[0].email).run();
  assert.equal(await db.prepare("SELECT COUNT(*) FROM weekly_interests").first("COUNT(*)"), 0);
});
