// shorts_timing.mjs — lee el timing.json del video largo para shorts_plan.
//
// Por que existe: cuando el objeto ya no esta en R2, `wrangler r2 object get`
// falla pero deja un timing.json VACIO. El script hacia `existsSync ? JSON.parse`
// y `JSON.parse("")` reventaba el job todos los dias. Y aun sin reventar, sin
// tiempos todos los momentos salian como [?-?s]: el plan no servia.
//
// readTiming devuelve null si no hay tiempos utiles (no existe, vacio, no es
// JSON, o no trae `beats` con al menos un elemento). Si los hay, { beats, total }.
import fs from "node:fs";

export function readTiming(path) {
  let texto;
  try {
    texto = fs.readFileSync(path, "utf8");
  } catch {
    return null;
  }
  // trim() tambien quita el BOM (U+FEFF cuenta como espacio en blanco en JS).
  texto = texto.trim();
  if (!texto) return null;

  let timing;
  try {
    timing = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!timing || typeof timing !== "object") return null;

  const beats = timing.beats;
  if (!Array.isArray(beats) || beats.length === 0) return null;

  const ultimo = beats[beats.length - 1] || {};
  const finUltimo = Number.isFinite(+ultimo.end) ? +ultimo.end : 0;
  const total = Number.isFinite(+timing.total) && +timing.total > 0 ? +timing.total : finUltimo;
  return { beats, total };
}
