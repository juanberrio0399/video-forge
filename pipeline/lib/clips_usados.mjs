// clips_usados.mjs — MEMORIA de clips de stock ya usados por Oddly Loop (lógica pura, sin red).
// Por qué existe: build_compilation elegía al azar entre los 15 primeros resultados de Pexels/Pixabay
// y no recordaba nada de un video a otro, así que varios Shorts repetían los mismos clips.
// La memoria vive en R2 (channel/auto2/clips_usados.json) como { "pexels:123": "fecha ISO", ... }.
// Guarda solo fuente:id y fecha: nunca URLs (la de la API de Pixabay lleva la llave).
//
// Regla de oro: la memoria NUNCA tumba la producción. Si el archivo está roto se trata como vacío,
// y si ya no quedan clips nuevos se reusa el que lleva más tiempo sin salir.
import { keepStock } from "../footage_filter.mjs";

export const MAX_USADOS = 5000;

/** Clave estable de un clip: "pexels:123". */
export const claveClip = (source, id) => `${String(source || "").toLowerCase()}:${String(id ?? "")}`;

/** Lee la memoria desde texto JSON u objeto. Vacío, roto o con otra forma -> memoria vacía. */
export function leerUsados(json) {
  let obj = json;
  if (typeof json === "string") {
    try { obj = JSON.parse(json); } catch { return {}; }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof k === "string" && k.includes(":") && typeof v === "string" && Number.isFinite(Date.parse(v))) out[k] = v;
  }
  return out;
}

/** Recorta a las `max` entradas más recientes (descarta las más viejas). */
function recortar(usados, max = MAX_USADOS) {
  const ents = Object.entries(usados);
  if (ents.length <= max) return usados;
  ents.sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]));
  return Object.fromEntries(ents.slice(0, max));
}

/** Marca `claves` como usadas en `fecha` (ISO). No muta la entrada. Máximo MAX_USADOS. */
export function registrar(usados, claves, fecha = new Date().toISOString(), max = MAX_USADOS) {
  const out = { ...leerUsados(usados) };
  for (const k of claves || []) if (k) out[k] = fecha;
  return recortar(out, max);
}

/** Mezcla dos memorias sin perder claves; si una clave está en ambas, gana la fecha más reciente. */
export function unir(a, b, max = MAX_USADOS) {
  const out = { ...leerUsados(a) };
  for (const [k, v] of Object.entries(leerUsados(b))) {
    if (!out[k] || Date.parse(v) > Date.parse(out[k])) out[k] = v;
  }
  return recortar(out, max);
}

/** Cuántas palabras de la consulta trae el texto del candidato (para ponerlo primero). */
function afinidad(text, query) {
  const t = String(text || "").toLowerCase();
  return String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
    .reduce((n, w) => n + (new RegExp(`\\b${w}`).test(t) ? 1 : 0), 0);
}

/**
 * Elige un clip entre `candidatos` ({id, text, source, ...}).
 *  1) quita los que rechaza el filtro (keepStock con la consulta),
 *  2) quita los ya usados en otros videos y los ya puestos en ESTE video,
 *  3) de los que quedan, primero los que traen palabras de la consulta (al azar dentro de cada nivel).
 * Si no queda ninguno nuevo y `permitirReuso`, devuelve el que lleva más tiempo sin usarse
 * (evitando, si se puede, repetir dentro de este video) con `reusado: true`.
 * Devuelve { elegido, rechazados, reusado } — elegido es null si no hay nada usable.
 */
export function elegir(candidatos, usados, enEsteVideo, query, { permitirReuso = true, minAfinidad = 0, rnd = Math.random } = {}) {
  const mem = leerUsados(usados);
  const ya = enEsteVideo instanceof Set ? enEsteVideo : new Set(enEsteVideo || []);
  const lista = Array.isArray(candidatos) ? candidatos.filter((c) => c && c.id != null) : [];
  const limpios = lista.filter((c) => keepStock(c.text, query));
  const rechazados = lista.length - limpios.length;
  const clave = (c) => claveClip(c.source, c.id);

  // minAfinidad >= 1: solo acepta nuevos que traigan palabras de la consulta (el ensamblador lo usa
  // primero, para que un clip nuevo pero fuera de tema no le gane a uno relevante de otra página).
  const nuevos = limpios.filter((c) => !mem[clave(c)] && !ya.has(clave(c)));
  const orden = nuevos.map((c) => ({ c, a: afinidad(c.text, query), r: rnd() }))
    .filter((x) => x.a >= minAfinidad)
    .sort((x, y) => y.a - x.a || x.r - y.r);
  if (orden.length) return { elegido: orden[0].c, rechazados, reusado: false };
  if (minAfinidad > 0) return { elegido: null, rechazados, reusado: false };
  if (!permitirReuso) return { elegido: null, rechazados, reusado: false };

  const fecha = (c) => (mem[clave(c)] ? Date.parse(mem[clave(c)]) : Infinity);
  const masViejo = (xs) => xs.slice().sort((x, y) => fecha(x) - fecha(y))[0] || null;
  const fueraDeEste = limpios.filter((c) => !ya.has(clave(c)));
  const pick = masViejo(fueraDeEste) || masViejo(limpios);
  return { elegido: pick ? { ...pick, reusado: true } : null, rechazados, reusado: !!pick };
}
