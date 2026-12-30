export type WatchItem = { tmId: number; tickerName: string; tickerSymbol?: string };
type Entry = {
  code: string;
  name?: string;
  tmId?: number;
  // Store self-recorded CNY closing prices in thousandths of a yuan.
  close: number | null;
};
export type Snapshot = { date: string; savedAt: string; entries: Entry[] };

export const sample: Snapshot[] = [
  {
    date: "2026-06-12", savedAt: "2026-06-12T09:15:00Z",
    entries: [
      { code: "DEMO01", name: "宽基 ETF", close: 1256 },
      { code: "DEMO02", name: "消费 ETF", close: 952 },
      { code: "DEMO03", name: "科技 ETF", close: 1512 },
      { code: "DEMO04", name: "红利 ETF", close: null },
    ],
  },
  {
    date: "2026-06-05", savedAt: "2026-06-05T09:30:00Z",
    entries: [
      { code: "DEMO01", name: "宽基 ETF", close: 1220 },
      { code: "DEMO02", name: "消费 ETF", close: 970 },
      { code: "DEMO04", name: "红利 ETF", close: 1105 },
      { code: "DEMO05", name: "能源 ETF", close: 813 },
    ],
  },
];

export function beijingTime(instant: string | number) {
  const local = new Date(instant).getTime() + 8 * 3_600_000;
  return new Date(local).toISOString().slice(0, 19).replace("T", " ");
}

function validDate(date: string) {
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const codePattern = /^(?:[A-Z0-9][A-Z0-9._-]{0,39}|#\d+)$/;

// A missing or ambiguous symbol must not silently merge two watchlist members.
export function watchCodes(watch: WatchItem[]) {
  const codes = watch.map(item => String(item.tickerSymbol ?? "").trim().toUpperCase());
  return watch.map((item, index) => {
    const symbol = codes[index];
    const unique = codes.indexOf(symbol) === codes.lastIndexOf(symbol);
    const tmId = Number(item.tmId);
    const code = unique && !symbol.startsWith("#") && codePattern.test(symbol) ? symbol : `#${tmId}`;
    return { code, name: item.tickerName, tmId };
  });
}

export function parseEntries(input: string, known: Omit<Entry, "close">[]): Entry[] {
  const lines = input.trim().split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) throw new Error("请输入至少一只标的的代码。");
  if (lines.length > 20) throw new Error("每期最多记录 20 只标的，请检查行数。");
  const seen = new Set<string | number>();
  return lines.map((line, index) => {
    const [rawCode, price, extra] = line.trim().split(/\s*[,，]\s*|\s+/);
    const code = rawCode.toUpperCase();
    if (!codePattern.test(code)) throw new Error(`第 ${index + 1} 行请填写标的代码和可选的收盘价。`);
    const item = known.find(item => item.code === code);
    const id = item?.tmId ?? code;
    if (seen.has(id)) throw new Error(`标的 ${code} 重复，每只标的仅保留一行。`);
    seen.add(id);
    const missing = !price || price === "—" || price === "-";
    if (extra !== undefined || (!missing && (!/^\d{1,8}(\.\d{1,3})?$/.test(price) || Number(price) <= 0))) {
      throw new Error(`请检查 ${code}，收盘价应为正数，最多三位小数。缺失时只填代码。`);
    }
    const close = missing ? null : Math.round(Number(price) * 1000);
    return { code, name: item?.name, tmId: item?.tmId, close };
  });
}

function validEntry(item: Entry) {
  return typeof item.code === "string" && codePattern.test(item.code)
    && (item.close === null || (Number.isSafeInteger(item.close) && item.close > 0))
    && (item.name === undefined || typeof item.name === "string")
    && (item.tmId === undefined || Number.isSafeInteger(item.tmId));
}

export function readHistory(raw: string | null): Snapshot[] {
  if (raw === null) return [];
  const records: Snapshot[] = JSON.parse(raw);
  if (!Array.isArray(records) || !records.every((record, index) =>
    validDate(record.date) && (!index || records[index - 1].date > record.date)
    && typeof record.savedAt === "string" && Number.isFinite(Date.parse(record.savedAt))
    && Array.isArray(record.entries) && record.entries.length > 0 && record.entries.length <= 20
    && record.entries.every(validEntry)
    && new Set(record.entries.map(item => item.code)).size === record.entries.length
    && new Set(record.entries.map(item => item.tmId ?? item.code)).size === record.entries.length
  )) throw new Error("无法读取本机周报。");
  return records;
}

export function saveSnapshot(history: Snapshot[], snapshot: Snapshot) {
  if (!validDate(snapshot.date) || snapshot.date > beijingTime(snapshot.savedAt).slice(0, 10)) {
    throw new Error("请填写有效的记录日期，最晚可选今天（北京时间）。");
  }
  const previous = history.find(item => item.date === snapshot.date);
  if (previous && previous.entries.length === snapshot.entries.length && previous.entries.every(entry =>
    snapshot.entries.some(next => next.code === entry.code && next.tmId === entry.tmId && next.close === entry.close)
  )) return history;
  return [snapshot, ...history.filter(item => item.date !== snapshot.date)]
    .sort((left, right) => right.date.localeCompare(left.date));
}

export function amount(value: number | null) {
  return value === null ? "—" : (value / 1000).toFixed(3);
}

export function compare(current: Snapshot, previous?: Snapshot) {
  const listOnly = [...current.entries, ...(previous?.entries ?? [])].every(entry => entry.close === null);
  const remaining = new Set(previous?.entries);
  let changed = 0;
  let added = 0;
  const rows = current.entries.map(entry => {
    const before = [...remaining].find(other =>
      entry.tmId && other.tmId ? entry.tmId === other.tmId : entry.code === other.code
    );
    if (before) remaining.delete(before);
    const prior = before?.close ?? null;
    let change;
    if (!previous) change = "首期";
    else if (!before) {
      added++;
      change = "新增";
    } else if (listOnly) change = "留存";
    else if (prior === null || entry.close === null) change = "缺记录";
    else {
      const difference = entry.close - prior;
      if (difference !== 0) changed++;
      change = difference === 0 ? "持平" : (difference > 0 ? "+" : "") + amount(difference);
    }
    return { entry, prior, latest: entry.close, change };
  });
  for (const entry of remaining) rows.push({ entry, prior: entry.close, latest: null, change: "移出" });
  const retained = (previous?.entries.length ?? 0) - remaining.size;
  return { rows, added, removed: remaining.size, retained, changed, listOnly };
}
