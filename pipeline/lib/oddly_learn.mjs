// oddly_learn.mjs — qué aprende el guion de Oddly (ODDLY_LEARN) del rendimiento del canal.
//
// Antes produce_oddly.yml le pasaba al guion los 5 títulos con más vistas/día (state.top) y
// le pedía imitarlos. Eso es la falacia de la tasa base: en un canal hecho casi entero de
// listicles, los más vistos son listicles porque TODO es listicle, y el guion fabricaba más
// de lo mismo. Ahora solo se aprende de un patrón que esté SOBRE-representado entre los
// outliers (lift >= 1,3) y con muestra (>= 3 ganadores), con los mismos umbrales que
// findOutliers (video_score.mjs). Sin patrón real, el texto sale vacío y el guion usa el
// prompt base: no se imita nada.
//
// Lee SOLO el scores.json de Oddly (channel/auto2/scores.json) que le pasen: nunca el de
// Data Lens (channel/scores.json). Los canales no se mezclan.
import fs from "node:fs";
import { PATRON_LIFT_MIN, PATRON_MIN_GANADORES } from "./video_score.mjs";

export const LEARN_MAX = 400;
const MAX_EJEMPLOS = 3;

// Sin saltos de línea ni caracteres de control: el texto va a $GITHUB_ENV, y un título de
// YouTube con "\n" podría inyectar variables en el workflow. \p{Zl} y \p{Zp} son los
// separadores de línea y de párrafo de Unicode.
const CONTROL = /[\u0000-\u001f\u007f]|\p{Zl}|\p{Zp}/gu;
const limpio = (v) => String(v ?? "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();
const sinShorts = (t) => limpio(String(t || "").replace(/#shorts/gi, ""));

/** ¿Es un patrón real? Mismos umbrales que findOutliers. */
export function patronReal(p) {
  if (!p || p.lift == null) return false;
  const lift = Number(p.lift), n = Number(p.count);
  return Number.isFinite(lift) && lift >= PATRON_LIFT_MIN && n >= PATRON_MIN_GANADORES;
}

const pct = (x) => Math.round((Number(x) || 0) * 100);
const veces = (x) => Number(Number(x).toFixed(2)); // 1.3333333 -> 1.33; 1.5 -> 1.5

/** Texto para ODDLY_LEARN a partir de un scores.json de Oddly, o "" si no hay patrón real. */
export function learnFromScores(scores) {
  const o = (scores && scores.outliers) || {};
  const pat = o.pattern || {};
  const lista = Array.isArray(o.outliers) ? o.outliers : [];
  const hook = patronReal(pat.hook) ? pat.hook : null;
  const fmt = patronReal(pat.format) ? pat.format : null;
  if (!hook && !fmt) return "";

  const partes = [];
  if (hook) partes.push(`gancho tipo "${limpio(hook.value)}" (${pct(hook.share)}% de los ganadores vs ${pct(hook.base_rate)}% del canal, x${veces(hook.lift)})`);
  if (fmt) partes.push(`formato ${limpio(fmt.value)} (${pct(fmt.share)}% de los ganadores vs ${pct(fmt.base_rate)}% del canal, x${veces(fmt.lift)})`);

  // Ejemplos SOLO de ese patrón (no los más vistos en general).
  const delPatron = (x) => (hook ? x.hook_type === hook.value : true) && (fmt ? x.format === fmt.value : true);
  let ejemplos = lista.filter((x) => x && delPatron(x));
  if (!ejemplos.length && hook && fmt) ejemplos = lista.filter((x) => x && (x.hook_type === hook.value || x.format === fmt.value));
  const titulos = [...new Set(ejemplos.map((x) => sinShorts(x.title)).filter(Boolean))].slice(0, MAX_EJEMPLOS);

  let texto = `Patrón sobre-representado entre los ganadores: ${partes.join(" · ")}.`;
  let sep = " Ejemplos: ";
  for (const t of titulos) {
    const extra = `${sep}"${t}"`;
    if ((texto + extra).length > LEARN_MAX) break;
    texto += extra;
    sep = " · ";
  }
  return limpio(texto).slice(0, LEARN_MAX);
}

/** Lo mismo desde un archivo. Nunca falla: sin archivo o con JSON roto devuelve "". */
export function learnFromFile(file) {
  try { return learnFromScores(JSON.parse(fs.readFileSync(file, "utf8"))); } catch { return ""; }
}
