// retention_calc.mjs — análisis PURO de la curva de retención de un video (Brain OS Fase 4, §6.4).
// curve = [{ ratio, watch }] donde ratio = elapsedVideoTimeRatio (0..1) y watch = audienceWatchRatio.
// Determinista y testeable. Convierte la curva en señales: caída inicial, punto más débil, hook.

const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const rp = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x));

// watch del punto cuyo ratio está más cerca de r.
function watchAt(pts, r) {
  let best = pts[0];
  for (const p of pts) if (Math.abs(p.ratio - r) < Math.abs(best.ratio - r)) best = p;
  return best.watch;
}

export function analyzeRetention(curve) {
  const pts = (curve || [])
    .filter((p) => p && Number.isFinite(p.ratio) && Number.isFinite(p.watch))
    .sort((a, b) => a.ratio - b.ratio);
  if (pts.length < 2) {
    return { points: pts.length, start_watch: null, early_drop_pct: null, weakest_at: null, avg_watch: null, hook_score: null };
  }
  const base = pts[0].watch || 1;                 // retención al inicio (~ratio 0), normalmente 1
  const at3 = watchAt(pts, 0.03);                 // ~primeros segundos
  const early_drop_pct = base ? rp((1 - at3 / base) * 100) : null; // caída 0 -> 3%
  const avg = pts.reduce((s, p) => s + p.watch, 0) / pts.length;
  // punto más débil = mayor caída entre puntos consecutivos.
  let weakest = null, maxDrop = -Infinity;
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i - 1].watch - pts[i].watch;
    if (d > maxDrop) { maxDrop = d; weakest = pts[i].ratio; }
  }
  return {
    points: pts.length,
    start_watch: r3(base),
    early_drop_pct,
    weakest_at: r3(weakest),
    avg_watch: r3(avg),
    hook_score: r3(watchAt(pts, 0.1)), // retención al ~10% = fuerza del hook
  };
}

// --- Métricas por video de TODOS los Shorts (consulta dimensions=video) ---------------------
// La API devuelve columnHeaders [{name}] + rows [[...]]. Se lee por NOMBRE, nunca por posición:
// si Google reordena columnas o falla una métrica opcional, el parseo no se tuerce.
// Obligatorias: video, views, averageViewDuration, averageViewPercentage. engagedViews es
// opcional (hay respaldo sin ella): si falta, engaged_views queda en null.
// Devuelve null si falta una columna obligatoria (mejor sin dato que con un dato mal leído).
const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

export function parsePerVideoRows(columnHeaders, rows) {
  const names = (columnHeaders || []).map((h) => (h && h.name) || "");
  const col = (n) => names.indexOf(n);
  const iV = col("video"), iViews = col("views"), iDur = col("averageViewDuration"), iPct = col("averageViewPercentage");
  const iEng = col("engagedViews");
  if (iV < 0 || iViews < 0 || iDur < 0 || iPct < 0) return null;
  const out = [];
  for (const row of rows || []) {
    if (!Array.isArray(row)) continue;
    const id = row[iV];
    if (!id || typeof id !== "string") continue;
    out.push({
      video_id: id,
      views: num(row[iViews]),
      engaged_views: iEng < 0 ? null : num(row[iEng]),
      avg_view_sec: r1(num(row[iDur])),
      avg_view_pct: r1(num(row[iPct])),
    });
  }
  return out;
}

// Paginación + respaldos de la consulta por video. Sin red propia: `getPage(metrics, withFilter,
// startIndex)` la inyecta el runner y devuelve { ok, status, json }. Así se prueba sin YouTube.
//  1) views+engagedViews con filtro de Shorts.
//  2) Si da 400: sin engagedViews (availability.engaged_views=false).
//  3) Si el filtro creatorContentType da 400: sin filtro (shorts_filter=false; el runner
//     se queda luego con los Shorts del inventario).
// Pagina de `page` en `page` hasta `maxRows`, y corta en la primera página vacía o incompleta.
export const PER_VIDEO_FULL = "views,engagedViews,averageViewDuration,averageViewPercentage";
export const PER_VIDEO_BASIC = "views,averageViewDuration,averageViewPercentage";

export async function fetchPerVideoAll(getPage, opts = {}) {
  const page = opts.page || 200, maxRows = opts.maxRows || 1000;
  const availability = { per_video: false, engaged_views: false, shorts_filter: false };
  async function all(metrics, withFilter) {
    const rows = [];
    for (let start = 1; start <= maxRows; start += page) {
      const r = await getPage(metrics, withFilter, start);
      if (!r || !r.ok) return { ok: false, status: r ? r.status : null };
      const parsed = parsePerVideoRows((r.json || {}).columnHeaders, (r.json || {}).rows);
      if (parsed == null) return { ok: false, status: "columnas" };
      if (!parsed.length) break;
      rows.push(...parsed);
      if (parsed.length < page) break;
    }
    return { ok: true, rows: rows.slice(0, maxRows) };
  }
  const intentos = [[PER_VIDEO_FULL, true], [PER_VIDEO_BASIC, true], [PER_VIDEO_FULL, false], [PER_VIDEO_BASIC, false]];
  let res = { ok: false, status: null };
  for (const [metrics, withFilter] of intentos) {
    res = await all(metrics, withFilter);
    if (res.ok) {
      availability.per_video = true;
      availability.engaged_views = metrics === PER_VIDEO_FULL;
      availability.shorts_filter = withFilter;
      return { rows: res.rows, availability, status: null };
    }
    if (res.status !== 400) break; // 401/403/500/columnas: no tiene sentido reintentar
  }
  return { rows: [], availability, status: res.status };
}

// Respaldo sin filtro de la API: quedarse solo con los Shorts del inventario del MISMO canal
// (misma regla que episode_calc: 0 < seconds <= 90).
export function onlyInventoryShorts(rows, inventory) {
  const shorts = new Set((inventory || [])
    .filter((v) => v && v.video_id && Number(v.seconds) > 0 && Number(v.seconds) <= 90)
    .map((v) => v.video_id));
  return (rows || []).filter((p) => p && shorts.has(p.video_id));
}

// Índice video_id -> métricas: une la curva (ret.videos) con las métricas por video
// (ret.per_video). Sin per_video el índice es el mismo que el de antes (solo curvas).
// Los campos de la curva mandan; per_video solo agrega views/engaged_views/avg_view_*.
export function retentionIndex(ret) {
  const idx = {};
  const r = ret || {};
  for (const p of Array.isArray(r.per_video) ? r.per_video : []) {
    if (!p || !p.video_id) continue;
    idx[p.video_id] = {
      video_id: p.video_id,
      views: p.views != null ? p.views : null,
      engaged_views: p.engaged_views != null ? p.engaged_views : null,
      avg_view_sec: p.avg_view_sec != null ? p.avg_view_sec : null,
      avg_view_pct: p.avg_view_pct != null ? p.avg_view_pct : null,
    };
  }
  for (const v of Array.isArray(r.videos) ? r.videos : []) {
    if (!v || !v.video_id) continue;
    idx[v.video_id] = { ...(idx[v.video_id] || {}), ...v };
  }
  return idx;
}
