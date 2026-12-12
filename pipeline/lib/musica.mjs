// musica.mjs — la musica de fondo entra al manifiesto como un material mas, para que la puerta
// de compliance (compliance_check.mjs) la revise igual que un clip. Antes music.mp3 se mezclaba
// sin dejar rastro: asi se colo la pista CC-BY de Kevin MacLeod sin crédito en Oddly Loop.
//
// entradaMusica(dir="."):
//   - sin music.mp3                  -> null (la pieza va sin musica; nada que declarar)
//   - music.mp3 + music.json         -> {clip_id:"music", source, license, url, ...} del json
//   - music.mp3 SIN music.json       -> license "unknown": la puerta la BLOQUEA. Asi ninguna
//                                       pista ajena vuelve a entrar sin que alguien declare su licencia.
import fs from "node:fs";
import path from "node:path";

export function entradaMusica(dir = ".") {
  const mp3 = path.join(dir, "music.mp3");
  if (!fs.existsSync(mp3)) return null;
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, "music.json"), "utf8")); } catch { meta = null; }
  if (!meta || typeof meta !== "object") {
    return { clip_id: "music", source: "unknown", license: "unknown", url: "music.mp3 (sin music.json)" };
  }
  const source = String(meta.source || "unknown");
  const e = {
    clip_id: "music",
    source,
    license: String(meta.license || "unknown"),
    url: meta.url ? String(meta.url) : (source === "generated" ? "generated:ffmpeg" : "music.mp3"),
  };
  if (meta.attribution) e.attribution = String(meta.attribution);
  return e;
}
