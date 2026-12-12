// hook_library.mjs — Biblioteca de ganchos MEDIDA de Oddly (T-018). PURO, sin red.
// Agrupa los Shorts maduros por PLANTILLA de gancho (más fina que classifyHook) y mide por
// plantilla: cuántos videos, cuántos "hits", tasa de hits, LIFT sobre la tasa base del canal,
// % visto medio y segundos vistos medios. De ahí sale un estado: usar / evitar / probando / neutral.
//
// Por qué lift y no la tasa a secas (lección del 2026-10-03, ver findOutliers): si el 90% del canal
// es listicle, el 90% de los ganadores serán listicles aunque el listicle sea neutro. Se compara
// la tasa de hits de la plantilla contra la del canal entero; n<5 queda en "probando" para no
// encerrar el canal en un solo formato por dos videos con suerte.
import { SCALE_RATIO } from "./video_score.mjs";

const MATURE_DAYS = 5;   // igual que video_score.mjs
const MIN_VIEWS = 50;    // igual que video_score.mjs

// Descripciones FIJAS (son lo único de la biblioteca que llega al prompt del guionista, junto con
// números). Nunca títulos ni texto venido de R2.
export const TEMPLATES = {
  why_question: "Pregunta \"Why...?\" sobre un sujeto concreto (p. ej. \"Why do otters hold hands?\")",
  what_happens: "Pregunta \"What happens when/if...?\" que promete ver el resultado",
  how_question: "Pregunta \"How...?\" sobre cómo funciona o se hace algo",
  other_question: "Otra pregunta directa (Can/Does/Is/Which...?)",
  number_list: "Lista con número al inicio (\"10 facts...\", \"Top 5...\")",
  curiosity: "Brecha de curiosidad con palabra gancho (secret, nobody, hidden, truth...)",
  contrast: "Contraste o comparación (vs, before/after, instead)",
  statement: "Afirmación directa, sin pregunta ni número",
};

export function hookTemplate(title) {
  const raw = String(title || "").replace(/#\w+/g, "").trim();
  const t = raw.toLowerCase();
  if (!t) return "statement";
  if (/^(¿\s*)?(why|por qu[eé])\b/.test(t)) return "why_question";
  if (/^(¿\s*)?what\s+(happens|would happen|happened|if)\b/.test(t) || /^(¿\s*)?qu[eé] pasa\b/.test(t)) return "what_happens";
  if (/^(¿\s*)?(how|c[oó]mo)\b/.test(t)) return "how_question";
  if (raw.includes("?") || /^¿/.test(raw) || /^(what|when|who|where|which|can|could|does|do|did|is|are|would|should|will)\b/.test(t)) return "other_question";
  if (/^\$?\d/.test(t) || /^(top|the top)\b/.test(t)) return "number_list";
  if (/\b(secret|nobody|never|hidden|truth|actually|really|surprising|shocking)\b/.test(t)) return "curiosity";
  if (/\b(vs\.?|versus|before|after|instead)\b/.test(t)) return "contrast";
  return "statement";
}

export const QUESTION_TEMPLATES = ["why_question", "what_happens", "how_question", "other_question"];

const fin = (x) => (x != null && Number.isFinite(Number(x)) ? Number(x) : null);
const round = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

// episodes: los del canal (episode_calc). retIndex: retentionIndex del MISMO canal (opcional).
// opts: { matureDays, minViews, hitPct (+30 = SCALE_RATIO), minN (5), liftUse (1.3), liftAvoid (0.7), now, channel }
export function buildHookLibrary(episodes, retIndex = {}, opts = {}) {
  const matureDays = opts.matureDays != null ? opts.matureDays : MATURE_DAYS;
  const minViews = opts.minViews != null ? opts.minViews : MIN_VIEWS;
  const hitPct = opts.hitPct != null ? opts.hitPct : Math.round((SCALE_RATIO - 1) * 100);
  const minN = opts.minN != null ? opts.minN : 5;
  const liftUse = opts.liftUse != null ? opts.liftUse : 1.3;
  const liftAvoid = opts.liftAvoid != null ? opts.liftAvoid : 0.7;
  const idx = retIndex || {};

  const eps = (episodes || []).filter((e) => e && e.video_id
    && (e.format == null || e.format === "short")
    && e.age_days != null && e.age_days >= matureDays
    && (Number(e.views) || 0) >= minViews
    && fin(e.vs_baseline_pct) != null);

  const isHit = (e) => fin(e.vs_baseline_pct) >= hitPct;
  const totalHits = eps.filter(isHit).length;
  const base = eps.length ? totalHits / eps.length : null;

  const by = {};
  for (const e of eps) {
    const k = hookTemplate(e.title);
    const g = (by[k] = by[k] || { n: 0, hits: 0, pct: [], sec: [] });
    g.n++;
    if (isHit(e)) g.hits++;
    const r = idx[e.video_id] || {};
    const pct = fin(r.avg_view_pct) != null ? fin(r.avg_view_pct) : fin(e.avg_view_pct);
    const sec = fin(r.avg_view_sec) != null ? fin(r.avg_view_sec) : fin(e.avg_view_sec);
    if (pct != null) g.pct.push(pct);
    if (sec != null) g.sec.push(sec);
  }

  const ORDER = { usar: 0, probando: 1, neutral: 2, evitar: 3 };
  const templates = Object.entries(by).map(([template, g]) => {
    const hitRate = g.n ? g.hits / g.n : null;
    const lift = base ? hitRate / base : null;
    let state;
    if (g.n < minN) state = "probando";
    else if (lift != null && lift >= liftUse) state = "usar";
    else if (lift != null && lift <= liftAvoid) state = "evitar";
    else state = "neutral";
    return {
      template, description: TEMPLATES[template] || TEMPLATES.statement,
      n: g.n, hits: g.hits,
      hit_rate: round(hitRate, 3), base_hit_rate: round(base, 3), lift: round(lift, 2),
      avg_view_pct: round(mean(g.pct), 1), avg_view_sec: round(mean(g.sec), 1), n_with_retention: g.pct.length,
      state,
    };
  }).sort((a, b) => (ORDER[a.state] - ORDER[b.state]) || ((b.lift || 0) - (a.lift || 0)) || (b.n - a.n));

  return {
    at: new Date(opts.now != null ? opts.now : Date.now()).toISOString(),
    channel: opts.channel || "auto2",
    n_mature: eps.length, hits: totalHits, base_hit_rate: round(base, 3),
    rules: { hit: `vs_baseline_pct >= +${hitPct}%`, mature: `>= ${matureDays} días y >= ${minViews} vistas`, min_n: minN, lift_usar: liftUse, lift_evitar: liftAvoid },
    templates,
    note: "Lift = tasa de hits de la plantilla / tasa del canal (corregido por tasa base). usar/evitar exige n>=min_n. Sugerencia, no prohibición.",
  };
}

// --- Bloque para el prompt del guionista ----------------------------------------------------
// SEGURIDAD: el JSON viene de R2. Del archivo solo se usan (a) claves de plantilla que existen en
// TEMPLATES (las descripciones salen de AQUÍ, no del archivo) y (b) números finitos acotados.
// Ningún título ni texto del archivo llega al prompt. Tope de largo. JSON vacío/inválido -> "".
// opts.exclude: plantillas que no se mencionan (p. ej. number_list en "narrado", que es el brazo
// de control del A/B de formato). opts.onlyUse: plantillas permitidas en USAR (p. ej. solo
// preguntas en "puro", donde el título es pregunta por el A/B hook_question_vs_statement).
export const PROMPT_BLOCK_MAX = 700;

export function promptBlock(lib, opts = {}) {
  if (!lib || typeof lib !== "object" || !Array.isArray(lib.templates)) return "";
  const exclude = new Set(opts.exclude || []);
  const onlyUse = opts.onlyUse ? new Set(opts.onlyUse) : null;
  const max = opts.max || PROMPT_BLOCK_MAX;
  const pct = (x) => { const n = fin(x); return n == null ? null : Math.max(0, Math.min(100, Math.round(n * 100))); };
  const vis = (x) => { const n = fin(x); return n == null ? null : Math.max(0, Math.min(100, Math.round(n))); };
  const seen = new Set();
  const usar = [], evitar = [];
  for (const t of lib.templates.slice(0, 20)) {
    if (!t || typeof t !== "object") continue;
    const k = typeof t.template === "string" ? t.template : "";
    if (!Object.prototype.hasOwnProperty.call(TEMPLATES, k) || exclude.has(k) || seen.has(k)) continue;
    if (t.state !== "usar" && t.state !== "evitar") continue;
    if (t.state === "usar" && onlyUse && !onlyUse.has(k)) continue;
    seen.add(k);
    const hr = pct(t.hit_rate), br = pct(t.base_hit_rate), av = vis(t.avg_view_pct);
    const n = fin(t.n) == null ? null : Math.max(0, Math.min(100000, Math.round(fin(t.n))));
    const datos = [hr != null && br != null ? `${hr}% de hits vs ${br}% del canal` : null, av != null ? `${av}% visto` : null, n != null ? `n=${n}` : null].filter(Boolean).join(", ");
    const linea = `${TEMPLATES[k]}${datos ? ` (${datos})` : ""}`;
    (t.state === "usar" ? usar : evitar).push(linea);
  }
  if (!usar.length && !evitar.length) return "";
  let s = "GANCHOS MEDIDOS EN ESTE CANAL (sugerencia por datos, NO regla: si choca con otra instrucción de este prompt, manda la otra; no copies temas). ";
  if (usar.length) s += `USAR de preferencia: ${usar.join("; ")}. `;
  if (evitar.length) s += `EVITAR si puedes: ${evitar.join("; ")}. `;
  if (s.length > max) s = s.slice(0, max - 1).replace(/[;,(]?\s*\S*$/, "") + ".";
  return s + "\n";
}
