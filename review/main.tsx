import { createRoot } from "react-dom/client";
import { useEffect, useState, type FormEvent } from "react";
import "../app/globals.css";
import { useReviewMode, WeeklyReview } from "../app/WeeklyReview";
import { quote } from "./quote";
import "./offer.css";

const endpoint = "/api/interest";

function Offer() {
  const [status, setStatus] = useState<"checking" | "unavailable" | "ready" | "sending" | "accepted">("checking");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    fetch(endpoint, { cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal })
      .then(async response => response.ok && (await response.json()).quote === quote)
      .then(ready => setStatus(ready ? "ready" : "unavailable"))
      .catch(() => setStatus("unavailable"))
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "ready") return;
    const form = new FormData(event.currentTarget);
    if (!form.has("consent")) return;
    setStatus("sending");
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), quote, consent: true }),
      });
      if (response.status === 400 || response.status === 429) {
        setError(response.status === 429 ? "尝试次数较多，请一分钟后再试。" : "请检查邮箱格式，或刷新页面确认当前报价。");
        setStatus("ready");
        return;
      }
      const receipt = response.ok && await response.json();
      if (receipt.accepted !== true || receipt.quote !== quote) throw new Error();
      setStatus("accepted");
    } catch {
      setError("未能确认登记，请稍后重试。同一邮箱和报价只保留一条，免费复盘仍可使用。");
      setStatus("ready");
    }
  }

  return <section className="panel review-offer">
    <header><h2>周复盘年度版</h2><strong>拟定价 ¥299 / 年</strong></header>
    <p>当前可免费对比相邻两期、下载和打印。年度版计划支持任选两期对比、跨设备同步和全年报表批量导出，尚未上线。报价仅含工具服务。</p>
    {status === "checking" && <p role="status">正在确认登记服务…</p>}
    {status === "unavailable" && <p role="status">试用意向登记暂未开放。可继续免费复盘，当前不扣费。</p>}
    {status === "accepted" && <p role="status">已收到试用意向。同一邮箱仅登记一次，当前不扣费。</p>}
    {(status === "ready" || status === "sending") && <form onSubmit={register}>
      <label>回访邮箱<input type="email" name="email" autoComplete="email" maxLength={254} required disabled={status === "sending"} placeholder="你的邮箱" /></label>
      <p>仅项目运营方可在后台查看登记的邮箱、报价版本和同意时间，用于试用回访。回访结束后删除。观察池和周报保留在本机。</p>
      <label className="consent">
        <input name="consent" type="checkbox" required disabled={status === "sending"} />
        上线后我愿按人民币 299 元/年订阅，同意通过上述邮箱接收试用回访。仅登记意向，当前不扣费。
      </label>
      <button className="primary" disabled={status === "sending"}>{status === "sending" ? "正在提交…" : "登记试用意向"}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
  </section>;
}

function ReviewApp() {
  const mode = useReviewMode() ?? "sample";
  return <WeeklyReview mode={mode} offer={<Offer />} />;
}

createRoot(document.getElementById("root")!).render(<ReviewApp />);
