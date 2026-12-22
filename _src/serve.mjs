/* Servidor estático só para pré-visualizar o site localmente: node _src/serve.mjs */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 4321;
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json" };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/api/indicadores") {
    // Pré-visualização local: mesmas fontes de api/indicadores.php, sem cache.
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(await devIndicators().catch(() => ({ items: {} }))));
  }
  if (path.startsWith("/api/")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(req.method === "POST" ? '{"ok":true}' : '{"home":[],"pages":{"produtos":[],"publicacoes":[],"blog":[]}}');
  }
  if (path.endsWith(".php")) { res.writeHead(200, { "Content-Type": "text/javascript" }); return res.end(""); }
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(await readFile(join(ROOT, "404.html")));
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));

async function devIndicators() {
  const get = (u) => fetch(u, { headers: { "User-Agent": "Mozilla/5.0" } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const cur = ["USD", "EUR", "GBP", "ARS", "CNY", "JPY", "CHF", "CAD", "AUD", "BTC"];
  const idx = { IBOV: "^BVSP", DJI: "^DJI", SPX: "^GSPC", IXIC: "^IXIC" };
  const bcb = { SELIC: 432, IPCA: 13522 };
  const items = {};
  const [fx, ...rest] = await Promise.all([
    get("https://economia.awesomeapi.com.br/json/last/" + cur.map((c) => c + "-BRL").join(",")),
    ...Object.values(idx).map((s) => get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=1d&interval=1d`)),
    ...Object.values(bcb).map((n) => get(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${n}/dados/ultimos/1?formato=json`)),
  ]);
  cur.forEach((c) => { const q = fx?.[c + "BRL"]; if (q) items[c] = { value: +q.bid, change: +q.pctChange, kind: "brl", time: q.timestamp * 1000 }; });
  Object.keys(idx).forEach((id, i) => { const m = rest[i]?.chart?.result?.[0]?.meta; if (m) items[id] = { value: m.regularMarketPrice, change: m.regularMarketChangePercent ?? (m.regularMarketPrice / m.chartPreviousClose - 1) * 100, kind: "pts", time: m.regularMarketTime * 1000 }; });
  Object.keys(bcb).forEach((id, i) => { const r = rest[4 + i]?.[0]; if (r) items[id] = { value: +r.valor, change: null, kind: "pct", date: r.data.split("/").reverse().join("-") }; });
  return { updated: new Date().toISOString(), items };
}
