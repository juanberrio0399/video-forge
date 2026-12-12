import { describe, it, expect } from "vitest";
import { scoreVideo, findOutliers, SCALE_RATIO, STOP_RATIO } from "../pipeline/lib/video_score.mjs";

describe("scoreVideo — veredicto", () => {
  it("joven / pocos datos -> TEST_AGAIN", () => {
    expect(scoreVideo({ video_id: "a", age_days: 1, views: 500, vs_baseline_pct: 200 }).verdict).toBe("TEST_AGAIN");
    expect(scoreVideo({ video_id: "b", age_days: 10, views: 5, vs_baseline_pct: 200 }).verdict).toBe("TEST_AGAIN");
  });
  it("maduro y muy por encima de la mediana -> SCALE", () => {
    const s = scoreVideo({ video_id: "c", age_days: 10, views: 5000, vs_baseline_pct: 80 }); // ratio 1.8
    expect(s.verdict).toBe("SCALE");
    expect(s.mature).toBe(true);
  });
  it("maduro y muy por debajo -> STOP", () => {
    const s = scoreVideo({ video_id: "d", age_days: 10, views: 5000, vs_baseline_pct: -70 }); // ratio 0.3
    expect(s.verdict).toBe("STOP");
  });
  it("maduro y cerca de la mediana -> ITERATE", () => {
    const s = scoreVideo({ video_id: "e", age_days: 10, views: 5000, vs_baseline_pct: 0 }); // ratio 1.0
    expect(s.verdict).toBe("ITERATE");
  });
  it("SCALE requiere que la retención no sea mala", () => {
    const good = scoreVideo({ video_id: "f", age_days: 10, views: 5000, vs_baseline_pct: 80 }, { hook_score: 1.1, early_drop_pct: 5 });
    const bad = scoreVideo({ video_id: "g", age_days: 10, views: 5000, vs_baseline_pct: 80 }, { hook_score: 0.1, early_drop_pct: 80 });
    expect(good.verdict).toBe("SCALE");
    expect(bad.verdict).toBe("ITERATE"); // buen rendimiento pero retención mala -> no escalar aún
  });
  it("overall en 0-100 y clasifica el hook", () => {
    const s = scoreVideo({ video_id: "h", title: "Why X?", age_days: 10, views: 5000, vs_baseline_pct: 50 });
    expect(s.overall).toBeGreaterThanOrEqual(0);
    expect(s.overall).toBeLessThanOrEqual(100);
    expect(s.hook_type).toBe("question");
  });
});

describe("scoreVideo — retención por video (avg_view_pct)", () => {
  const base = { video_id: "r", title: "Why X?", age_days: 10, views: 5000, likes: 100, vs_baseline_pct: 50 };
  const curva = { hook_score: 0.9, early_drop_pct: 20 };
  // Lo que devolvía scoreVideo antes de este cambio (sin los tres campos nuevos).
  const sinNuevos = (s) => { const { avg_view_pct, avg_view_sec, engaged_views, ...rest } = s; return rest; };

  it("regresión: sin avg_view_pct el resultado es el mismo de antes", () => {
    expect(sinNuevos(scoreVideo(base))).toEqual({
      video_id: "r", title: "Why X?", format: null, hook_type: "question", niche: null, variant: null,
      vpd: null, vs_baseline_pct: 50, perf_score: 0.75, retention_score: null, engagement_score: 0.4,
      confidence: sinNuevos(scoreVideo(base)).confidence, overall: 65, mature: true, verdict: "SCALE",
      reasons: ["50% sobre la mediana del canal"],
    });
    const conCurva = scoreVideo(base, curva);
    expect(conCurva.retention_score).toBe(0.77);
    expect(conCurva.overall).toBe(Math.round(((0.5 * 0.75 + 0.3 * 0.77 + 0.2 * 0.4) / 1.0) * 100));
    expect([conCurva.avg_view_pct, conCurva.avg_view_sec, conCurva.engaged_views]).toEqual([null, null, null]);
  });

  it("con curva, avg_view_pct NO cambia el score (manda la curva)", () => {
    const a = scoreVideo(base, curva);
    const b = scoreVideo(base, { ...curva, avg_view_pct: 10 });
    expect(b.overall).toBe(a.overall);
    expect(b.retention_score).toBe(a.retention_score);
    expect(b.avg_view_pct).toBe(10);
  });

  it("sin curva, avg_view_pct entra al overall", () => {
    const sin = scoreVideo(base);
    const alto = scoreVideo(base, { avg_view_pct: 95 });
    const bajo = scoreVideo(base, { avg_view_pct: 20 });
    expect(alto.retention_score).toBe(0.95);
    expect(bajo.retention_score).toBe(0.2);
    expect(alto.overall).toBeGreaterThan(sin.overall);
    expect(bajo.overall).toBeLessThan(sin.overall);
  });

  it("un video SIN curva con avg_view_pct bajo NO pierde SCALE", () => {
    const s = scoreVideo(base, { avg_view_pct: 15, avg_view_sec: 4, engaged_views: 2000 });
    expect(s.verdict).toBe("SCALE");
    expect(s.reasons).not.toContain("retención sana");
    expect(s.engaged_views).toBe(2000);
    expect(s.avg_view_sec).toBe(4);
  });

  it("toma las métricas del episodio si el índice no las trae", () => {
    const s = scoreVideo({ ...base, avg_view_pct: 60, avg_view_sec: 18, engaged_views: 900 }, null);
    expect([s.avg_view_pct, s.avg_view_sec, s.engaged_views]).toEqual([60, 18, 900]);
    expect(s.retention_score).toBe(0.6);
  });
});

describe("findOutliers", () => {
  const eps = [
    { video_id: "o1", title: "Why this?", age_days: 10, views: 800, vs_baseline_pct: 120, vpd: 22, format: "short" }, // ratio 2.2
    { video_id: "o2", title: "How that works", age_days: 10, views: 600, vs_baseline_pct: 60, vpd: 16, format: "short" },  // ratio 1.6
    { video_id: "n1", title: "Cute animals", age_days: 10, views: 300, vs_baseline_pct: -10, vpd: 9, format: "short" },   // ratio 0.9
    { video_id: "y1", title: "Big one", age_days: 1, views: 900, vs_baseline_pct: 300, vpd: 40, format: "short" },        // joven -> excluido
    { video_id: "p1", title: "Why tiny?", age_days: 10, views: 8, vs_baseline_pct: 500, vpd: 30, format: "short" },       // pocas vistas -> excluido (baseline casi-cero)
  ];
  it("solo maduros, con vistas suficientes, que superan el factor", () => {
    const r = findOutliers(eps, { factor: 1.5 });
    expect(r.count).toBe(2);
    expect(r.outliers.map((o) => o.video_id)).toEqual(["o1", "o2"]);
  });
  it("ordena por vs_baseline_pct desc y extrae patrón + sugerencia", () => {
    const r = findOutliers(eps, { factor: 1.5 });
    expect(r.outliers[0].video_id).toBe("o1");
    expect(r.pattern.hook.value).toBe("question"); // ambos outliers son hook pregunta
    expect(r.suggestion).toMatch(/question/);
  });
  it("sin outliers -> sugerencia de seguir midiendo", () => {
    const r = findOutliers([{ video_id: "z", age_days: 10, vs_baseline_pct: 0 }], { factor: 1.5 });
    expect(r.count).toBe(0);
    expect(r.suggestion).toMatch(/sin outliers/i);
  });
});

describe("umbrales exportados", () => {
  it("SCALE_RATIO y STOP_RATIO coherentes", () => {
    expect(SCALE_RATIO).toBeGreaterThan(1);
    expect(STOP_RATIO).toBeLessThan(1);
  });
});
