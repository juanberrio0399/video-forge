// hook_card.mjs — TARJETA DE GANCHO de Oddly: texto grande en los primeros 2,5 s.
//
// Por qué: la mayoría ve los Shorts sin sonido, y Oddly abría solo con el clip y un subtítulo
// chico abajo. history_short.mjs y data_shock_short.mjs ya queman una tarjeta así; esto la
// porta al ensamblador de Oddly (build_compilation.mjs) como funciones puras y con pruebas.
//
// La tarjeta respeta el experimento de gancho "dato-vs-sensorial" (oddly_goal.mjs): el brazo
// sensorial pide abrir "sin texto explicativo en el primer segundo", así que ahí se apaga. Los
// otros brazos (y las piezas sin experimento) la llevan igual en los dos lados: no contamina.
import { HOOK_PAIRS } from "./oddly_goal.mjs";

export const HOOK_CARD_MAX = 32;       // caracteres en total
export const HOOK_CARD_ONE_LINE = 16;  // de ahí en adelante se parte en 2 líneas (se lee en celular)
export const HOOK_CARD_SEC = 2.5;      // visible de 0 a 2,5 s
export const HOOK_CARD_BEAT_WORDS = 5; // el beat 1 solo sirve de respaldo si entero es así de corto
export const HOOK_CARD_FADE_IN = 0.3;
export const HOOK_CARD_FADE_OUT_FROM = 2.0;

/** Brazo del experimento de gancho que trae la idea del cerebro ("data", "sensory"...), o null.
 *  Se busca el texto EXACTO de cada brazo de HOOK_PAIRS: brain_live lo pega tal cual. */
export function hookArmFromIdea(idea) {
  const s = String(idea || "");
  if (!s) return null;
  for (const par of HOOK_PAIRS) {
    for (const arm of par.arms) {
      const t = par.text && par.text[arm];
      if (t && s.includes(t)) return arm;
    }
  }
  return null;
}

/** La tarjeta va encendida salvo en el brazo sensorial (que por definición abre sin texto). */
export function hookCardOn(arm) {
  return arm !== "sensory";
}

const limpio = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

/** Recorta a `max` caracteres sin partir palabras (solo una palabra más larga que `max` se corta). */
export function cortarPorPalabra(texto, max = HOOK_CARD_MAX) {
  const s = limpio(texto);
  if (s.length <= max) return s;
  const corte = s.slice(0, max + 1).lastIndexOf(" ");
  return s.slice(0, corte > 0 ? corte : max).trim();
}

const numeros = (t) => (String(t || "").match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/,(?=\d{3}(?!\d))/g, ""));

/** ¿Cada cifra del texto aparece en algún beat? La tarjeta no puede estrenar un dato que el
 *  video no dice (la IA podría inventarlo para sonar más fuerte). Sin cifras, pasa. */
export function hookCardNumbersBacked(text, vm) {
  const enBeats = new Set(((vm && vm.beats) || []).flatMap((b) => numeros(b && (b.text || b.subtitle))));
  return numeros(text).every((n) => enBeats.has(n));
}

/** Texto de la tarjeta, en MAYÚSCULAS y sin caracteres de control: hook_card de la IA o
 *  thumb_text (máx. 32 sin partir palabras). De respaldo, solo una frase ENTERA que quepa en 32:
 *  el beat 1 si tiene 5 palabras o menos, o el título sin #Shorts. Nunca media frase ("DID YOU
 *  KNOW THAT THE"): si nada sirve, devuelve "" y no hay tarjeta. Ningún candidato puede traer una
 *  cifra que no salga en los beats. */
export function hookCardText(vm) {
  const v = vm || {};
  const respaldado = (t) => !!t && hookCardNumbersBacked(t, v);
  const propuesto = [v.hook_card, v.thumb_text].map(limpio).find(respaldado);
  const beat1 = limpio(((v.beats || [])[0] || {}).text);
  const titulo = limpio(String(v.title || "").replace(/#shorts/gi, ""));
  const respaldo = [beat1.split(" ").length <= HOOK_CARD_BEAT_WORDS ? beat1 : "", titulo]
    .find((t) => respaldado(t) && t.length <= HOOK_CARD_MAX);
  return cortarPorPalabra((propuesto || respaldo || "").toUpperCase());
}

/** Segundos que espera el subtítulo de un clip que empieza en `inicio` (segundos del video final)
 *  mientras la tarjeta está encendida. En vertical esperan todos los que arrancan antes de que la
 *  tarjeta se vaya (un solo texto dominante); en horizontal, solo el que la repite. */
export function hookCardSubtitleWait({ inicio = 0, vertical = true, repite = false } = {}) {
  if (!vertical && !repite) return 0;
  return Math.max(0, +(HOOK_CARD_SEC - inicio).toFixed(2));
}

/** ¿La tarjeta dice lo mismo con que arranca el subtítulo? Entonces se leería dos veces. */
export function hookCardRepiteSubtitulo(card, subtitulo) {
  const c = limpio(card).toUpperCase();
  return !!c && limpio(subtitulo).toUpperCase().startsWith(c);
}

/** ¿El texto trae un número? El brazo "data" pide un número o dato concreto en pantalla. */
export function hookCardHasNumber(text) {
  return /\d/.test(String(text || ""));
}

/** Línea para el log de Actions con lo que el manifiesto dice del gancho: compilation_manifest.json
 *  se pierde con el runner, así que la corrida privada se revisa aquí. Es UNA sola línea (JSON
 *  escapa los saltos) y empieza con texto fijo. */
export function hookCardManifestLine(manifest) {
  const m = manifest || {};
  return "Manifiesto gancho: " + JSON.stringify({
    hook_card: !!(m.transform && m.transform.hook_card),
    hook_arm: m.hook_arm ?? null,
    hook_card_text: m.hook_card_text ?? null,
    hook_card_has_number: m.hook_card_has_number, // solo existe (en false) si el brazo "data" salió sin número
    hook_card_delayed_subtitles: m.hook_card_delayed_subtitles || [],
  });
}

/** Líneas de la tarjeta: una si es corta; si no, 2 lo más parejas posible. */
export function hookCardLines(text) {
  const s = limpio(text);
  const w = s.split(" ");
  if (s.length <= HOOK_CARD_ONE_LINE || w.length < 2) return [s];
  let mejor = null;
  for (let i = 1; i < w.length; i++) {
    const lineas = [w.slice(0, i).join(" "), w.slice(i).join(" ")];
    const largo = Math.max(lineas[0].length, lineas[1].length);
    if (!mejor || largo < mejor.largo) mejor = { lineas, largo };
  }
  return mejor.lineas;
}

/** Tamaño de letra según la línea más larga (~0,66 × tamaño por carácter en negrita): de 64 a
 *  80 px, y solo baja de 64 si una línea no cabe en el cuadro. */
export function hookCardFontSize(text, W = 1080) {
  const n = Math.max(7, ...hookCardLines(text).map((l) => l.length));
  const ideal = Math.round((W * 0.83) / n / 0.66);
  const cabe = Math.floor((W * 0.95) / n / 0.66);
  return Math.min(80, Math.max(ideal, Math.min(64, cabe)));
}

/** Filtro drawtext de la tarjeta (portado de history_short.mjs). El texto NUNCA se interpola:
 *  va por `textfile` + `expansion=none`. Empieza con "drawtext=" (sin coma delante). */
export function hookCardFilter({ textfile, font, W = 1080, text = "" }) {
  const fsz = hookCardFontSize(text, W);
  const T = HOOK_CARD_SEC, A = HOOK_CARD_FADE_IN, B = HOOK_CARD_FADE_OUT_FROM;
  return `drawtext=textfile='${textfile}':fontfile='${font}':expansion=none:fontcolor=white:fontsize=${fsz}` +
    `:borderw=9:bordercolor=black@0.9:shadowcolor=black@0.55:shadowx=4:shadowy=4` +
    `:x=(w-text_w)/2:y=(h*0.26):text_align=C:line_spacing=10` +
    `:enable='lt(t\\,${T})':alpha='if(lt(t\\,${A})\\,t/${A}\\,if(lt(t\\,${B})\\,1\\,max(0\\,(${T}-t)/${T - B})))'`;
}

/**
 * Igual que hookCardFilter pero con UNA línea de texto por archivo (un drawtext por línea, encadenados).
 * El ffmpeg de los runners dibuja el salto de línea de un textfile como un cuadrito vacío al final de
 * cada línea ("GRAINS□"); con una línea por drawtext no hay saltos que dibujar.
 */
export function hookCardFilterLineas({ textfiles, font, W = 1080, text = "" }) {
  const fsz = hookCardFontSize(text, W);
  return textfiles
    .map((tf, k) => hookCardFilter({ textfile: tf, font, W, text }).replace("y=(h*0.26)", `y=(h*0.26+${k * (fsz + 10)})`))
    .join(",");
}
