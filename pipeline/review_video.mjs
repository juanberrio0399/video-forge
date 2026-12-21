// review_video.mjs — auto-review de cada video con Gemini (IA, gratis). Saca 4
// fotogramas, los manda a Gemini vision, y devuelve una critica de calidad +
// gancho/retencion + mejoras para MAS VISTAS y MONETIZACION. El resultado se
// manda al chat de Telegram junto con el video.
//
// Uso: node pipeline/review_video.mjs <video.mp4> ["titulo"] [outFile=review.txt]
import fs from "node:fs";
import { ffmpeg, ffprobeTexto } from "../shared/ffmpeg.mjs";
import { TEXT_MODELS } from "./_models.mjs";

const [video, title = "video del canal de datos", outFile = "review.txt", jsonOut = "review.json", voicemap = ""] = process.argv.slice(2);
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.log("Sin GEMINI_API_KEY -> sin auto-review."); process.exit(0); }
if (!fs.existsSync(video)) { console.log("No hay video para revisar."); process.exit(0); }

// Lee la narracion de APERTURA (ahi vive el gancho) para juzgarlo desde el guion, no de un frame.
let openingText = "";
if (voicemap && fs.existsSync(voicemap)) {
  try {
    const vm = JSON.parse(fs.readFileSync(voicemap, "utf8"));
    const beats = vm.beats || vm;
    openingText = beats.slice(0, 4).map((b) => b.text || b.line || "").join(" ").trim();
  } catch {}
}
const hookBlock = openingText
  ? `\nGANCHO (analiza el TEXTO de la narracion de apertura, ahi vive el gancho): "${openingText}"\nDi si es FUERTE o DEBIL y por que (curiosidad, cifra impactante, promesa clara). Si es debil, propon una mejor primera linea.\n`
  : "";

// Duracion para muestrear fotogramas repartidos.
let dur = 45;
try { dur = parseFloat(ffprobeTexto(["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).trim()) || 45; } catch {}
fs.mkdirSync("_rev_frames", { recursive: true });
const imgs = [];
// REVIEW_FRAMES (opcional, 1-12): cuántos fotogramas. Sin la variable, los 8 puntos de siempre.
const DEF_PUNTOS = [0.05, 0.16, 0.29, 0.42, 0.55, 0.68, 0.82, 0.94];
const nFrames = Math.round(+process.env.REVIEW_FRAMES || 0);
const ODDLY = process.env.REVIEW_CANAL === "oddly";
// Oddly: un fotograma por clip, en el CENTRO de su tramo (i+0.5)/n, para que ningun clip quede sin mirar.
// Resto de canales: el reparto de siempre.
// Si hay REVIEW_MANIFEST con start/dur por clip (lo escribe build_compilation), el frame va en start+dur/2 de cada
// clip real; el reparto uniforme (i+0.5)/n queda solo de respaldo (clips cortos podían quedar sin frame).
function centrosDeManifest() {
  const mf = process.env.REVIEW_MANIFEST;
  if (!ODDLY || !mf || !fs.existsSync(mf)) return null;
  try {
    const cl = (JSON.parse(fs.readFileSync(mf, "utf8")).clips || [])
      .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.dur) && c.dur > 0);
    if (!cl.length) return null;
    const pick = cl.length > 12 ? Array.from({ length: 12 }, (_, i) => cl[Math.floor(((i + 0.5) * cl.length) / 12)]) : cl;
    return pick.map((c) => +Math.min(0.98, Math.max(0.01, (c.start + c.dur / 2) / dur)).toFixed(3));
  } catch { return null; }
}
const centros = centrosDeManifest();
const puntos = centros
  ? centros
  : ODDLY && nFrames >= 1 && nFrames <= 12
  ? Array.from({ length: nFrames }, (_, i) => +((i + 0.5) / nFrames).toFixed(3))
  : nFrames >= 1 && nFrames <= 12 && nFrames !== DEF_PUNTOS.length
    ? Array.from({ length: nFrames }, (_, i) => +(0.05 + (0.89 * i) / Math.max(1, nFrames - 1)).toFixed(3))
    : DEF_PUNTOS;
puntos.forEach((f, i) => {
  const t = (f * dur).toFixed(1);
  const p = `_rev_frames/r${i}.jpg`;
  try { ffmpeg(["-ss", t, "-i", video, "-frames:v", "1", "-vf", "scale=720:-1", "-q:v", "5", p], { stdio: "ignore" }); imgs.push(p); } catch {}
});
if (!imgs.length) { console.log("No pude extraer fotogramas."); process.exit(0); }

// REVIEW_CANAL=oddly (opcional): cambia SOLO la primera linea y agrega el chequeo de defectos.
// Sin la variable, el prompt es exactamente el de siempre (canal de datos).
// REVIEW_TEMA (opcional): el tema del video (nicho o consulta, p. ej. "satisfying", "animales"); sin el, satisfying/ASMR.
const TEMA = (process.env.REVIEW_TEMA || "").replace(/[\r\n"`$\\]+/g, " ").trim().slice(0, 60) || "satisfying/ASMR";
const primeraLinea = ODDLY
  ? `Eres un AUDITOR experto de videos faceless de YouTube (compilación de Oddly Loop, tema: ${TEMA}; meta: mas VISTAS y RETENCION), titulo "${title}". Te doy DOS cosas: ${imgs.length} FOTOGRAMAS FIJOS y el texto de la narracion de apertura.`
  : `Eres un AUDITOR experto de videos faceless de YouTube (canal de DATOS/DINERO en ingles; meta: mas VISTAS y MONETIZACION), titulo "${title}". Te doy DOS cosas: ${imgs.length} FOTOGRAMAS FIJOS y el texto de la narracion de apertura.`;
const defectos = ODDLY
  ? `\nDEFECTOS: revisa CADA frame y señala (con su numero) si alguno se ve NEGRO, BORROSO, con MARCA DE AGUA/logo ajeno, o FUERA DE TEMA (no corresponde al tema "${TEMA}"). Si hay alguno, la nota debe bajar y debe ir en "defects" del FIX.\n🚩 Defectos: (frames con problema y cual, o "ninguno")\n`
  : "";
const prompt = `${primeraLinea}
${hookBlock}IMPORTANTE sobre los frames: son imagenes FIJAS. NO evalues animacion, transiciones, ritmo, musica ni cosas de la subida (tarjetas, suscribete): NO los ves. Evalua SOLO lo visible: iluminacion/brillo, color y contraste, composicion, legibilidad de textos y numeros, y relevancia/variedad/calidad del footage de fondo.
Feedback BREVE y ACCIONABLE, en ESPAÑOL, formato exacto:
🪝 Gancho: (fuerte o debil + 1 frase; si es debil, propon mejor apertura)
🎨 Calidad visual: (luz, color, footage; 1 frase)
📈 Mejoras concretas: (2-3 vinetas, SOLO palancas del render: luz, contraste, saturacion, footage mas relevante/variado, textos. PROHIBIDO animaciones/musica/subida.)
⭐ Nota: X/10
Maximo 120 palabras.${defectos}

Al FINAL, en una linea aparte, EXACTAMENTE:
FIX: {"score": X.X, "fixes": {"brightness": 0.0, "saturation": 0.0, "contrast": 0.0, "pace": "same"}, "footage_feedback": "", "hook": ""}
- score = la MISMA nota.
- fixes: ajustes PEQUEÑOS -0.06..+0.10 segun lo que ves (sube brillo si oscuro, saturacion/contraste si plano). pace siempre "same".
- footage_feedback: 6-12 palabras con QUE mejorar del footage el proximo intento (mas relevante al tema, mas variado, mas cinematografico), o "" si esta bien.
- hook: "fuerte" o "debil" + 3-6 palabras de por que.${ODDLY ? `
- defects: lista de strings "N: defecto" (N = numero de frame, defecto = negro, borroso, marca de agua o fuera de tema). Lista vacia [] si no hay ninguno. Agrega esa clave al JSON del FIX: "defects": ["3: marca de agua"].` : ""}
Numeros y strings validos.`;

const parts = [{ text: prompt }, ...imgs.map((p) => ({ inline_data: { mime_type: "image/jpeg", data: fs.readFileSync(p).toString("base64") } }))];
const models = TEXT_MODELS;

let out = "";
for (const m of models) {
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${KEY}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts }] }),
    });
    if (!r.ok) { console.error(`${m}: ${r.status} ${(await r.text()).slice(0, 160)}`); continue; }
    const j = await r.json();
    out = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    if (out) { console.log(`(modelo: ${m})`); break; }
  } catch (e) { console.error(`${m}: ${e.message}`); }
}

function parseFix(text) {
  let score = 0;
  let fixes = { brightness: 0, saturation: 0, contrast: 0, pace: "same" };
  let footage_feedback = "";
  let hook = "";
  let defects = [];
  const m = text.match(/FIX:\s*(\{[\s\S]*\})/);
  if (m) {
    try {
      const j = JSON.parse(m[1]);
      if (Array.isArray(j.defects)) {
        defects = j.defects.filter((d) => typeof d === "string").map((d) => d.replace(/[\r\n]+/g, " ").trim().slice(0, 80))
          .filter((d) => d && !/^(ninguno|ninguna|none|n\/a|no|-)\.?$/i.test(d)).slice(0, 8);
      }
      if (j.score != null) score = +j.score || 0;
      if (j.fixes) fixes = { ...fixes, ...j.fixes };
      if (typeof j.footage_feedback === "string") footage_feedback = j.footage_feedback.slice(0, 120);
      if (typeof j.hook === "string") hook = j.hook.slice(0, 80);
    } catch {}
  }
  if (!score) {
    const s = text.match(/Nota:\s*([\d.]+)/i);
    if (s) score = +s[1] || 0;
  }
  return { score, fixes, footage_feedback, hook, defects };
}

const EMPTY = { score: 0, fixes: { brightness: 0, saturation: 0, contrast: 0, pace: "same" }, footage_feedback: "", hook: "" };
if (out) {
  const { score, fixes, footage_feedback, hook, defects } = parseFix(out);
  const human = out.replace(/\n?FIX:\s*\{[\s\S]*\}\s*$/i, "").trim();
  fs.writeFileSync(outFile, `🔍 Auto-review del video (Gemini)\n\n${human}`);
  // "defects" solo se escribe en Oddly: el review.json de Data Lens queda igual que siempre.
  fs.writeFileSync(jsonOut, JSON.stringify({ score, fixes, footage_feedback, hook, ...(ODDLY ? { defects } : {}) }));
  console.log(`nota=${score} hook=${JSON.stringify(hook)} footage_feedback=${JSON.stringify(footage_feedback)} fixes=${JSON.stringify(fixes)}`);
  console.log(human);
} else {
  fs.writeFileSync(jsonOut, JSON.stringify(EMPTY));
  console.log("Gemini no devolvio review.");
}
