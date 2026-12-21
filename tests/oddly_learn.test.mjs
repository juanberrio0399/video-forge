import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { learnFromScores, learnFromFile, patronReal, LEARN_MAX } from "../pipeline/lib/oddly_learn.mjs";
import { findOutliers, PATRON_LIFT_MIN, PATRON_MIN_GANADORES } from "../pipeline/lib/video_score.mjs";

const scores = (hook, format = null, outliers = []) => ({ outliers: { count: outliers.length, outliers, pattern: { hook, format } } });
const pat = (value, lift, count, share = 0.7, base_rate = 0.1) => ({ value, lift, count, share, base_rate });
const out = (title, hook_type = "question", format = "short") => ({ title, hook_type, format });
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029); // separadores Unicode de línea y párrafo

describe("umbrales compartidos con findOutliers", () => {
  it("son 1,3 y 3", () => {
    expect(PATRON_LIFT_MIN).toBe(1.3);
    expect(PATRON_MIN_GANADORES).toBe(3);
    expect(findOutliers([]).pattern.lift_min).toBe(1.3);
  });
});

describe("learnFromScores", () => {
  it("sin patrón da vacío", () => {
    expect(learnFromScores({})).toBe("");
    expect(learnFromScores(null)).toBe("");
    expect(learnFromScores(scores(null, null))).toBe("");
  });

  it("lift 1,2 da vacío (no está sobre-representado)", () => {
    expect(learnFromScores(scores(pat("number", 1.2, 40)))).toBe("");
  });

  it("lift 2 con solo 2 ganadores da vacío (sin muestra)", () => {
    expect(learnFromScores(scores(pat("question", 2, 2), null, [out("Why A?"), out("Why B?")]))).toBe("");
  });

  it("lift 1,5 con 3 ganadores da texto con share, tasa base y lift", () => {
    const t = learnFromScores(scores(pat("question", 1.5, 3, 0.6, 0.4), null, [out("Why Do Otters Hold Hands? #Shorts"), out("10 Facts", "number"), out("Why Is Sand Cold?")]));
    expect(t).toMatch(/sobre-representado/);
    expect(t).toContain('"question"');
    expect(t).toContain("60% de los ganadores vs 40% del canal");
    expect(t).toContain("x1.5");
    // Ejemplos solo del patrón, sin #Shorts.
    expect(t).toContain('"Why Do Otters Hold Hands?"');
    expect(t).toContain('"Why Is Sand Cold?"');
    expect(t).not.toContain("10 Facts");
    expect(t).not.toMatch(/#Shorts/i);
  });

  it("el texto no lleva saltos de línea aunque el título los traiga (va a $GITHUB_ENV)", () => {
    const t = learnFromScores(scores(pat("question", 3, 5), null, [out("Why?\nEVIL=1"), out("Line\r\nTwo?"), out(`Tab\there?${LS}X${PS}`)]));
    expect(t.length).toBeGreaterThan(0);
    expect(t).not.toMatch(/[\u0000-\u001f]/);
    expect(t.includes(LS) || t.includes(PS)).toBe(false);
    expect(t).toContain("Why? EVIL=1");
  });

  it("máximo 400 caracteres y hasta 3 ejemplos", () => {
    const largos = Array.from({ length: 10 }, (_, i) => out(`Why ${"x".repeat(150)} ${i}?`));
    const t = learnFromScores(scores(pat("question", 3, 10), null, largos));
    expect(t.length).toBeLessThanOrEqual(LEARN_MAX);
    const pocos = learnFromScores(scores(pat("question", 3, 10), null, Array.from({ length: 6 }, (_, i) => out(`Why ${i}?`))));
    expect((pocos.match(/"Why \d\?"/g) || []).length).toBe(3);
  });

  it("también cuenta el formato cuando es el que está sobre-representado", () => {
    const t = learnFromScores(scores(pat("number", 1.0, 20), pat("short", 1.8, 4, 0.9, 0.5), [out("A?", "number", "short")]));
    expect(t).toContain("formato short");
    expect(t).not.toContain('gancho tipo "number"');
  });

  it("funciona de punta a punta con la salida real de findOutliers", () => {
    const ep = (id, title, pct) => ({ video_id: id, title, format: "short", age_days: 20, views: 500, vpd: 10, vs_baseline_pct: pct });
    const domina = [];
    for (let i = 0; i < 90; i++) domina.push(ep(`l${i}`, `${i} Oddly Satisfying Facts That Reset Your Brain`, i < 20 ? 120 : -10));
    for (let i = 0; i < 10; i++) domina.push(ep(`q${i}`, `Why Do Otters Hold Hands? ${i}`, i < 2 ? 120 : -10));
    expect(learnFromScores({ outliers: findOutliers(domina) })).toBe(""); // el top es listicle por tasa base

    const real = [];
    for (let i = 0; i < 90; i++) real.push(ep(`l${i}`, `${i} Oddly Satisfying Facts That Reset Your Brain`, i < 3 ? 120 : -10));
    for (let i = 0; i < 10; i++) real.push(ep(`q${i}`, `Why Do Otters Hold Hands? ${i}`, i < 7 ? 200 : -10));
    expect(learnFromScores({ outliers: findOutliers(real) })).toMatch(/Why Do Otters Hold Hands/);
  });
});

describe("patronReal", () => {
  it("exige lift >= 1,3 y count >= 3", () => {
    expect(patronReal(pat("q", 1.3, 3))).toBe(true);
    expect(patronReal(pat("q", 1.29, 9))).toBe(false);
    expect(patronReal(pat("q", null, 9))).toBe(false);
    expect(patronReal(null)).toBe(false);
  });
});

describe("learnFromFile (lo que corre el CLI)", () => {
  it("lee un solo archivo y nunca falla: sin archivo o JSON roto, vacío", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oddly-learn-"));
    try {
      expect(learnFromFile(path.join(dir, "no-existe.json"))).toBe("");
      const roto = path.join(dir, "roto.json");
      fs.writeFileSync(roto, "{no es json");
      expect(learnFromFile(roto)).toBe("");
      const ok = path.join(dir, "auto2_scores.json");
      fs.writeFileSync(ok, JSON.stringify(scores(pat("question", 1.5, 3), null, [out("Why A?")])));
      expect(learnFromFile(ok)).toContain('"Why A?"');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it("el CLI y la librería no leen el scores.json de Data Lens", () => {
    const src = fs.readFileSync("pipeline/oddly_learn.mjs", "utf8") + fs.readFileSync("pipeline/lib/oddly_learn.mjs", "utf8");
    const codigo = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    expect(codigo).not.toMatch(/channel\/scores\.json/);
    expect(codigo).not.toMatch(/readFileSync\("channel/);
  });
});
