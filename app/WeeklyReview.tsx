"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import {
  amount, beijingTime, compare, parseEntries, readHistory, sample, saveSnapshot, watchCodes,
  type Snapshot, type WatchItem,
} from "./weekly";
import "./weekly.css";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useReviewMode() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  if (hash === "#weekly-review") return "sample";
  if (hash === "#weekly-review/mine") return "mine";
  return null;
}

export function ReviewLink({ personal = false }) {
  return <a className="review-link" href={personal ? "#weekly-review/mine" : "#weekly-review"}>
    <span>
      <b>ETF 观察池周复盘</b>
      <small>{personal ? "沿用观察池名单，按周记录和对比" : "免登录、免同步，对比名单与收盘价"}</small>
    </span>
    <strong>{personal ? "记录本周" : "看模拟周报"} →</strong>
  </a>;
}

function Report({ current, previous, demo }: { current: Snapshot; previous?: Snapshot; demo: boolean }) {
  const { rows, added, removed, retained, changed, listOnly } = compare(current, previous);
  const source = demo ? "模拟数据" : "本机自记";
  const title = "ETF 观察池周报";
  const summary = previous
    ? [["新增", added], ["移出", removed], listOnly ? ["两期都有", retained] : ["价格变化", changed]]
    : [];
  const baseline = "这是首期记录。再保存一个日期，就能核对两期变化。";
  const method = listOnly
    ? "仅核对名单，标的顺序不影响结果。"
    : "变化 = 本期收盘价 − 上期收盘价（元，未复权）。仅比较两期都有价格的同一标的，— 表示无记录。";
  const times = [previous, current].filter(item => !!item).map(item =>
    `${item.date} · ${item.entries.length} 只 · 保存于 ${beijingTime(item.savedAt)}`
  );

  function download() {
    const text = [
      `${title} · ${source}`,
      ...times,
      "保存时间为北京时间",
      previous ? summary.map(pair => pair.join(" ")).join(" · ") : baseline,
      "",
      listOnly ? "代码\t名称\t名单状态" : "代码\t名称\t上期\t本期\t变化",
      ...rows.map(({ entry, prior, latest, change }) => {
        const prices = listOnly ? [] : [amount(prior), amount(latest)];
        return [entry.code, entry.name?.replace(/\s+/g, " ") || "—", ...prices, change].join("\t");
      }),
      "", method, "仅供个人复盘，不构成投资建议。",
    ].join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }));
    link.download = `${source}-${title}-${current.date}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return <article className="panel review-report">
    <header><h2>{title}</h2><span>{source}</span></header>
    <div className="review-dates">
      {previous && <><time>{previous.date}</time><span>→</span></>}
      <time>{current.date}</time>
      <b>{current.entries.length} 只</b>
    </div>
    {previous ? <dl>
      {summary.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl> : <p>{baseline}</p>}
    <table aria-label={listOnly ? "观察池名单" : "收盘价比较，单位为元"}>
      <thead><tr>
        <th>标的</th>
        {listOnly ? <th>名单状态</th> : <><th>上期</th><th>本期</th><th>变化（元）</th></>}
      </tr></thead>
      <tbody>{rows.map(({ entry, prior, latest, change }) => <tr key={entry.tmId ?? entry.code}>
        <th scope="row">{entry.name || entry.code}{entry.name && <small>{entry.code}</small>}</th>
        {!listOnly && <><td>{amount(prior)}</td><td>{amount(latest)}</td></>}
        <td data-change={change}>{change}</td>
      </tr>)}</tbody>
    </table>
    <p>{method}</p>
    <div className="review-times">
      {times.map(time => <small key={time}>{time}</small>)}
      <small>北京时间 · 仅供个人复盘，不构成投资建议。</small>
    </div>
    <div className="review-actions">
      <button className="primary" onClick={download}>下载{demo ? "模拟" : ""}周报</button>
      <button className="secondary" onClick={() => window.print()}>打印 / PDF</button>
    </div>
  </article>;
}

function loadArchive(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return { raw, history: readHistory(raw) };
  } catch {
    return null;
  }
}

function PersonalReview({ watch, storageKey, offer }: {
  watch: WatchItem[]; storageKey: string; offer?: ReactNode;
}) {
  const [archive, setArchive] = useState(() => loadArchive(storageKey));
  const history = archive?.history ?? [];
  const [selected, setSelected] = useState<string | undefined>(history[0]?.date);
  const index = history.findIndex(snapshot => snapshot.date === selected);
  const current = history[index];
  const previous = history[index + 1];
  const [today, setToday] = useState(() => beijingTime(Date.now()).slice(0, 10));
  const known = watchCodes(watch);
  const list = known.map(item => item.code).join("\n");
  const [editing, setEditing] = useState(!history.length);
  const [date, setDate] = useState(today);
  const [input, setInput] = useState(list);
  const [message, setMessage] = useState("");
  const existing = history.find(snapshot => snapshot.date === date);

  if (!archive) return <p className="panel" role="alert">无法读取本机周报。请检查浏览器存储权限或存档格式，仍可查看模拟周报。</p>;

  function persist(next: Snapshot[], focus: string | undefined) {
    if (localStorage.getItem(storageKey) !== archive?.raw) {
      throw new Error("其他窗口已修改存档，请先保留输入，再刷新页面。");
    }
    const raw = JSON.stringify(next);
    localStorage.setItem(storageKey, raw);
    setArchive({ raw, history: next });
    setSelected(focus);
    setEditing(!next.length);
    setMessage("");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    try {
      const entries = parseEntries(input, [...(existing?.entries ?? []), ...known]);
      const next = saveSnapshot(history, { date, entries, savedAt: new Date().toISOString() });
      if (existing && next !== history && !window.confirm(`更新 ${date} 的记录？原有内容将被替换。`)) return;
      persist(next, date);
      setMessage(next === history ? "这期内容相同，已保留原保存时间。" : "已保存到本机。");
    } catch (error) {
      setMessage(error instanceof DOMException ? "本机保存失败，请检查浏览器存储空间和权限。" : (error as Error).message);
    }
  }

  function remove() {
    if (!window.confirm(`确定删除本机 ${selected} 的周报记录？`)) return;
    const next = history.filter(item => item.date !== selected);
    try {
      persist(next, next[0]?.date);
      setDate(today);
      setInput(list);
    } catch {
      setMessage("删除失败，请刷新页面并检查浏览器存储。");
    }
  }

  function edit(snapshot?: Snapshot) {
    const now = beijingTime(Date.now()).slice(0, 10);
    setToday(now);
    setDate(snapshot?.date ?? now);
    const codes = list || history[0].entries.map(item => item.code).join("\n");
    setInput(snapshot ? snapshot.entries.map(item => `${item.code}\t${amount(item.close)}`).join("\n") : codes);
    setMessage("");
    setEditing(true);
  }

  return <>
    <section className="panel review-editor">
      <p>仅保存在此浏览器，清除网站数据会丢失。请及时下载备份。</p>
      {editing ? <form onSubmit={save}>
        <label>记录日期<input type="date" required max={today} value={date} onChange={event => setDate(event.target.value)} /></label>
        <label>代码和自记收盘价（元，未复权）
          <textarea rows={5} spellCheck={false} value={input} onChange={event => setInput(event.target.value)}
            placeholder={"将表格中的两列粘贴到这里\n示例\nABC01  1.230\nABC02  0.985"} />
        </label>
        <p>每行一只，最多 20 只。两列用空格、制表符或逗号分隔。缺价时只填代码，删除整行表示本期移出。请沿用同一代码。</p>
        {list && <details>
          <summary>查看观察池代码（{known.length}）</summary>
          {known.map(item => <p key={item.code}>{item.code} · {item.name}</p>)}
          <button className="review-text" type="button" onClick={() => {
            if (!input || window.confirm("用观察池名单替换当前输入？")) setInput(list);
          }}>重新填入观察池名单</button>
        </details>}
        <div className="review-actions">
          <button className="primary">{existing ? "更新同日快照" : "保存本期快照"}</button>
          {current && <button className="secondary" type="button" onClick={() => { setEditing(false); setMessage(""); }}>取消</button>}
        </div>
      </form> : <>
        <div className="review-actions">
          <select aria-label="选择周报日期" value={selected} onChange={event => { setSelected(event.target.value); setMessage(""); }}>
            {history.map(item => <option key={item.date}>{item.date}</option>)}
          </select>
          <button className="primary" onClick={() => edit()}>记录一期</button>
        </div>
        <button className="review-text" onClick={() => edit(current)}>修改本期</button>
        <button className="review-text" onClick={remove}>删除本期</button>
      </>}
      {message && <p role="status">{message}</p>}
    </section>
    {!editing && current && <>
      <Report current={current} previous={previous} demo={false} />
      {offer}
    </>}
  </>;
}

export function WeeklyReview({ mode, back, watch = [], scope = "local", offer }: {
  mode: "sample" | "mine"; back?: string; watch?: WatchItem[]; scope?: string; offer?: ReactNode;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, [mode]);
  return <main className="weekly">
    <header className="topbar">
      <div><span className="mark">趋</span><b>趋势决策台</b></div>
      {back && <a href="#">← 返回{back}</a>}
    </header>
    <nav aria-label="周复盘数据来源">
      <a href="#weekly-review" aria-current={mode === "sample" ? "page" : undefined}>模拟周报</a>
      <a href="#weekly-review/mine" aria-current={mode === "mine" ? "page" : undefined}>我的复盘</a>
    </nav>
    {mode === "sample" ? <>
      <Report current={sample[0]} previous={sample[1]} demo />
      {offer}
      <a className="review-link" href="#weekly-review/mine">
        <span><b>用自己的表格复盘</b><small>粘贴两列数据，无需登录或同步</small></span>
        <strong>免费记录 →</strong>
      </a>
    </> : scope ? <PersonalReview key={scope} watch={watch} storageKey={`trend-weekly-v1:${scope}`} offer={offer} />
      : <p className="panel">正在恢复观察池…</p>}
  </main>;
}
