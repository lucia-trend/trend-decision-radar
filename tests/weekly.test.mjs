import assert from "node:assert/strict";
import test from "node:test";
import { beijingTime, compare, parseEntries, readHistory, sample, saveSnapshot, watchCodes } from "../app/weekly.ts";

const snapshot = (date, input) => ({
  date,
  entries: parseEntries(input, []),
  savedAt: "2026-06-12T16:05:23.000Z",
});

test("the sample and a first record distinguish missing quotes from membership changes", () => {
  const report = compare(sample[0], sample[1]);
  assert.deepEqual([report.added, report.removed, report.changed], [1, 1, 2]);
  assert.deepEqual(report.rows.map(row => row.change), ["+0.036", "-0.018", "新增", "缺记录", "移出"]);
  const first = compare(sample[1]);
  assert.equal(first.added, 0);
  assert.ok(first.rows.every(row => row.change === "首期"));
});

test("IDs survive symbol changes, missing symbols and watchlist reordering", () => {
  const watch = [
    { tmId: 3, tickerSymbol: "OLD", tickerName: "甲", return1m: 0.1 },
    { tmId: 4, tickerName: "乙", trendStrengthGlobalCurr: 98 },
  ];
  const prior = parseEntries("old\t1.102\n#4 1.2", watchCodes(watch));
  assert.deepEqual(Object.keys(prior[0]).sort(), ["close", "code", "name", "tmId"]);
  watch[0].tickerSymbol = "NEW";
  const next = parseEntries("#4,1.20\nNEW 1.101", watchCodes(watch.reverse()));
  const { rows } = compare({ entries: next }, { entries: prior });
  assert.deepEqual(rows.map(row => row.change), ["持平", "-0.001"]);
});

test("one snapshot per date, newest first, with independent Beijing save times", () => {
  const current = snapshot("2026-06-13", "000001 2\n000002 3");
  assert.equal(beijingTime(current.savedAt), "2026-06-13 00:05:23");
  const history = saveSnapshot([current], snapshot("2026-06-06", "000002"));
  const retry = snapshot("2026-06-13", "000002 3.00\n000001 2.0");
  retry.savedAt = "2026-06-14T12:00:00Z";
  assert.equal(saveSnapshot(history, retry), history);
  const edited = saveSnapshot(history, snapshot("2026-06-13", "000003 4"));
  assert.deepEqual(edited.map(item => item.date), ["2026-06-13", "2026-06-06"]);
  assert.equal(edited[0].entries[0].code, "000003");
  assert.deepEqual(readHistory(JSON.stringify(edited)), JSON.parse(JSON.stringify(edited)));
  assert.throws(() => saveSnapshot([], snapshot("2026-06-14", "A 1")));
  assert.throws(() => saveSnapshot([], snapshot("2026-02-30", "A 1")));
  assert.throws(() => readHistory("[{}]"));
});

test("invalid or oversized pastes fail as a whole", () => {
  for (const input of ["", "A -2", "A 0", "A 1.0001", "A 2 3", "a 1\nA 2", "=A 1"]) {
    assert.throws(() => parseEntries(input, []));
  }
  const twenty = Array.from({ length: 20 }, (_, i) => `X${i}`).join("\n");
  assert.equal(parseEntries(twenty, []).length, 20);
  assert.throws(() => parseEntries(twenty + "\nX20", []));
});
