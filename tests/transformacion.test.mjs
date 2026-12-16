import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { banderas, hayGuion } from "../pipeline/lib/transformacion.mjs";

// Por que existe: las banderas de transformacion se declaraban a mano (todo true en los clippers),
// asi que un clip ajeno recortado pasaba la puerta como "narrado, editado y con diseño de sonido".

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// La misma regla que aplica compliance_check.mjs (linea "transformador").
const pasa = (tr) => !!tr.narration || (!!tr.editing && !!tr.original_script) || !!tr.sound_design;

const GUION = [{ text: "Why do sea otters hold hands?" }, { text: "So they don't drift apart while sleeping." }, { text: "And that's why they never let go." }];

describe("banderas", () => {
  it("narrado (voz real + guion + varios clips) -> pasa", () => {
    const tr = banderas({ voz: 17.4, clips: 4, guion: hayGuion(GUION), camaSonido: false });
    expect(tr).toEqual({ narration: true, editing: true, original_script: true, sound_design: false });
    expect(pasa(tr)).toBe(true);
  });

  it("puro (sin voz) con cama de sonido real -> pasa", () => {
    const tr = banderas({ voz: 0, clips: 8, guion: false, camaSonido: true });
    expect(tr.sound_design).toBe(true);
    expect(pasa(tr)).toBe(true);
  });

  it("puro sin cama y sin texto propio (respaldo sin IA) -> NO pasa", () => {
    const respaldo = Array(8).fill({ text: "Satisfying ASMR visual" });
    const tr = banderas({ voz: 0, clips: 8, guion: hayGuion(respaldo), camaSonido: false });
    expect(tr).toMatchObject({ narration: false, original_script: false, sound_design: false });
    expect(pasa(tr)).toBe(false);
  });

  it("clip suelto recortado (lo que hacen los clip_*_short) -> NO pasa", () => {
    const tr = banderas({ voz: false, clips: 1, guion: false, camaSonido: false });
    expect(tr).toEqual({ narration: false, editing: false, original_script: false, sound_design: false });
    expect(pasa(tr)).toBe(false);
  });

  it("voz de 0 s no es narracion; un solo clip no es edicion", () => {
    expect(banderas({ voz: 0, clips: 1 }).narration).toBe(false);
    expect(banderas({ voz: "0", clips: 1 }).editing).toBe(false);
    expect(banderas().narration).toBe(false);
  });
});

describe("hayGuion", () => {
  it("texto distinto en la mayoria de los beats -> si", () => {
    expect(hayGuion(GUION)).toBe(true);
  });
  it("sin beats, sin texto o el mismo texto repetido -> no", () => {
    expect(hayGuion([])).toBe(false);
    expect(hayGuion([{ query: "a" }, { query: "b" }])).toBe(false);
    expect(hayGuion([{ text: "x" }, { text: "X" }, { text: "x" }])).toBe(false);
    expect(hayGuion([{ text: "a" }, {}, {}, {}])).toBe(false);   // menos de la mitad con texto
  });
});

describe("nadie declara banderas a mano", () => {
  const clippers = fs.readdirSync(path.join(RAIZ, "pipeline")).filter((f) => /^clip_.*_short\.mjs$/.test(f));
  it("hay 6 clippers de Oddly", () => {
    expect(clippers.length).toBeGreaterThanOrEqual(6);
  });
  for (const f of clippers) {
    it(`${f} usa banderas() y no fija original_script/sound_design`, () => {
      const src = fs.readFileSync(path.join(RAIZ, "pipeline", f), "utf8");
      expect(src).not.toMatch(/original_script:\s*true/);
      expect(src).not.toMatch(/sound_design:\s*true/);
      expect(src).toMatch(/banderas\(\{ voz: 0, clips: 1, guion: false, camaSonido: false \}\)/);
    });
  }
  // Estos scripts hacen red al cargarse y ningun test los importa: al menos que compilen.
  for (const f of [...clippers, "build_compilation.mjs", "ambient_bed.mjs", "produccion_oddly.mjs"]) {
    it(`${f} compila (node --check)`, () => {
      expect(() => execFileSync(process.execPath, ["--check", path.join(RAIZ, "pipeline", f)], { stdio: "pipe" })).not.toThrow();
    }, 20_000);
  }
  it("build_compilation calcula las banderas y escribe el manifiesto despues de la mezcla", () => {
    const src = fs.readFileSync(path.join(RAIZ, "pipeline", "build_compilation.mjs"), "utf8");
    expect(src).not.toMatch(/original_script:\s*true/);
    const calculo = src.indexOf("manifest.transform = banderas({ voz: vozSeg");
    const mezcla = src.lastIndexOf("amix=inputs=${mix.length}");
    expect(calculo).toBeGreaterThan(mezcla);
    expect(mezcla).toBeGreaterThan(0);
  });
});
