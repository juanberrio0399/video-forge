// Vectores de referencia del contrato de experimentos: datos 100 % inventados + resultado exacto.
// Cada caso: { nombre, funcion, entrada:[args], esperado, tolerancia?, generador? }.
//  - generador:N  -> la función devuelve un generador; se llama N veces y se compara el arreglo.
//  - {"$rng": s}  -> dentro de `entrada`, se reemplaza por rng(s) (RNG sembrado de decision.mjs).
//  - tolerancia   -> solo donde intervienen log/cos (sampleBeta); lo demás se compara exacto.
// Si un esperado está mal escrito, se corrige en el VECTOR, nunca en la librería.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { analyzeRetention } from "../pipeline/lib/retention_calc.mjs";
import { classifyHook, summarizeHooks } from "../pipeline/lib/hook_calc.mjs";
import { gatherEvidence } from "../pipeline/lib/evidence_rules.mjs";
import { groupByVariant, measure, decide, runExperiment } from "../pipeline/lib/ab_test.mjs";
import { rng, seedFrom, richReward, posterior, scoreCandidate, proportionalByScore, thompsonAllocate, sampleBeta } from "../pipeline/lib/decision.mjs";
import { pctVsBaseline, sampleConfidence, median } from "../pipeline/lib/analytics_math.mjs";

const FUNCIONES = {
  analyzeRetention, classifyHook, summarizeHooks, gatherEvidence,
  groupByVariant, measure, decide, runExperiment,
  rng, seedFrom, richReward, posterior, scoreCandidate, proportionalByScore, thompsonAllocate, sampleBeta,
  pctVsBaseline, sampleConfidence, median,
};

const DIR = new URL("../contracts/experimentos/vectores/", import.meta.url);
const ARCHIVOS = readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();
const LEIDOS = ARCHIVOS.map((f) => [f, JSON.parse(readFileSync(new URL(f, DIR), "utf8"))]);

const resolver = (x) => {
  if (Array.isArray(x)) return x.map(resolver);
  if (x && typeof x === "object") {
    if (Object.keys(x).length === 1 && "$rng" in x) return rng(x.$rng);
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, resolver(v)]));
  }
  return x;
};

function cercano(actual, esperado, tol, ruta) {
  if (typeof esperado === "number" && typeof actual === "number") {
    expect(Math.abs(actual - esperado), `${ruta}: ${actual} vs ${esperado}`).toBeLessThanOrEqual(tol);
  } else if (Array.isArray(esperado)) {
    expect(Array.isArray(actual), ruta).toBe(true);
    expect(actual.length, ruta).toBe(esperado.length);
    esperado.forEach((e, i) => cercano(actual[i], e, tol, `${ruta}[${i}]`));
  } else if (esperado && typeof esperado === "object") {
    expect(Object.keys(actual).sort(), ruta).toEqual(Object.keys(esperado).sort());
    for (const k of Object.keys(esperado)) cercano(actual[k], esperado[k], tol, `${ruta}.${k}`);
  } else {
    expect(actual, ruta).toEqual(esperado);
  }
}

describe("vectores: cobertura", () => {
  it("hay un archivo por módulo del encargo y por redondeo", () => {
    expect(ARCHIVOS).toEqual(["ab_test.json", "decision.json", "evidence_rules.json", "hook_calc.json", "redondeo.json", "retention_calc.json"]);
  });

  it("cada caso trae nombre, función conocida, entrada y esperado", () => {
    for (const [f, v] of LEIDOS) {
      expect(v.schema_version, f).toBe("1");
      expect(v.casos.length, f).toBeGreaterThan(0);
      const nombres = new Set();
      for (const c of v.casos) {
        expect(typeof c.nombre, f).toBe("string");
        expect(nombres.has(c.nombre), `${f}: nombre repetido ${c.nombre}`).toBe(false);
        nombres.add(c.nombre);
        expect(Object.keys(FUNCIONES), `${f}: ${c.nombre}`).toContain(c.funcion);
        expect(Array.isArray(c.entrada), `${f}: ${c.nombre}`).toBe(true);
        expect("esperado" in c, `${f}: ${c.nombre}`).toBe(true);
      }
    }
  });

  it("la tolerancia solo se usa en sampleBeta (log/cos)", () => {
    for (const [f, v] of LEIDOS) {
      for (const c of v.casos) if ("tolerancia" in c) expect(c.funcion, `${f}: ${c.nombre}`).toBe("sampleBeta");
    }
  });

  it("rng, seedFrom y los bordes del encargo están cubiertos", () => {
    const todos = LEIDOS.flatMap(([, v]) => v.casos);
    const hay = (fn, re) => todos.some((c) => c.funcion === fn && re.test(c.nombre));
    expect(hay("rng", /./)).toBe(true);
    expect(hay("seedFrom", /./)).toBe(true);
    expect(hay("decide", /empate/)).toBe(true);
    expect(hay("runExperiment", /mature/)).toBe(true);
    expect(hay("runExperiment", /niche/)).toBe(true);
    expect(hay("proportionalByScore", /Hamilton/)).toBe(true);
    expect(hay("proportionalByScore", /minPerArm/)).toBe(true);
    expect(hay("thompsonAllocate", /minPerArm/)).toBe(true);
  });
});

describe("vectores: sin datos reales", () => {
  const textos = [];
  const recoger = (x) => {
    if (typeof x === "string") textos.push(x);
    else if (Array.isArray(x)) x.forEach(recoger);
    else if (x && typeof x === "object") Object.values(x).forEach(recoger);
  };
  LEIDOS.forEach(([, v]) => recoger(v.casos));

  it("ningún texto parece un ID de YouTube (11 caracteres), un canal UC… ni un enlace", () => {
    for (const t of textos) {
      expect(/^[A-Za-z0-9_-]{11}$/.test(t), `parece un ID: ${t}`).toBe(false);
      expect(/UC[A-Za-z0-9_-]{22}/.test(t), `parece un canal: ${t}`).toBe(false);
      expect(/https?:|youtube|youtu\.be/i.test(t), `enlace: ${t}`).toBe(false);
    }
  });

  it("los video_id son vid-NNN", () => {
    const ids = textos.filter((t) => /^vid-/.test(t));
    expect(ids.length).toBeGreaterThan(0);
    for (const t of ids) expect(t).toMatch(/^vid-\d{3}$/);
  });
});

for (const [archivo, v] of LEIDOS) {
  describe(`vectores: ${archivo}`, () => {
    for (const c of v.casos) {
      it(c.nombre, () => {
        const fn = FUNCIONES[c.funcion];
        const args = resolver(JSON.parse(JSON.stringify(c.entrada)));
        let real = fn(...args);
        if (c.generador) real = Array.from({ length: c.generador }, () => real());
        if (c.tolerancia != null) cercano(real, c.esperado, c.tolerancia, c.funcion);
        else expect(real).toEqual(c.esperado);
      });
    }
  });
}
