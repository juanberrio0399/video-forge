import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readTiming } from "../pipeline/lib/shorts_timing.mjs";

// Por que existe: desde el 2026-11-08 shorts_plan.yml salia en rojo cada dia.
// wrangler dejaba un timing.json vacio al no encontrar el objeto en R2 y
// `JSON.parse("")` reventaba el script.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let dir;
const escribir = (nombre, contenido) => {
  const p = path.join(dir, nombre);
  fs.writeFileSync(p, contenido);
  return p;
};

beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "shorts-timing-")); });
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("readTiming", () => {
  it("archivo inexistente → null", () => {
    expect(readTiming(path.join(dir, "no-existe.json"))).toBeNull();
  });

  it("archivo vacio (lo que deja wrangler al fallar) → null", () => {
    expect(readTiming(escribir("vacio.json", ""))).toBeNull();
  });

  it("JSON roto → null", () => {
    expect(readTiming(escribir("roto.json", '{"beats":[{"start":0,'))).toBeNull();
  });

  it("{} sin beats → null", () => {
    expect(readTiming(escribir("sin_beats.json", "{}"))).toBeNull();
  });

  it("timing valido: devuelve beats y calcula total con el ultimo end", () => {
    const beats = [{ start: 0, end: 12.5 }, { start: 12.5, end: 30.2 }];
    const t = readTiming(escribir("ok.json", JSON.stringify({ beats })));
    expect(t).toEqual({ beats, total: 30.2 });
    // Si trae total, manda ese.
    const t2 = readTiming(escribir("ok_total.json", JSON.stringify({ beats, total: 31 })));
    expect(t2.total).toBe(31);
  });
});

describe("readTiming · casos borde", () => {
  it("acepta un archivo con BOM", () => {
    const t = readTiming(escribir("bom.json", String.fromCharCode(0xfeff) + JSON.stringify({ beats: [{ start: 0, end: 5 }] })));
    expect(t?.total).toBe(5);
  });

  it("beats que no es arreglo, arreglo vacio o JSON que no es objeto → null", () => {
    expect(readTiming(escribir("b_obj.json", '{"beats":{"0":{"end":5}}}'))).toBeNull();
    expect(readTiming(escribir("b_vacio.json", '{"beats":[]}'))).toBeNull();
    expect(readTiming(escribir("null.json", "null"))).toBeNull();
    expect(readTiming(escribir("num.json", "42"))).toBeNull();
  });
});

describe("shorts_plan.mjs sin tiempos", () => {
  it("sale con codigo 3, avisa SIN TIEMPOS y no escribe el plan", () => {
    const timing = escribir("timing.json", "");
    const salida = path.join(dir, "plan.json");
    const r = spawnSync(
      process.execPath,
      [path.join(RAIZ, "pipeline", "shorts_plan.mjs"), path.join(RAIZ, "projects", "0001-youtube-money", "voicemap_full.json"), timing, salida],
      { encoding: "utf8", env: { ...process.env, GEMINI_API_KEY: "" } },
    );
    expect(r.status).toBe(3);
    expect(r.stdout).toContain("SIN TIEMPOS");
    expect(fs.existsSync(salida)).toBe(false);
  }, 30_000);
});
