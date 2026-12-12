import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { entradaMusica } from "../pipeline/lib/musica.mjs";
import { argsCama, crearCama } from "../pipeline/ambient_bed.mjs";

// Por que existe: Oddly Loop mezclaba music/cinematic.mp3 (Kevin MacLeod, CC-BY) sin dar el
// credito, y la puerta de compliance nunca la vio porque la musica no entraba al manifiesto.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUERTA = path.join(RAIZ, "pipeline", "compliance_check.mjs");
const FUENTES = path.join(RAIZ, "channel", "auto2", "sources.seed.json");

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "vf-musica-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const mp3 = () => fs.writeFileSync(path.join(dir, "music.mp3"), Buffer.alloc(2000));
const json = (o) => fs.writeFileSync(path.join(dir, "music.json"), JSON.stringify(o));

/** Corre la puerta real sobre un manifiesto; devuelve el codigo de salida. */
function puerta(manifiesto) {
  const p = path.join(dir, "manifest.json");
  fs.writeFileSync(p, JSON.stringify(manifiesto));
  try { execFileSync(process.execPath, [PUERTA, p, FUENTES], { cwd: dir, stdio: "pipe" }); return 0; }
  catch (e) { return e.status; }
}
const NARRADO = { narration: true, editing: true, original_script: true, sound_design: false };
const CLIP = { clip_id: "clip0", source: "pexels", license: "pexels", url: "https://www.pexels.com/video/1/" };

describe("entradaMusica", () => {
  it("sin music.mp3 no declara nada", () => {
    expect(entradaMusica(dir)).toBeNull();
  });

  it("con music.json (cama generada) declara fuente y licencia original", () => {
    mp3(); json({ source: "generated", license: "original", recipe: "ffmpeg lavfi" });
    expect(entradaMusica(dir)).toEqual({ clip_id: "music", source: "generated", license: "original", url: "generated:ffmpeg" });
  });

  it("music.mp3 sin music.json queda 'unknown' (la puerta lo bloquea)", () => {
    mp3();
    expect(entradaMusica(dir)).toMatchObject({ clip_id: "music", license: "unknown" });
  });

  it("music.json roto cuenta como sin declarar", () => {
    mp3(); fs.writeFileSync(path.join(dir, "music.json"), "{no es json");
    expect(entradaMusica(dir).license).toBe("unknown");
  });

  it("una pista CC-BY declarada lleva su atribucion al manifiesto", () => {
    mp3(); json({ source: "incompetech", license: "cc-by", url: "https://incompetech.com/x", attribution: "Kevin MacLeod (incompetech.com)" });
    expect(entradaMusica(dir)).toMatchObject({ license: "cc-by", attribution: "Kevin MacLeod (incompetech.com)" });
  });
});

describe("la puerta de compliance ve la musica", () => {
  it("musica sin declarar (unknown) -> sale 1", () => {
    mp3();
    expect(puerta({ niche: "animales_tiernos", clips: [CLIP, entradaMusica(dir)], transform: NARRADO })).toBe(1);
    expect(fs.readFileSync(path.join(dir, "compliance_fail.txt"), "utf8")).toContain("music");
  });

  it("cama generada (original) -> sale 0", () => {
    mp3(); json({ source: "generated", license: "original" });
    expect(puerta({ niche: "animales_tiernos", clips: [CLIP, entradaMusica(dir)], transform: NARRADO })).toBe(0);
  });

  it("CC-BY sin atribucion (el caso de MacLeod) -> sale 1", () => {
    expect(puerta({ niche: "satisfying", clips: [CLIP, { clip_id: "music", source: "incompetech", license: "cc-by", url: "x" }], transform: NARRADO })).toBe(1);
  });
});

describe("ambient_bed", () => {
  it("la receta usa solo lavfi (nada descargado) y no tiene fundido de salida", () => {
    const a = argsCama("m.mp3", 30).join(" ");
    expect(a).toContain("anoisesrc");
    expect(a).toContain("afade=t=in");
    expect(a).not.toContain("afade=t=out");
    expect(a).not.toMatch(/https?:/);
  });

  const hayFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
  it.skipIf(!hayFfmpeg)("genera ~30 s de mp3 y su music.json", () => {
    const out = path.join(dir, "music.mp3");
    crearCama(out, 30);
    const dur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
    expect(dur).toBeGreaterThan(29);
    expect(dur).toBeLessThan(31.5);
    expect(JSON.parse(fs.readFileSync(path.join(dir, "music.json"), "utf8"))).toMatchObject({ source: "generated", license: "original" });
    expect(entradaMusica(dir).license).toBe("original");
  }, 60_000);
});
