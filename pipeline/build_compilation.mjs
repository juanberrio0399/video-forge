// build_compilation.mjs — ENSAMBLADOR del canal automático #2. Arma una COMPILACIÓN
// transformada: baja clips SOLO de fuentes con licencia (Pexels/Pixabay por ahora),
// los une con transiciones + narración IA + música + subtítulos + número de ranking,
// y ESCRIBE compilation_manifest.json (fuente/licencia de cada clip) para que
// compliance_check.mjs valide ANTES de publicar. Modelado en recipe_assemble.mjs.
//
// Uso: node pipeline/build_compilation.mjs <niche> <voicemap.json> <timing.json> <voz.wav> <out.mp4> [format]
//   format: "16:9" (default) o "9:16". Env: PEXELS_API_KEY, PIXABAY_API_KEY. music.mp3 opcional.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ffmpeg, ffprobeTexto, hasAudio, armarEntradas } from "../shared/ffmpeg.mjs";
import { entradaMusica } from "./lib/musica.mjs";
import { banderas, hayGuion } from "./lib/transformacion.mjs";
import { hookCardText, hookCardOn, hookCardFilter, hookCardFilterLineas, hookCardHasNumber, hookCardLines, hookCardRepiteSubtitulo, hookCardSubtitleWait, hookCardManifestLine } from "./lib/hook_card.mjs";
import { claveClip, leerUsados, elegir, registrar } from "./lib/clips_usados.mjs";

const [niche, voicemapPath, timingPath, voicePath, outPath, format = "16:9"] = process.argv.slice(2);
const PEXELS = process.env.PEXELS_API_KEY || "";
const PIXABAY = process.env.PIXABAY_API_KEY || "";

const [W, H] = format === "9:16" ? [1080, 1920] : [1920, 1080];
const FPS = 30, TD = 0.4;
const FONT = ["/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find((f) => fs.existsSync(f)) || "";
const GRADE = "eq=brightness=0.02:saturation=1.12:contrast=1.05,unsharp=3:3:0.3";
const COVER = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
const TRANS = ["fade", "dissolve", "smoothup", "wiperight", "circleopen", "slideup", "fadeblack"];

function readJSON(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } }
const sources = readJSON("channel/auto2/sources.seed.json", {});
const nicheCfg = ((sources.niches || {})[niche]) || {};
const queryPool = nicheCfg.queries || ["nature", "city", "abstract"];

// PERFIL POR NICHO — cada categoria tiene sus caracteristicas. Lo importante en
// ASMR/satisfying es el SONIDO (audio original del clip mandando, musica casi nula);
// en narrativas/ciencia la NARRACION manda (voz alta, musica de apoyo). Esto define
// como se mezcla el audio y el ritmo. Se puede sobre-escribir por nicho en sources.seed.json ("profile").
const PROFILES = {
  //                 sonido-clip     ambVol  musicVol  voiceVol  grade                                                        clip-min
  satisfying:      { keepAudio: true,  amb: 1.0,  music: 0.05, voice: 0.55, grade: "eq=brightness=0.02:saturation=1.18:contrast=1.06,unsharp=3:3:0.35", minClip: 2.2 },
  naturaleza_relax:{ keepAudio: true,  amb: 0.85, music: 0.10, voice: 0.70, grade: "eq=brightness=0.01:saturation=1.10:contrast=1.03",                  minClip: 2.4 },
  narrativas:      { keepAudio: false, amb: 0.9,  music: 0.14, voice: 1.0,  grade: "eq=brightness=-0.02:saturation=0.92:contrast=1.10",                 minClip: 1.8 },
  ciencia_humor:   { keepAudio: false, amb: 0.9,  music: 0.12, voice: 1.0,  grade: GRADE,                                                              minClip: 1.6 },
};
const profile = { ...(PROFILES[niche] || { keepAudio: false, amb: 0, music: 0.12, voice: 1.0, grade: GRADE, minClip: 1.6 }), ...(nicheCfg.profile || {}) };
// ACABADO CINEMATOGRÁFICO (como un colorista de cine): viñeta suave + grano fílmico + micro-contraste,
// por nicho. Sutil en satisfying/naturaleza (limpio y nítido); fuerte y frío en narrativas (drama).
const CINE = {
  satisfying: "vignette=a=PI/7",
  naturaleza_relax: "vignette=a=PI/7",
  ciencia_humor: "vignette=a=PI/6,noise=alls=4:allf=t",
  narrativas: "vignette=a=PI/5,noise=alls=8:allf=t,curves=preset=medium_contrast",
};
const NGRADE = (profile.grade || GRADE) + "," + (CINE[niche] || "vignette=a=PI/7");
console.log(`Perfil de "${niche}": sonido-clip=${profile.keepAudio ? "SÍ (ASMR/relax)" : "no"} · voz=${profile.voice} · música=${profile.music}${profile.keepAudio ? " · ambiente=" + profile.amb : ""}`);
const vm = readJSON(voicemapPath, {});
const beats = vm.beats || [];
const timing = readJSON(timingPath, {});
const isShort = vm.kind === "short"; // Short 9:16: duración por categoría (ASMR más largo, ciencia corto)
const SHORT = nicheCfg.short || { clip_sec: 6 };
const SHORT_CAP = 178; // tope duro de YouTube Shorts (<3 min); no lo pasamos
// Duración de cada clip: la narración (timing) si existe; si no (ASMR puro), el clip_sec del nicho.
const durOf = (i) => { const b = (timing.beats || []).find((x) => x.index === i) || (timing.beats || [])[i]; const base = (b && b.dur ? +b.dur : (isShort ? (SHORT.clip_sec || 6) : 3.5)); return Math.max(profile.minClip, base); };

// ¿Hay voz? (ASMR PURO no lleva narración -> voice.wav no existe). Define si la pieza es
// narrada o de puro sonido.
const hasVoice = (() => { try { return !!voicePath && fs.existsSync(voicePath) && fs.statSync(voicePath).size > 2000 && profile.voice > 0; } catch { return false; } })();
const work = "comp"; fs.mkdirSync(work, { recursive: true });
// Las banderas de transformación NO se declaran aquí: se calculan al final con lo que de verdad
// se hizo (lib/transformacion.mjs) y el manifiesto se escribe recién entonces.
const manifest = { niche, format, clips: [], transform: null };
function durVoz() {
  if (!hasVoice) return 0;
  // Si ffprobe no responde, la duracion que dejo el TTS en el timing (suma de los beats).
  const delTiming = () => (timing.beats || []).reduce((a, b) => a + (Number(b && b.dur) || 0), 0);
  // Sin shell: la ruta va como argumento, nunca dentro de una línea de comandos.
  try { return parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", voicePath], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()) || delTiming(); }
  catch { return delTiming(); }
}

async function dl(url, dest) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: "follow" });
  if (!r.ok) throw new Error(`descarga HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 10000) throw new Error(`descarga ${buf.length}b (muy chica, no es video)`);
  fs.writeFileSync(dest, buf);
  // validar que sea un video real (evita correr ffmpeg sobre HTML/basura de una fuente rota)
  try { ffprobeTexto(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", dest], { stdio: ["ignore", "pipe", "ignore"] }); }
  catch { throw new Error("la fuente no devolvió un video válido"); }
}
// ffmpeg capturando el stderr real (para ver el MOTIVO si falla, no un genérico "Command failed").
function ff(args) {
  try { ffmpeg(args, { stdio: ["ignore", "ignore", "pipe"] }); }
  catch (e) { const err = (e.stderr ? e.stderr.toString() : "").trim().split("\n").filter(Boolean).slice(-3).join(" | "); throw new Error("ffmpeg: " + (err || (e.message || "").split("\n")[0])); }
}

// MEMORIA DE CLIPS USADOS (channel/auto2/clips_usados.json en R2, la baja el workflow). Sin ella
// varios Shorts repetían los mismos clips. Si falta o está rota, arranca vacía: nunca tumba la producción.
const USADOS_IN = process.env.CLIPS_USADOS || "clips_usados.json";
const usados = (() => { try { return leerUsados(fs.readFileSync(USADOS_IN, "utf8")); } catch { return {}; } })();
const enEsteVideo = new Set(); // clips que SÍ quedaron en el video (van a la memoria)
const intentados = new Set();  // todo lo elegido en esta corrida, aunque falle la descarga (no se repite)
const stats = { nuevos: 0, rechazados: 0, reusados: 0 };
console.log(`Memoria de clips: ${Object.keys(usados).length} ya usados (${USADOS_IN}).`);

// Fuentes LEGALES (licencia comercial). Cada una devuelve CANDIDATOS {id, text, url, source, license};
// getClip elige con la memoria + el filtro (lib/clips_usados.mjs).
async function pexelsPage(q, page) {
  if (!PEXELS) return [];
  const orient = W >= H ? "landscape" : "portrait";
  // size=large -> Full HD/4K (antes "medium" traia clips chicos que se agrandaban = borroso).
  const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&orientation=${orient}&size=large&per_page=15${page > 1 ? `&page=${page}` : ""}`, { headers: { Authorization: PEXELS } });
  if (!r.ok) return [];
  const j = await r.json();
  const out = [];
  for (const v of (j.videos || [])) {
    const files = (v.video_files || []).filter((f) => f.file_type === "video/mp4" && f.width && f.height);
    if (!files.length || v.id == null) continue;
    // Elige el clip que CUBRE el frame (w>=W && h>=H) SIN upscale; el mas chico que cubra (menos downscale).
    // Si ninguno cubre, el mas grande disponible (el menor upscale posible).
    const cover = files.filter((f) => f.width >= W && f.height >= H).sort((a, b) => a.width * a.height - b.width * b.height);
    const f = cover[0] || files.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    // text = slug de la página (p. ej. ".../video/hands-cutting-soap-123/"): es lo que describe el clip.
    if (f && f.link) out.push({ id: v.id, text: v.url || "", url: f.link, source: "pexels", license: "pexels" });
  }
  return out;
}
async function pixabayCands(q) {
  if (!PIXABAY) return [];
  // La URL lleva la llave (key=): nunca se imprime ni se guarda; a la memoria solo va fuente:id.
  const r = await fetch(`https://pixabay.com/api/videos/?key=${PIXABAY}&q=${encodeURIComponent(q)}&per_page=15`);
  if (!r.ok) return [];
  const j = await r.json();
  const cands = [];
  for (const h of (j.hits || [])) {
    const vs = ["large", "medium", "small"].map((k) => (h.videos || {})[k]).filter((v) => v && v.url && v.width && v.height);
    if (!vs.length || h.id == null) continue;
    const cover = vs.filter((v) => v.width >= W && v.height >= H).sort((a, b) => a.width * a.height - b.width * b.height);
    const f = cover[0] || vs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (f && f.url) cands.push({ id: h.id, text: h.tags || "", url: f.url, source: "pixabay", license: "pixabay" });
  }
  return cands;
}
const seguro = (p) => p.catch(() => []); // una fuente caída no tumba el clip

// Orden: clip NUEVO de Pexels (pág. 1, y una vez la pág. 2) -> clip NUEVO de Pixabay -> recién ahí
// se reusa el que lleva más tiempo sin salir. Así la memoria nunca deja un beat sin clip.
async function getClip(q) {
  let rechazados = 0;
  const probar = (cands, permitirReuso, minAfinidad = 0) => {
    const r = elegir(cands, usados, intentados, q, { permitirReuso, minAfinidad });
    rechazados = r.rechazados; // del último intento (que incluye a los anteriores al reusar)
    return r.elegido;
  };
  // 1) nuevo Y del tema (con palabras de la consulta): pág. 1 -> pág. 2 -> Pixabay.
  const p1 = await seguro(pexelsPage(q, 1));
  let got = probar(p1, false, 1);
  const p2 = !got && p1.length ? await seguro(pexelsPage(q, 2)) : [];
  if (!got && p2.length) got = probar([...p1, ...p2], false, 1);
  const px = !got ? await seguro(pixabayCands(q)) : [];
  if (!got && px.length) got = probar([...p1, ...p2, ...px], false, 1);
  // 2) respaldo: nuevo aunque no traiga palabras de la consulta; 3) último recurso: reusar el más viejo.
  const todos = [...p1, ...p2, ...px];
  if (!got) got = probar(todos, false, 0);
  if (!got) got = probar(todos, true, 0);
  stats.rechazados += rechazados;
  if (got) intentados.add(claveClip(got.source, got.id));
  return got;
}

// --- EFECTOS ASMR curados (Freesound, solo CC0 = uso comercial libre, sin atribución) ---
// Garantiza los "sonidos de ASMR que se ven en redes" sin depender de que el clip de stock
// traiga audio. Mapea el término del clip al sonido correcto. Inactivo si no hay FREESOUND_API_KEY.
const FREESOUND = process.env.FREESOUND_API_KEY || "";
// Mapa trigger->sonido: el del nicho (sources.seed.json) manda; estos son respaldo general.
const SFX_MAP = {
  "forest waterfall": "waterfall", "ocean waves sunset": "ocean waves", "mountain aerial": "wind mountain",
  "rain forest": "rain", "river flowing": "river stream", "snowfall calm": "soft wind", "clouds timelapse": "soft wind",
  ...(nicheCfg.sfx_map || {}),
};
async function fetchSfx(q, dest) {
  if (!FREESOUND) return null;
  try {
    const term = SFX_MAP[q] || (q + " asmr");
    // CC0 (sin atribución) + duración usable + ordenado por MÁS DESCARGADOS (calidad validada
    // por la comunidad) para traer los mejores sonidos, no cualquiera.
    const params = new URLSearchParams({ query: term, filter: 'license:"Creative Commons 0" duration:[2 TO 60]', sort: "downloads_desc", fields: "id,name,previews,username,avg_rating,num_downloads", page_size: "15", token: FREESOUND });
    const r = await fetch(`https://freesound.org/apiv2/search/text/?${params}`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    const j = await r.json();
    // Preferimos bien valorados; si no hay rating, el más descargado igual sirve.
    const cands = (j.results || []).filter((x) => x.previews && x.previews["preview-hq-mp3"]);
    const hit = cands.find((x) => (x.avg_rating || 0) >= 3.5) || cands[0];
    if (!hit) return null;
    const pr = await fetch(hit.previews["preview-hq-mp3"], { signal: AbortSignal.timeout(20000) });
    if (!pr.ok) return null;
    fs.writeFileSync(dest, Buffer.from(await pr.arrayBuffer()));
    return { id: hit.id, name: hit.name, user: hit.username };
  } catch { return null; }
}

// 🎧 MEZCLA ASMR PROFESIONAL — NO reusa clips ajenos ni amontona sonidos. Elige UNA PALETA
// curada (sonidos que combinan para relajar) y la mezcla como un profesional: una CAMA de
// fondo continua y dominante + 1-2 ACENTOS suaves encima, con niveles controlados. Todo
// Freesound CC0. Devuelve la pista o null (para caer al audio del clip).
async function buildAsmrRelaxMix(totalDur) {
  const palettes = nicheCfg.palettes || [];
  if (!palettes.length) return null;
  // 1) BIBLIOTECA CURADA (asmr_lib/, bajada de R2). Preferimos la paleta MÁS RICA (cama + más
  // acentos) para que el ASMR suene lleno, no una paleta pobre (1 solo sonido).
  const lib = readJSON("asmr_lib/manifest.json", null);
  const libN = lib && lib[niche];
  let pal, libEntry;
  if (libN) {
    const ranked = palettes
      .map((p) => ({ p, e: libN[p.name] }))
      .filter((x) => x.e && x.e.bed && fs.existsSync(x.e.bed) && (x.e.accents || []).some((f) => fs.existsSync(f)))
      .sort((a, b) => ((b.e.accents || []).length) - ((a.e.accents || []).length));
    if (ranked.length) { const top = ranked.slice(0, 3); const pick = top[Math.floor(Math.random() * top.length)]; pal = pick.p; libEntry = pick.e; }
  }
  if (!pal) pal = palettes[Math.floor(Math.random() * palettes.length)];
  let bedFile = null; const accents = [];
  if (libEntry && libEntry.bed && fs.existsSync(libEntry.bed)) {
    bedFile = libEntry.bed;
    for (const f of (libEntry.accents || [])) if (fs.existsSync(f)) accents.push(f);
    (libEntry.credits || []).forEach((c) => manifest.clips.push({ clip_id: `lib_${c.id}`, source: "freesound", license: "cc0", url: c.url, query: pal.name }));
    console.log(`  🎧 Biblioteca curada -> paleta "${pal.name}".`);
  } else if (FREESOUND) {
    // 2) En vivo desde Freesound (si no hay biblioteca).
    const bf = `${work}/pal_bed.mp3`; const bedMeta = await fetchSfx(pal.bed, bf);
    if (!bedMeta) return null;
    bedFile = bf; manifest.clips.push({ clip_id: "sfx_bed", source: "freesound", license: "cc0", url: `https://freesound.org/s/${bedMeta.id}/`, query: pal.bed });
    for (const a of (pal.accents || []).slice(0, 3)) {
      const af = `${work}/pal_acc${accents.length}.mp3`;
      const m = await fetchSfx(a, af);
      if (m) { accents.push(af); manifest.clips.push({ clip_id: `sfx_acc${accents.length}`, source: "freesound", license: "cc0", url: `https://freesound.org/s/${m.id}/`, query: a }); }
    }
  } else return null;
  if (!bedFile) return null;
  const out = `${work}/relax_mix.m4a`;
  // En ASMR los TRIGGERS mandan: acentos (corte/tap/agua) PROTAGONISTAS y nítidos; la cama solo
  // pega de fondo, suave. Hasta 3 acentos. dynaudnorm realza; el loudnorm final sube todo al nivel.
  const accVol = [0.9, 0.65, 0.5];
  const useAcc = accents.slice(0, 3);
  const ins = ["-stream_loop", "-1", "-i", bedFile];
  let fc = `[0:a]dynaudnorm=f=250:g=5,volume=0.3[bed];`; const mix = ["[bed]"]; let idx = 1;
  for (const af of useAcc) { ins.push("-stream_loop", "-1", "-i", af); fc += `[${idx}:a]dynaudnorm=f=200:g=7,volume=${accVol[idx - 1] || 0.45}[a${idx}];`; mix.push(`[a${idx}]`); idx++; }
  fc += `${mix.join("")}amix=inputs=${mix.length}:duration=first:dropout_transition=0:normalize=0,dynaudnorm=f=200:g=6[mx]`;
  ffmpeg([...ins, "-filter_complex", fc, "-map", "[mx]", "-t", String(totalDur), "-c:a", "aac", "-b:a", "160k", out], { stdio: "ignore" });
  console.log(`  🎧 Mezcla ASMR pro "${pal.name}": cama=${pal.bed} + ${accents.length} acento(s), ${Math.round(totalDur)}s.`);
  return out;
}

// 🎬 SONIDO DE NICHOS NARRADOS (narrativas/ciencia) — identidad propia igual que el ASMR:
// una CAMA atmosférica MUY baja bajo la narración (tensión/ambiente) + STINGERS de énfasis
// (impacto/whoosh/ding) en algunos beats. Todo CC0 desde la biblioteca. Devuelve pista o null.
async function buildNarrationSound(totalDur, durs) {
  const lib = readJSON("asmr_lib/manifest.json", null);
  const snd = lib && lib[niche] && lib[niche]._sound;
  if (!snd) return null;
  const bed = snd.bed && fs.existsSync(snd.bed) ? snd.bed : null;
  const stg = (snd.stingers || []).filter((f) => fs.existsSync(f));
  if (!bed && !stg.length) return null;
  const out = `${work}/narr_sound.m4a`;
  // Base silenciosa del largo del video (para que amix dure todo el video).
  const ins = ["-f", "lavfi", "-t", String(totalDur), "-i", "anullsrc=r=44100:cl=stereo"];
  let fc = ""; const mix = ["[0:a]"]; let idx = 1;
  if (bed) { ins.push("-stream_loop", "-1", "-i", bed); fc += `[${idx}:a]dynaudnorm=f=250:g=4,volume=0.16[bed];`; mix.push("[bed]"); idx++; }
  // Stingers en el primer beat y ~cada 3 beats (reveal), hasta 16.
  if (stg.length && durs.length) {
    let acc = 0; const times = [];
    for (let i = 0; i < durs.length; i++) { if (i === 0 || i % 3 === 0) times.push(acc); acc += durs[i] - TD; }
    times.slice(0, 16).forEach((t, k) => { ins.push("-i", stg[k % stg.length]); const ms = Math.max(0, Math.round(t * 1000)); fc += `[${idx}:a]adelay=${ms}|${ms},volume=0.33[st${idx}];`; mix.push(`[st${idx}]`); idx++; });
  }
  if (mix.length <= 1 && !bed) return null;
  fc += `${mix.join("")}amix=inputs=${mix.length}:duration=first:dropout_transition=0:normalize=0[mx]`;
  ffmpeg([...ins, "-filter_complex", fc, "-map", "[mx]", "-t", String(totalDur), "-c:a", "aac", "-b:a", "160k", out], { stdio: "ignore" });
  console.log(`  🎬 Sonido de "${niche}": cama ${bed ? "sí" : "no"} + ${stg.length} stinger(s) en beats.`);
  return out;
}

// Subtitulo quemado (caja legible abajo).
// Parte el texto en lineas de `per` caracteres, hasta `maxLineas` (3). Con 2 se cortaban
// frases a media palabra en TODOS los verticales: 22 caracteres x 2 lineas = 44, y los
// hechos pasan de ahi. Visto en el canal el 2026-10-03: "Puppies have soft paws that
// secrete sweat to" (44 exactos) y "The crisp sound of cured soap bars being" (40), las
// dos cortadas. Si aun asi no cabe se avisa por consola, en vez de tirar el final en silencio.
function wrap(t, per, maxLineas = 3) {
  const w = (t || "").split(/\s+/).filter(Boolean);
  const L = [];
  let c = "";
  for (const x of w) {
    if ((c + " " + x).trim().length > per && c) { L.push(c); c = x; }
    else c = (c + " " + x).trim();
  }
  if (c) L.push(c);
  if (L.length > maxLineas) {
    console.warn(`[subtitulo] no cabe en ${maxLineas} lineas de ${per}: se recorta "${(t || "").slice(0, 60)}"`);
  }
  return L.slice(0, maxLineas).join("\n");
}
// TARJETA DE GANCHO (0-2,5 s): texto grande que se lee sin sonido. Se decide antes de armar los
// clips porque, mientras está en pantalla, los subtítulos esperan (en 9:16 todos; en 16:9 solo el
// que la repite). Se apaga en el brazo "sensory" del experimento dato-vs-sensorial, que abre sin
// texto. El texto va a ffmpeg solo por textfile + expansion=none.
const hookArm = vm.hook_arm || null;
const hookText = hookCardText(vm);
let hookCard = !!(FONT && hookText && hookCardOn(hookArm));
let hookVf = "";
if (hookCard) {
  // Una línea por archivo y un drawtext por línea: un salto de línea dentro del textfile sale como cuadrito.
  const tfs = hookCardLines(hookText).map((linea, k) => {
    const tf = path.resolve(`${work}/hookcard${k}.txt`).replace(/\\/g, "/");
    fs.writeFileSync(tf, linea);
    return tf;
  });
  hookVf = hookCardFilterLineas({ textfiles: tfs, font: FONT, W, text: hookText });
  // Se prueba el filtro en un cuadro negro ANTES de retrasar subtítulos: si falla, no hay tarjeta
  // y los subtítulos salen desde el segundo 0.
  try { ff(["-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:d=0.1`, "-vf", hookVf, "-frames:v", "1", "-f", "null", "-"]); }
  catch (e) { console.warn(`[tarjeta de gancho] el drawtext no corre (${e.message}); sigo sin tarjeta.`); hookCard = false; }
}
const delayedSubs = []; // qué subtítulos esperaron a la tarjeta (queda en el manifiesto)

function subFilter(i, text, wait = 0) {
  if (!FONT || !text) return "";
  const tf = path.resolve(`${work}/sub${i}.txt`).replace(/\\/g, "/");
  fs.writeFileSync(tf, wrap(text, W >= H ? 40 : 22));
  const fs2 = W >= H ? 40 : 52, y = W >= H ? "h-180" : "h-460";
  const espera = wait > 0 ? `:enable='gte(t\\,${wait})'` : "";
  return `,drawtext=fontfile='${FONT}':textfile='${tf}':fontcolor=white:fontsize=${fs2}:line_spacing=8:box=1:boxcolor=black@0.55:boxborderw=22:x=(w-text_w)/2:y=${y}${espera}`;
}
async function makeClip(i) {
  const dur = +(durOf(i) + TD).toFixed(2);
  const out = `${work}/clip${String(i).padStart(3, "0")}.mp4`;
  const q = (beats[i].query || queryPool[i % queryPool.length]);
  const got = await getClip(q);
  if (!got) return null;
  const raw = `${work}/raw${i}.mp4`;
  await dl(got.url, raw);
  const text = beats[i].text || beats[i].subtitle;
  // Dónde arranca este clip en el video final (cada xfade lo adelanta TD).
  const inicio = durs.reduce((a, b) => a + b, 0) - durs.length * TD;
  const wait = hookCard && FONT && text
    ? hookCardSubtitleWait({ inicio, vertical: H > W, repite: !durs.length && hookCardRepiteSubtitulo(hookText, text) })
    : 0;
  const vf = `${COVER},${NGRADE}${subFilter(i, text, wait)}`;
  if (profile.keepAudio) {
    // Nichos de SONIDO (ASMR/relax): conservamos el audio original del clip. Si el clip no
    // trae audio, le ponemos silencio para que todos los clips tengan pista (join uniforme).
    if (hasAudio(raw)) {
      ff(["-stream_loop", "-1", "-i", raw, "-t", String(dur), "-vf", vf, "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-ac", "2", out]);
    } else {
      ff(["-stream_loop", "-1", "-i", raw, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", String(dur), "-vf", vf, "-map", "0:v", "-map", "1:a", "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", out]);
    }
  } else {
    ff(["-stream_loop", "-1", "-i", raw, "-t", String(dur), "-vf", vf, "-an", "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", out]);
  }
  fs.rmSync(raw, { force: true });
  if (wait > 0) delayedSubs.push({ clip: i, wait, hidden: wait >= dur }); // hidden: el clip acaba antes
  // El clip ya quedó en el video: cuenta para la memoria (y para no repetirlo en ESTE video).
  const clip_key = claveClip(got.source, got.id);
  enEsteVideo.add(clip_key);
  if (got.reusado) stats.reusados++; else stats.nuevos++;
  manifest.clips.push({ clip_id: `clip${i}`, source: got.source, license: got.license, url: got.url, query: q, clip_key, ...(got.reusado ? { reusado: true } : {}) });
  return { out, dur };
}

const parts = [], durs = [], ids = [];
for (let i = 0; i < beats.length; i++) {
  if (isShort && durs.reduce((a, b) => a + b, 0) > SHORT_CAP) { console.log(`  (short) tope de ${SHORT_CAP}s alcanzado, corto en ${durs.length} clips`); break; }
  try { const r = await makeClip(i); if (r) { parts.push(path.resolve(r.out).replace(/\\/g, "/")); durs.push(r.dur); ids.push(`clip${i}`); console.log(`  clip ${i} ${r.dur}s`); } }
  catch (e) { console.log(`  error clip ${i}: ${e.message}`); }
}
// Tiempo de cada clip en el video final (start y dur, en s), para que la revisión visual mire el centro real
// de cada clip aunque duren distinto. Cada clip se traslapa TD con el siguiente (xfade).
{
  let acc = 0;
  ids.forEach((id, k) => {
    const c = manifest.clips.find((x) => x.clip_id === id);
    if (c) { c.start = +acc.toFixed(2); c.dur = +(durs[k] - (k < durs.length - 1 ? TD : 0)).toFixed(2); }
    acc += durs[k] - TD;
  });
}
// La musica de fondo entra al manifiesto como un material mas (lib/musica.mjs): la puerta de
// compliance revisa su licencia. Sin music.json queda "unknown" y la puerta bloquea.
const usaMusica = profile.music > 0 && fs.existsSync("music.mp3");
if (usaMusica) { const mu = entradaMusica("."); if (mu) manifest.clips.push(mu); }
// Memoria actualizada (local). El workflow la mezcla con la de R2 (unir) y la sube a channel/auto2/.
try { fs.writeFileSync("clips_usados_new.json", JSON.stringify(registrar(usados, [...enEsteVideo]))); }
catch (e) { console.log("  (aviso) no pude escribir clips_usados_new.json: " + e.message); }
console.log(`Clips: ${stats.nuevos} nuevos, ${stats.rechazados} rechazados por filtro, ${stats.reusados} reusados.`);
if (stats.reusados) console.log(`::warning title=Oddly reusó clips::${stats.reusados} clip(s) reusado(s): no quedaban clips nuevos para alguna consulta.`);
if (!parts.length) {
  // Se deja el manifiesto (sin transformación) para poder ver qué se intentó; la corrida para aquí.
  manifest.transform = banderas({ voz: 0, clips: 0, guion: false, camaSonido: false });
  fs.writeFileSync("compilation_manifest.json", JSON.stringify(manifest, null, 2));
  console.error("Sin clips (¿faltan API keys de stock?) -> no armo la compilación."); process.exit(1);
}

// La tarjeta se quema sobre el video ya unido (no por clip).
// Unir con transiciones (xfade) y, si toca, quemar la tarjeta encima.
const silent = `${work}/silent.mp4`;
function unir(conTarjeta) {
  if (parts.length === 1) {
    ffmpeg(["-i", parts[0], ...(conTarjeta ? ["-vf", hookVf] : []), "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", silent], { stdio: "inherit" });
    return;
  }
  const inputs = armarEntradas(parts);
  let filter = "", acc = "[0:v]", accLen = durs[0];
  for (let i = 1; i < parts.length; i++) {
    const offset = +(accLen - TD).toFixed(3), tr = TRANS[(i - 1) % TRANS.length];
    filter += `${acc}[${i}:v]xfade=transition=${tr}:duration=${TD}:offset=${offset}[v${i}];`;
    acc = `[v${i}]`; accLen = +(accLen + durs[i] - TD).toFixed(3);
  }
  if (conTarjeta) { filter += `${acc}${hookVf}[vh];`; acc = "[vh]"; }
  filter = filter.replace(/;$/, "");
  ffmpeg([...inputs, "-filter_complex", filter, "-map", acc, "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", silent], { stdio: "inherit" });
}
try { unir(hookCard); }
catch (e) {
  if (!hookCard) throw e;
  // La tarjeta nunca tumba el video: se rehace la unión sin ella y se sigue.
  console.warn(`[tarjeta de gancho] el drawtext falló (${(e.message || "").split("\n")[0]}); rehago la unión sin tarjeta.`);
  hookCard = false;
  unir(false);
}
// El aviso va DESPUÉS de unir: antes podía anunciar una tarjeta que el respaldo quitaba.
console.log(hookCard
  ? `  Tarjeta de gancho: "${hookText}"${hookArm ? ` (brazo ${hookArm})` : ""}`
  : `  Sin tarjeta de gancho (${!hookCardOn(hookArm) ? "brazo sensorial del experimento" : !FONT ? "sin fuente" : !hookText ? "sin texto" : "el drawtext falló"})`);
manifest.transform = { ...(manifest.transform || {}), hook_card: hookCard };
manifest.hook_arm = hookArm;
manifest.hook_card_delayed_subtitles = delayedSubs;
if (hookCard) manifest.hook_card_text = hookText;
if (hookCard && hookArm === "data" && !hookCardHasNumber(hookText)) {
  console.warn(`[tarjeta de gancho] brazo "data" pero el texto no trae número: "${hookText}"`);
  manifest.hook_card_has_number = false;
}
fs.writeFileSync("compilation_manifest.json", JSON.stringify(manifest, null, 2));
console.log(hookCardManifestLine(manifest));

// Ambiente = audio ORIGINAL de los clips (solo nichos de sonido: ASMR/relax). Lo unimos
// con acrossfade (misma duración TD que el xfade de video) para que quede en sync.
// Best-effort: si algo falla, seguimos con narración+música y no rompemos la producción.
let ambient = null;
// camaReal = se mezcló una cama/acentos de diseño de sonido (Freesound o biblioteca). El respaldo
// con el audio original de los clips NO cuenta como diseño de sonido propio.
let camaReal = false;
if (profile.keepAudio) {
  const totalDur = Math.max(4, durs.reduce((a, b) => a + b, 0) - Math.max(0, durs.length - 1) * TD);
  // 1) LO PRINCIPAL: mezcla ASMR profesional por paleta (biblioteca curada o Freesound en vivo).
  try { ambient = await buildAsmrRelaxMix(totalDur); camaReal = !!ambient; }
  catch (e) { console.log("  (aviso) mezcla ASMR falló: " + e.message); ambient = null; }
  // 2) Respaldo (sin key o si falla): el audio ORIGINAL de los clips, nivelado.
  if (!ambient) {
    try {
      ambient = `${work}/amb.m4a`;
      const NORM = "dynaudnorm=f=200:g=6:p=0.9";
      const segs = [];
      for (let i = 0; i < parts.length; i++) {
        const seg = `${work}/seg${i}.m4a`;
        ffmpeg(["-i", parts[i], "-t", String(durs[i]), "-vn", "-af", NORM, "-ac", "2", "-ar", "44100", "-c:a", "aac", "-b:a", "160k", seg], { stdio: "ignore" });
        segs.push(seg);
      }
      if (segs.length === 1) { fs.copyFileSync(segs[0], ambient); }
      else {
        const inputs = armarEntradas(segs);
        let f = "", acc = "[0:a]";
        for (let i = 1; i < segs.length; i++) { f += `${acc}[${i}:a]acrossfade=d=${TD}[a${i}];`; acc = `[a${i}]`; }
        f = f.replace(/;$/, "");
        ffmpeg([...inputs, "-filter_complex", f, "-map", acc, "-c:a", "aac", "-b:a", "160k", ambient], { stdio: "ignore" });
      }
      console.log("  (sin key Freesound) uso el audio original de los clips, realzado.");
    } catch (e) { console.log("  (aviso) ambiente falló: " + e.message); ambient = null; }
  }
} else {
  // Nichos NARRADOS (narrativas/ciencia): su propia identidad de sonido (cama + stingers).
  const totalDur = Math.max(4, durs.reduce((a, b) => a + b, 0) - Math.max(0, durs.length - 1) * TD);
  try { ambient = await buildNarrationSound(totalDur, durs); camaReal = !!ambient; }
  catch (e) { console.log("  (aviso) sonido de narrativa falló: " + e.message); ambient = null; }
}

// Mezcla: voz (si hay) + música (si hay) + ambiente (si el nicho lo pide). normalize=0
// respeta los volúmenes por nicho (en ASMR el ambiente/sonido manda; en ASMR PURO no hay voz).
const ins = ["-i", silent]; const mix = []; let fc = ""; let idx = 1;
if (hasVoice) { ins.push("-i", voicePath); fc += `[${idx}:a]volume=${profile.voice}[vo];`; mix.push("[vo]"); idx++; }
if (usaMusica) { ins.push("-stream_loop", "-1", "-i", "music.mp3"); fc += `[${idx}:a]volume=${profile.music}[mu];`; mix.push("[mu]"); idx++; }
if (ambient) { ins.push("-i", ambient); fc += `[${idx}:a]volume=${profile.amb}[am];`; mix.push("[am]"); idx++; }
const LN = "loudnorm=I=-14:TP=-1.5:LRA=11"; // loudness estándar de YouTube: ni bajo ni saturado
if (!mix.length) {
  ffmpeg([...ins, "-map", "0:v", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", outPath], { stdio: "inherit" });
} else if (mix.length === 1) {
  const single = fc + `${mix[0]}${LN}[aout]`;
  ffmpeg([...ins, "-filter_complex", single, "-map", "0:v", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", outPath], { stdio: "inherit" });
} else {
  fc += `${mix.join("")}amix=inputs=${mix.length}:duration=first:dropout_transition=0:normalize=0,${LN}[aout]`;
  ffmpeg([...ins, "-filter_complex", fc, "-map", "0:v", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", outPath], { stdio: "inherit" });
}
// Manifiesto AL FINAL: ya están todos los créditos (clips, música, Freesound/biblioteca) y las
// banderas de transformación salen de lo que se hizo, no de lo que se pensaba hacer.
const vozSeg = durVoz();
manifest.transform = banderas({ voz: vozSeg, clips: parts.length, guion: hayGuion(beats), camaSonido: camaReal && !!ambient && profile.amb > 0 });
manifest.transform.hook_card = hookCard; // la tarjeta no es una bandera de transformación: se conserva tras recalcularlas
fs.writeFileSync("compilation_manifest.json", JSON.stringify(manifest, null, 2));
console.log(`Transformación calculada: ${JSON.stringify(manifest.transform)} (voz ${vozSeg.toFixed(1)}s, ${parts.length} clips)`);
console.log(`Compilación lista -> ${outPath} (${parts.length} clips ${format}, nicho ${niche}, ${hasVoice ? "narrado" : "SIN voz / ASMR puro"}). Manifiesto: compilation_manifest.json`);
