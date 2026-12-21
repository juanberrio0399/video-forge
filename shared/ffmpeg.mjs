// ffmpeg.mjs — ayudante común para llamar a ffmpeg/ffprobe SIN shell.
// Cada argumento va como un elemento del arreglo: una ruta con espacios, comillas, & o $ llega
// intacta al programa y nunca se interpreta como parte de otra orden (execFileSync, sin usar la shell).
//
// Las comillas simples dentro de un filtro (zoompan=z='min(zoom+0.001,1.3)') van tal cual en el
// argumento: son sintaxis de ffmpeg, no de la shell.
import { execFileSync } from "node:child_process";

// Opciones comunes. windowsHide evita ventanas de consola; maxBuffer alto para que la salida
// capturada de ffmpeg/ffprobe no corte la corrida (el tope por defecto es 1 MB).
const BASE = { windowsHide: true, maxBuffer: 256 * 1024 * 1024 };

// Ejecuta ffmpeg con "-y" delante (igual que las líneas de comando de antes). `args` es un arreglo
// de textos. `opts` se pasa a execFileSync (stdio, timeout, cwd...). Devuelve lo que devuelve
// execFileSync (Buffer, o null si stdio no captura la salida).
export function ffmpeg(args, opts = {}) {
  return execFileSync("ffmpeg", ["-y", ...args.map(String)], { ...BASE, ...opts });
}

// Ejecuta ffprobe y devuelve su salida como texto (sin recortar). Lanza si ffprobe falla.
export function ffprobeTexto(args, opts = {}) {
  return execFileSync("ffprobe", args.map(String), { ...BASE, ...opts }).toString();
}

// ¿El archivo tiene pista de audio? false si ffprobe falla o no existe.
export function hasAudio(ruta) {
  try {
    return ffprobeTexto(["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", ruta]).trim().length > 0;
  } catch { return false; }
}

// Lista de rutas -> ["-i", ruta1, "-i", ruta2, ...].
export function armarEntradas(lista) {
  return lista.flatMap((p) => ["-i", String(p)]);
}
