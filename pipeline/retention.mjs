// retention.mjs — RetentionNeuron (Fase 4). Baja la curva de audienceRetention de los N videos
// recientes MADUROS y PÚBLICOS del canal (YouTube Analytics API) y la analiza -> retention.json.
// El workflow lo sube a channel/retention.json (YT1) o channel/auto2/retention.json (YT2).
// Uso: node pipeline/retention.mjs <yt1|yt2> <inventarioR2.json> <salida.json>
import fs from "node:fs";
import { analyzeRetention, fetchPerVideoAll, onlyInventoryShorts } from "./lib/retention_calc.mjs";
import { normalizarInventario } from "./lib/inventario.mjs";

const CH = process.argv[2];               // yt1 | yt2
const invFile = process.argv[3];
const out = process.argv[4] || "retention.json";
const P = CH === "yt2"
  ? { id: process.env.YT2_CLIENT_ID, secret: process.env.YT2_CLIENT_SECRET, refresh: process.env.YT2_REFRESH_TOKEN }
  : { id: process.env.YT_CLIENT_ID, secret: process.env.YT_CLIENT_SECRET, refresh: process.env.YT_REFRESH_TOKEN };
if (!P.refresh) { console.error("retention: sin refresh token en env"); process.exit(0); }

const tf = (u, o = {}, ms = 15000) => fetch(u, { ...o, signal: AbortSignal.timeout(ms) });
const MAX_VIDEOS = 15, MATURE_DAYS = 5, DAY = 86400000;

(async () => {
  const tr = await (await tf("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: P.id, client_secret: P.secret, refresh_token: P.refresh, grant_type: "refresh_token" }),
  })).json();
  const token = tr.access_token;
  if (!token) { console.error("retention: no access_token:", JSON.stringify(tr).slice(0, 150)); process.exit(0); }
  const H = { Authorization: `Bearer ${token}` };

  // Inventario -> videos recientes, MADUROS y PÚBLICOS (los privados no tienen retención pública).
  let inv = {};
  try { inv = JSON.parse(fs.readFileSync(invFile, "utf8")); } catch {}
  let vids = [];
  vids = normalizarInventario(inv);
  const now = Date.now();
  vids = vids
    .filter((v) => v && v.video_id && v.privacy === "public" && v.published_at && (now - Date.parse(v.published_at)) / DAY >= MATURE_DAYS)
    .sort((a, b) => (a.published_at < b.published_at ? 1 : -1))
    .slice(0, MAX_VIDEOS);

  const end = new Date().toISOString().slice(0, 10);
  const results = [];
  for (const v of vids) {
    try {
      const url = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=2020-01-01&endDate=${end}&dimensions=elapsedVideoTimeRatio&metrics=audienceWatchRatio&filters=video==${v.video_id}&sort=elapsedVideoTimeRatio`;
      const r = await tf(url, { headers: H });
      if (!r.ok) continue;
      const rows = (await r.json()).rows || [];
      const curve = rows.map((row) => ({ ratio: +row[0], watch: +row[1] }));
      if (curve.length < 2) continue;
      results.push({ video_id: v.video_id, title: v.title || "", ...analyzeRetention(curve) });
    } catch {}
  }
  // Métricas por video de TODOS los Shorts del canal (no solo los 15 con curva): una consulta
  // dimensions=video paginada. Cada canal escribe en su propio archivo: no se mezclan datos.
  // Si engagedViews da 400 se repite sin esa métrica (availability.engaged_views=false).
  // Si el filtro de Shorts no se acepta, se repite sin filtro y se queda con los Shorts del
  // inventario (≤90 s). Cualquier fallo deja per_video vacío; el script sigue en exit 0.
  // La paginación (200 por página, tope 1.000) y los respaldos viven en retention_calc (probados).
  const getPage = async (metrics, withFilter, startIndex) => {
    const q = new URLSearchParams({
      ids: "channel==MINE", startDate: "2020-01-01", endDate: end, dimensions: "video",
      metrics, sort: "-views", maxResults: "200", startIndex: String(startIndex),
    });
    if (withFilter) q.set("filters", "creatorContentType==SHORTS");
    const r = await tf(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers: H });
    return { ok: r.ok, status: r.status, json: r.ok ? await r.json() : null };
  };
  let perVideo = [];
  let availability = { per_video: false, engaged_views: false, shorts_filter: false };
  try {
    const res = await fetchPerVideoAll(getPage, { page: 200, maxRows: 1000 });
    availability = res.availability;
    perVideo = availability.shorts_filter ? res.rows : onlyInventoryShorts(res.rows, normalizarInventario(inv));
    if (!availability.per_video) console.error(`retention ${CH}: métricas por video no disponibles (${res.status})`);
  } catch (e) { console.error(`retention ${CH}: métricas por video fallaron:`, e && e.message); }

  fs.writeFileSync(out, JSON.stringify({
    at: new Date().toISOString(), count: results.length, videos: results,
    per_video_count: perVideo.length, per_video: perVideo, availability,
  }, null, 2));
  console.log(`retention ${CH}: ${results.length} de ${vids.length} videos con curva -> ${out}`);
  console.log(`retention ${CH}: ${perVideo.length} Shorts con métricas (engaged_views ${availability.engaged_views ? "sí" : "no"})`);
})().catch((e) => { console.error("retention error:", e && e.message); process.exit(0); });
