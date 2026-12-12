// ambient_bed.mjs — CAMA DE FONDO de Oddly Loop generada por el propio pipeline (ffmpeg lavfi).
// Reemplaza la pista CC-BY de Kevin MacLeod (music/cinematic.mp3), que exige atribucion y nadie
// se la daba. Esta cama es original: tonos suaves (La menor) + ruido rosa filtrado + eco, la
// misma receta del lecho de space_sleep_video/space_short pero mas baja y sin tremolo marcado.
// No hay derechos de terceros, y la puerta de compliance la ve en el manifiesto (lib/musica.mjs).
//
// Uso: node pipeline/ambient_bed.mjs <out.mp3> [segundos=180]
//   Escribe <out.mp3> y, al lado, music.json = {source:"generated", license:"original", recipe}.
//   Fundido de ENTRADA corto y SIN fundido de salida: los mezcladores la repiten con
//   -stream_loop -1 y un fundido de salida dejaria un hueco en cada vuelta.
//   Si ffmpeg falla sale 1 y NO deja <out.mp3> (la pieza queda sin musica, como antes).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const RECETA = "ffmpeg lavfi: sine 110/130.81/164.81 Hz + anoisesrc rosa + lowpass + aecho + loudnorm";

export function argsCama(out, seg) {
  const d = seg.toFixed(2);
  const fc =
    "[0:a]volume=0.50,tremolo=f=0.10:d=0.20[d0];" +
    "[1:a]volume=0.24,tremolo=f=0.11:d=0.25[d1];" +
    "[2:a]volume=0.20,tremolo=f=0.13:d=0.25[d2];" +
    "[3:a]lowpass=f=550,volume=0.45[nz];" +
    "[d0][d1][d2][nz]amix=inputs=4:normalize=0[mx];" +
    // loudnorm a -24 LUFS: queda por debajo de una pista masterizada; el volumen por nicho de
    // build_compilation/clip_frame la baja todavia mas. Fundido de entrada de 2 s, sin salida.
    "[mx]lowpass=f=1400,aecho=0.8:0.8:900|1700:0.30|0.20,loudnorm=I=-24:TP=-3:LRA=7," +
    "aformat=sample_rates=44100:channel_layouts=stereo,afade=t=in:st=0:d=2[a]";
  return [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `sine=frequency=110:duration=${d}`,
    "-f", "lavfi", "-i", `sine=frequency=130.81:duration=${d}`,
    "-f", "lavfi", "-i", `sine=frequency=164.81:duration=${d}`,
    "-f", "lavfi", "-i", `anoisesrc=duration=${d}:color=pink:amplitude=0.05`,
    "-filter_complex", fc, "-map", "[a]", "-t", d,
    "-c:a", "libmp3lame", "-b:a", "128k", out,
  ];
}

export function crearCama(out, seg = 180) {
  const s = Number(seg);
  const segundos = Number.isFinite(s) && s >= 5 ? Math.min(s, 1800) : 180;
  const json = path.join(path.dirname(path.resolve(out)), "music.json");
  try {
    execFileSync("ffmpeg", argsCama(out, segundos), { stdio: ["ignore", "ignore", "pipe"] });
    if (!fs.existsSync(out) || fs.statSync(out).size < 1000) throw new Error("ffmpeg no dejo audio");
  } catch (e) {
    fs.rmSync(out, { force: true });
    fs.rmSync(json, { force: true });
    const err = (e.stderr ? e.stderr.toString() : e.message || String(e)).trim().split("\n").slice(-2).join(" | ");
    throw new Error(`cama de fondo no salio: ${err}`);
  }
  fs.writeFileSync(json, JSON.stringify({ source: "generated", license: "original", recipe: RECETA, seconds: segundos }, null, 2));
  return { out, json, segundos };
}

const esMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esMain) {
  const [out = "music.mp3", seg = "180"] = process.argv.slice(2);
  try {
    const r = crearCama(out, seg);
    console.log(`cama de fondo generada -> ${r.out} (${r.segundos}s) + ${path.basename(r.json)} (licencia original)`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
