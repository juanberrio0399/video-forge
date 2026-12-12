import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildEpisode } from "../pipeline/lib/episode_calc.mjs";
import { runExperiment } from "../pipeline/lib/ab_test.mjs";
import { validate, sameChannel, toEpisodio, toCohorte, toVeredicto } from "../pipeline/lib/experiment_schema.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`../contracts/experimentos/${n}.schema.json`, import.meta.url), "utf8"));
const EPISODIO = load("episodio");
const COHORTE = load("cohorte");
const VEREDICTO = load("veredicto");

const CH = "video-forge/demo";
const NOW = Date.parse("2026-03-20T00:00:00Z");

// Videos 100 % inventados: { hook_type, vs_baseline_pct, mature }
const vid = (hook, pct) => ({ hook_type: hook, vs_baseline_pct: pct, mature: true });
const EXP = { id: "exp-demo", variable: "hook_type", variants: ["question", "statement"], metric: "vs_baseline_pct", min_per_variant: 4, min_lift: 20 };

describe("esquemas", () => {
  it("los 3 esquemas se leen y declaran su forma", () => {
    for (const s of [EPISODIO, COHORTE, VEREDICTO]) {
      expect(s.type).toBe("object");
      expect(s.required).toContain("channel");
      expect(s.required).toContain("schema_version");
    }
  });
});

describe("episodio", () => {
  it("buildEpisode de un video inventado, pasado por toEpisodio, valida", () => {
    const ep = buildEpisode({ video_id: "vid-001", title: "Why do cats purr?", published_at: "2026-03-01T00:00:00Z", seconds: 30, views: 300, niche: "animales", variant: "pregunta" }, 10, NOW);
    const out = toEpisodio(ep, CH, { hook_score: 0.7, early_drop_pct: 12, mature: true, hook_type: "question" });
    const r = validate(EPISODIO, out);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(out.format).toBe("short");
    expect(out.metrics.hook_score).toBe(0.7);
    expect(out.mature).toBe(true);
    expect(out.variables.hook_type).toBe("question");
  });

  it("madurez explícita false se respeta", () => {
    const ep = buildEpisode({ video_id: "vid-006", published_at: "2026-03-19T00:00:00Z", seconds: 30, views: 3 }, 1, NOW);
    const out = toEpisodio(ep, CH, { mature: false });
    expect(out.mature).toBe(false);
    expect(validate(EPISODIO, out).ok).toBe(true);
  });

  it("sin madurez conocida -> no se supone true: error 'mature: falta'", () => {
    const ep = buildEpisode({ video_id: "vid-007", published_at: "2026-03-19T00:00:00Z", seconds: 30, views: 3 }, 1, NOW);
    for (const extra of [undefined, {}, { mature: "yes" }, { mature: 1 }]) {
      const out = toEpisodio(ep, CH, extra);
      expect(out.mature).toBeUndefined();
      const r = validate(EPISODIO, out);
      expect(r.ok).toBe(false);
      expect(r.errors.join(" ")).toContain("mature: falta");
    }
  });

  it("sin dato de retención, las métricas quedan en null y valida", () => {
    const ep = buildEpisode({ video_id: "vid-002", published_at: "2026-03-01T00:00:00Z", seconds: 200, views: 5 }, null, NOW);
    const out = toEpisodio(ep, CH, { mature: false });
    expect(out.metrics.hook_score).toBeNull();
    expect(out.metrics.vs_baseline_pct).toBeNull();
    expect(validate(EPISODIO, out).ok).toBe(true);
  });

  it("falta channel -> error", () => {
    const ep = buildEpisode({ video_id: "vid-003", published_at: "2026-03-01T00:00:00Z", seconds: 30, views: 1 }, 1, NOW);
    const out = toEpisodio(ep, CH, { mature: false });
    delete out.channel;
    const r = validate(EPISODIO, out);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toContain("channel: falta");
  });

  it("canal con formato inválido -> error", () => {
    const ep = buildEpisode({ video_id: "vid-004", published_at: "2026-03-01T00:00:00Z", seconds: 30, views: 1 }, 1, NOW);
    for (const bad of ["oddly", "Video-Forge/Oddly", "video-forge/", "a/b/c", ""]) {
      expect(validate(EPISODIO, toEpisodio(ep, CH, { mature: false })).ok).toBe(true);
      const r = validate(EPISODIO, toEpisodio(ep, bad, { mature: false }));
      expect(r.ok).toBe(false);
      expect(r.errors.join(" ")).toContain("channel");
    }
  });

  it("format fuera de la lista -> error", () => {
    const ep = buildEpisode({ video_id: "vid-005", published_at: "2026-03-01T00:00:00Z", seconds: 30, views: 1 }, 1, NOW);
    const out = { ...toEpisodio(ep, CH, { mature: false }), format: "reel" };
    expect(validate(EPISODIO, out).ok).toBe(false);
  });
});

describe("cohorte y veredicto", () => {
  const stateOf = (videos) => {
    const res = runExperiment(videos, EXP);
    return { res, cohorte: toCohorte({ ...EXP, niche: res.niche }, res.measured, CH), veredicto: toVeredicto(res, CH, "2026-03-20T00:00:00Z") };
  };

  it("RUNNING: valida", () => {
    const s = stateOf([vid("question", 50), vid("statement", 0)]);
    expect(s.res.verdict).toBe("RUNNING");
    expect(validate(COHORTE, s.cohorte).errors).toEqual([]);
    expect(validate(VEREDICTO, s.veredicto).errors).toEqual([]);
  });

  it("INCONCLUSIVE: valida", () => {
    const vids = [];
    for (let i = 0; i < 4; i++) { vids.push(vid("question", 10)); vids.push(vid("statement", 5)); }
    const s = stateOf(vids);
    expect(s.res.verdict).toBe("INCONCLUSIVE");
    expect(validate(COHORTE, s.cohorte).ok).toBe(true);
    expect(validate(VEREDICTO, s.veredicto).errors).toEqual([]);
  });

  it("WINNER: valida", () => {
    const vids = [];
    for (let i = 0; i < 4; i++) { vids.push(vid("question", 80)); vids.push(vid("statement", 10)); }
    const s = stateOf(vids);
    expect(s.res.verdict).toBe("WINNER:question");
    expect(s.veredicto.verdict).toBe("WINNER:question");
    expect(validate(COHORTE, s.cohorte).ok).toBe(true);
    expect(validate(VEREDICTO, s.veredicto).ok).toBe(true);
  });

  it("verdict inventado (GANA) -> error", () => {
    const s = stateOf([vid("question", 50), vid("statement", 0)]);
    const r = validate(VEREDICTO, { ...s.veredicto, verdict: "GANA" });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toContain("verdict");
  });

  it("confidence fuera de 0..1 -> error", () => {
    const s = stateOf([vid("question", 50), vid("statement", 0)]);
    expect(validate(VEREDICTO, { ...s.veredicto, confidence: 1.5 }).ok).toBe(false);
  });

  it("cohorte con 3 variantes -> error", () => {
    const s = stateOf([vid("question", 50), vid("statement", 0)]);
    expect(validate(COHORTE, { ...s.cohorte, variants: ["a", "b", "c"] }).ok).toBe(false);
  });

  it("cohorte con medida mal formada -> error", () => {
    const s = stateOf([vid("question", 50), vid("statement", 0)]);
    const bad = { ...s.cohorte, measured: { question: { n: 1, mean: 5 } } };
    expect(validate(COHORTE, bad).ok).toBe(false);
  });
});

describe("canal único", () => {
  const mk = (channel) => toEpisodio(buildEpisode({ video_id: "vid-010", published_at: "2026-03-01T00:00:00Z", seconds: 30, views: 1 }, 1, NOW), channel, { mature: false });

  it("episodios de video-forge/oddly y studio/x -> sameChannel falso", () => {
    expect(sameChannel([mk("video-forge/oddly"), mk("studio/x")])).toBe(false);
  });

  it("mismo canal -> verdadero; vacío -> verdadero; sin canal -> falso", () => {
    expect(sameChannel([mk("video-forge/oddly"), mk("video-forge/oddly")])).toBe(true);
    expect(sameChannel([])).toBe(true);
    expect(sameChannel([{ video_id: "x" }])).toBe(false);
  });
});
