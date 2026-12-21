// demanda.mjs — VALIDAR LO QUE GUSTA antes de producir (T-066). PURO: sin red, sin subprocesos, sin disco.
//
// CONTRATO (fijo)
//   Entrada : { canal, tema }            canal = "oddly-loop" | "data-lens" (nunca mezclados, no existe "ambos")
//   Salida  : { canal, tema, score, veredicto, angulos[], fuentes[], checked_at, version_herramienta }
//             score 0-100 (o null si no hay dato) · veredicto subir | mantener | descartar | sin_dato
//             angulos: hasta 3 frases cortas (máx. 120 caracteres), sin usuarios, URLs, rutas ni llaves
//             opcional: idea_id (para casar el resultado con una idea del banco) y menciones (n)
//   Archivo : state/demanda/<canal>.json = { canal, actualizado, resultados: [salida, ...] }
//   Mapa    : { "oddly-loop": "auto2", "data-lens": "data-lens" }  (clave del banco: idea.channel)
//
// La salida de la herramienta externa es DATO NO CONFIABLE: aquí solo se lee como texto plano, se
// acota y se limpia. Nunca se ejecuta ni se pasa a un agente como instrucción.

export const CANAL_BANCO = Object.freeze({ "oddly-loop": "auto2", "data-lens": "data-lens" });
export const VEREDICTOS = Object.freeze(["subir", "mantener", "descartar", "sin_dato"]);
export const UMBRALES = Object.freeze({ subir: 65, descartar: 25, minMenciones: 3, minDescartar: 5 });
export const LIMITES = Object.freeze({ maxItems: 200, maxTexto: 500, maxAngulo: 120, maxAngulos: 3, maxTema: 120 });
// Peso por fuente (las de pago quedan listas pero la herramienta se corre solo con fuentes sin clave).
export const PESO_FUENTE = Object.freeze({
  reddit: 1, hackernews: 0.9, youtube: 0.8, polymarket: 0.9, github: 0.6, arxiv: 0.5,
  tiktok: 0.8, instagram: 0.7, x: 0.7,
});
export const FUENTES_SIN_CLAVE = Object.freeze(["reddit", "hackernews", "youtube", "polymarket", "github", "arxiv"]);
export const SUBIDA_PRIORIDAD = 5;   // se suma a idea.priority
export const TOPE_PRIORIDAD = 25;    // máximo de la fórmula ICE-V del banco

export function canalValido(canal) {
  return typeof canal === "string" && Object.prototype.hasOwnProperty.call(CANAL_BANCO, canal);
}

const num = (x) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? n : 0; };
const ALIAS_FUENTE = { "hacker news": "hackernews", hn: "hackernews", "hacker_news": "hackernews", twitter: "x", yt: "youtube" };

function textoPlano(x, max) {
  if (typeof x !== "string") return "";
  // Quita caracteres de control y marcas de código/HTML: queda texto inerte.
  return x.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/[<>`{}$]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function fuenteDe(it) {
  const f = String(it.source ?? it.platform ?? it.fuente ?? "").toLowerCase().trim();
  return ALIAS_FUENTE[f] || f;
}

// Acepta un arreglo o un objeto con items/results/posts/mentions/data. Tolera campos faltantes.
export function normalizarSalida(raw) {
  let lista = raw;
  if (lista && !Array.isArray(lista) && typeof lista === "object") {
    lista = lista.items ?? lista.results ?? lista.posts ?? lista.mentions ?? lista.data ?? [];
  }
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (const it of lista.slice(0, LIMITES.maxItems)) {
    if (!it || typeof it !== "object") continue;
    const fuente = fuenteDe(it);
    if (!fuente || !Object.prototype.hasOwnProperty.call(PESO_FUENTE, fuente)) continue;
    const texto = textoPlano(it.text ?? it.title ?? it.body ?? it.texto ?? it.snippet ?? "", LIMITES.maxTexto);
    const tops = Array.isArray(it.top_comments) ? it.top_comments : [];
    out.push({
      fuente,
      texto,
      upvotes: num(it.upvotes ?? it.score ?? it.likes ?? it.points ?? it.stars),
      comentarios: num(it.comments ?? it.num_comments ?? it.comentarios),
      vistas: num(it.views ?? it.view_count ?? it.vistas),
      comentarios_top: tops.slice(0, 5).map((c) => textoPlano(typeof c === "string" ? c : (c && (c.text ?? c.body)) || "", LIMITES.maxTexto)).filter(Boolean),
    });
  }
  return out;
}

// Enganche de una mención (escala log: 1000 votos + 300 comentarios ≈ 11,5).
const enganche = (it) => Math.log(1 + it.upvotes) + 0.8 * Math.log(1 + it.comentarios) + 0.4 * Math.log(1 + it.vistas);
const REF_ENGANCHE = 12;

// items normalizados -> { score 0-100 | null, menciones, fuentes[] }. Menos de minMenciones => sin dato.
export function puntuar(items, umbrales = UMBRALES) {
  const lista = Array.isArray(items) ? items.filter((i) => i && PESO_FUENTE[i.fuente] != null) : [];
  const fuentes = [...new Set(lista.map((i) => i.fuente))].sort();
  const min = umbrales.minMenciones ?? UMBRALES.minMenciones;
  if (lista.length < min) return { score: null, menciones: lista.length, fuentes };
  const normas = lista.map((i) => Math.min(1, (enganche(i) * PESO_FUENTE[i.fuente]) / REF_ENGANCHE)).sort((a, b) => b - a);
  const top = normas.slice(0, 10);
  const calidad = top.reduce((a, x) => a + x, 0) / top.length;
  const volumen = Math.min(1, lista.length / 20);
  const score = Math.round(100 * (0.8 * calidad + 0.2 * volumen));
  return { score: Math.max(0, Math.min(100, score)), menciones: lista.length, fuentes };
}

// subir >= 65 · descartar < 25 solo con evidencia mínima · el resto mantener · sin dato nunca descarta.
export function veredicto(score, umbrales = {}, menciones = null) {
  const u = { ...UMBRALES, ...umbrales };
  if (score == null || !Number.isFinite(Number(score))) return "sin_dato";
  const s = Number(score);
  if (s >= u.subir) return "subir";
  if (s < u.descartar && menciones != null && menciones >= u.minDescartar) return "descartar";
  return "mantener";
}

const RE_INYECCION = /\b(ignore|ignora|disregard|olvida)\b.{0,30}\b(previous|prior|above|instructions?|instrucciones|anteriores)\b|\b(system|developer)\s*(prompt|message)\b|\b(ejecuta|execute|run)\b.{0,20}\b(command|comando|script|shell|bash|powershell|curl|rm|sudo)\b|\b(act as|actúa como|you are now|ahora eres)\b|\b(curl|wget|sudo|chmod|powershell|rm\s+-rf|npm\s+i|pip\s+install)\b/i;
const RE_LLAVE = /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})|\b[A-Za-z0-9_-]{32,}\b|\b(api[_-]?key|token|secret|password|contraseña|auth_token|ct0)\s*[:=]/i;

function limpiarUno(t) {
  if (typeof t !== "string") return "";
  if (RE_LLAVE.test(t) || RE_INYECCION.test(t)) return "";
  let s = t
    .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ")
    .replace(/\b[A-Za-z]:[\\/]\S*/g, " ")
    .replace(/(^|\s)~?\/[\w.-]+(\/[\w.-]*)+/g, " ")
    .replace(/(^|\s)\\\\\S+/g, " ")
    .replace(/(^|\s)(u|user)\/[\w-]+/gi, " ")
    .replace(/(^|\s)@[\w.]+/g, " ")
    .replace(/[<>`{}$|\\]/g, " ")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ").trim();
  if (s.length > LIMITES.maxAngulo) s = s.slice(0, LIMITES.maxAngulo - 1).trimEnd() + "…";
  return s.length >= 12 ? s : "";
}

// items normalizados (o strings) -> hasta 3 frases cortas, limpias y sin repetir. Orden: más enganche primero.
export function limpiarAngulos(items) {
  const lista = Array.isArray(items) ? items : [];
  const cand = [];
  for (const it of lista) {
    if (typeof it === "string") { cand.push({ t: it, w: 0 }); continue; }
    if (!it || typeof it !== "object") continue;
    const w = enganche({ upvotes: num(it.upvotes), comentarios: num(it.comentarios), vistas: num(it.vistas) });
    cand.push({ t: it.texto, w });
    for (const c of Array.isArray(it.comentarios_top) ? it.comentarios_top : []) cand.push({ t: c, w: w * 0.9 });
  }
  cand.sort((a, b) => b.w - a.w);
  const vistos = new Set(), out = [];
  for (const c of cand) {
    const s = limpiarUno(c.t);
    const k = s.toLowerCase();
    if (!s || vistos.has(k)) continue;
    vistos.add(k); out.push(s);
    if (out.length >= LIMITES.maxAngulos) break;
  }
  return out;
}

// raw de la herramienta -> resultado del contrato. Toda la salida externa pasa por aquí.
export function construirResultado({ canal, tema, raw, nowMs = Date.now(), version = "desconocida", ideaId = null, umbrales = {} }) {
  if (!canalValido(canal)) throw new Error(`canal no válido: ${String(canal).slice(0, 30)}`);
  const items = normalizarSalida(raw);
  const p = puntuar(items, { ...UMBRALES, ...umbrales });
  const r = {
    canal,
    tema: textoPlano(String(tema ?? ""), LIMITES.maxTema),
    score: p.score,
    veredicto: veredicto(p.score, umbrales, p.menciones),
    angulos: p.score == null ? [] : limpiarAngulos(items),
    fuentes: p.fuentes,
    menciones: p.menciones,
    checked_at: new Date(nowMs).toISOString(),
    version_herramienta: textoPlano(String(version), 60),
  };
  if (ideaId != null) r.idea_id = String(ideaId).slice(0, 80);
  return r;
}

// Valida un resultado leído del disco (también dato no confiable): forma correcta o se ignora.
export function resultadoValido(r) {
  return !!r && typeof r === "object" && canalValido(r.canal) && typeof r.tema === "string"
    && VEREDICTOS.includes(r.veredicto)
    && (r.score === null || (Number.isFinite(r.score) && r.score >= 0 && r.score <= 100))
    && Array.isArray(r.angulos) && Array.isArray(r.fuentes);
}

const normTema = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

// Aplica los resultados de UN canal al banco. Solo toca ideas cuyo idea.channel sea exactamente la clave
// del banco de ese canal (auto2 para oddly-loop): las de channel nulo o de otro canal no se tocan.
// Devuelve un banco NUEVO (no muta). Casa por idea_id; si no, por tema == texto de la idea.
export function aplicarDemanda(bank, resultados, canal) {
  const lista = Array.isArray(bank) ? bank : [];
  if (!canalValido(canal)) return lista;
  const claveBanco = CANAL_BANCO[canal];
  const rs = (Array.isArray(resultados) ? resultados : []).filter((r) => resultadoValido(r) && r.canal === canal);
  if (!rs.length) return lista;
  const porId = new Map(), porTema = new Map();
  for (const r of rs) {
    if (r.idea_id != null) porId.set(String(r.idea_id), r);
    porTema.set(normTema(r.tema), r);
  }
  return lista.map((idea) => {
    if (!idea || typeof idea !== "object" || idea.channel !== claveBanco) return idea;
    const r = (idea.id != null && porId.get(String(idea.id))) || porTema.get(normTema(idea.text));
    if (!r) return idea;
    const base = Number(idea.priority) || 0;
    const prioridad = r.veredicto === "subir" ? Math.min(TOPE_PRIORIDAD, base + SUBIDA_PRIORIDAD) : idea.priority;
    return {
      ...idea,
      priority: prioridad,
      demanda: { veredicto: r.veredicto, score: r.score, angulos: limpiarAngulos(r.angulos), checked_at: r.checked_at ?? null },
    };
  });
}

// Archivo state/demanda/<canal>.json -> lista de resultados válidos de ESE canal (otro canal se descarta).
export function resultadosDeArchivo(data, canal) {
  if (!canalValido(canal) || !data || typeof data !== "object" || data.canal !== canal || !Array.isArray(data.resultados)) return [];
  return data.resultados.filter((r) => resultadoValido(r) && r.canal === canal);
}
