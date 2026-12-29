import { quote } from "../review/quote";

interface Env {
  DB: D1Database;
  INTEREST_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
}

function reply(status: number, data: object = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function isEmail(value: string) {
  if (value.length > 254) return false;
  const [name, domain, extra] = value.split("@");
  if (!name || !domain || extra !== undefined || name.length > 64) return false;
  if (name.startsWith(".") || name.endsWith(".") || name.includes("..")) return false;
  const labels = domain.split(".");
  return /^[a-z0-9._+%-]+$/.test(name) && labels.length >= 2
    && labels.every(label => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    && /^[a-z]{2,63}$/.test(labels[labels.length - 1]);
}

// HTTP/2 and streaming clients can omit Content-Length.
async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const bytes = new Uint8Array(512);
  let used = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return new TextDecoder().decode(bytes.subarray(0, used));
    if (used + value.length > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, used);
    used += value.length;
  }
}

const worker = {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.search || url.pathname !== "/api/interest") return reply(404);
    if (!env.DB || !env.INTEREST_LIMIT) return reply(503);
    try {
      if (request.method === "GET") {
        // Check the migration without reading a single registration.
        await env.DB.prepare("SELECT email, quote_version, consented_at FROM weekly_interests LIMIT 0").all();
        return reply(200, { quote });
      }
      if (request.method !== "POST") return reply(405);
      if (request.headers.get("origin") !== url.origin) return reply(403);
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
      const body = await readBody(request);
      if (body === null) return reply(413);
      const key = request.headers.get("cf-connecting-ip") || "unknown";
      if (!(await env.INTEREST_LIMIT.limit({ key })).success) return reply(429);
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        return reply(400);
      }
      if (!data || typeof data !== "object" || Object.keys(data).length !== 3
        || data.consent !== true || data.quote !== quote || typeof data.email !== "string") return reply(400);
      const email = data.email.trim().toLowerCase();
      if (!isEmail(email)) return reply(400);

      const result = await env.DB.prepare(
        "INSERT INTO weekly_interests (email, quote_version, consented_at) VALUES (?, ?, ?) ON CONFLICT(email, quote_version) DO NOTHING"
      ).bind(email, quote, Date.now()).run();
      // A retry receives the same receipt. Never reveal whether an address was registered.
      return result.success ? reply(200, { accepted: true, quote }) : reply(503);
    } catch {
      return reply(503);
    }
  },
};

export default worker;
