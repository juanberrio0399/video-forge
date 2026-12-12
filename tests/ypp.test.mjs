import { describe, it, expect } from "vitest";
import { evaluateRequirement, evaluateTier, evaluateYpp, stockPace, worstStatus, YPP_TIERS, pickShortsViews, sumByContentType } from "../pipeline/lib/ypp.mjs";

describe("pickShortsViews (base del avance)", () => {
  it("con engaged usa engaged y guarda las crudas", () => {
    expect(pickShortsViews(150000, 90000)).toEqual({ value: 90000, raw: 150000, basis: "engaged" });
  });
  it("sin engaged cae a views y lo marca", () => {
    expect(pickShortsViews(150000, null)).toEqual({ value: 150000, raw: 150000, basis: "views" });
    expect(pickShortsViews(150000, undefined).basis).toBe("views");
  });
  it("engaged 0 es un dato (no cae a views)", () => {
    expect(pickShortsViews(10, 0)).toEqual({ value: 0, raw: 10, basis: "engaged" });
  });
  it("sin ningún dato -> null, nunca cero", () => {
    expect(pickShortsViews(null, null)).toEqual({ value: null, raw: null, basis: null });
  });
});

describe("sumByContentType (columnas por nombre)", () => {
  const H = (...n) => n.map((name) => ({ name }));
  const rows = [["shorts", 1000, 600, 50], ["videoOnDemand", 300, 200, 900], ["liveStream", 5, 4, 30]];
  it("suma Shorts por la columna pedida", () => {
    const h = H("creatorContentType", "views", "engagedViews", "estimatedMinutesWatched");
    expect(sumByContentType(h, rows, "views")).toBe(1000);
    expect(sumByContentType(h, rows, "engagedViews")).toBe(600);
    expect(sumByContentType(h, rows, "estimatedMinutesWatched", false)).toBe(930);
  });
  it("columnas en otro orden dan lo mismo", () => {
    const h = H("engagedViews", "creatorContentType", "estimatedMinutesWatched", "views");
    const r = rows.map(([t, v, e, m]) => [e, t, m, v]);
    expect(sumByContentType(h, r, "engagedViews")).toBe(600);
    expect(sumByContentType(h, r, "views")).toBe(1000);
  });
  it("métrica ausente -> null (respaldo sin engagedViews)", () => {
    expect(sumByContentType(H("creatorContentType", "views"), [["shorts", 10]], "engagedViews")).toBe(null);
  });
  it("la base engaged entra al avance con la clave de siempre", () => {
    const p = pickShortsViews(sumByContentType(H("creatorContentType", "views", "engagedViews"), [["SHORTS", 3000, 1800]], "views"),
      sumByContentType(H("creatorContentType", "views", "engagedViews"), [["SHORTS", 3000, 1800]], "engagedViews"));
    const r = evaluateRequirement(YPP_TIERS.full.either[0], { shorts_views_90d: p.value }, [], { nowMs: Date.parse("2026-09-14T12:00:00Z"), deadline: "2026-12-31" });
    expect(r.cur).toBe(1800);
  });
});

const DAY = 86400000;
const NOW = Date.parse("2026-09-14T12:00:00Z");
const d = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString().slice(0, 10);
const opts = { nowMs: NOW, deadline: "2026-12-31" };

describe("evaluateRequirement", () => {
  it("dato ausente es sin_dato, nunca cero", () => {
    const r = evaluateRequirement({ key: "shorts_views_90d", label: "x", target: 10000000, kind: "rolling", window: 90 }, {}, [], opts);
    expect(r.status).toBe("sin_dato");
    expect(r.cur).toBe(null);
    expect(r.pct).toBe(null);
  });
  it("ventana móvil: ritmo real = cur/ventana contra target/ventana", () => {
    const r = evaluateRequirement({ key: "shorts_views_90d", label: "x", target: 9000000, kind: "rolling", window: 90 }, { shorts_views_90d: 180000 }, [], opts);
    expect(r.per_day_actual).toBe(2000);
    expect(r.per_day_needed).toBe(100000);
    expect(r.status).toBe("improbable");
  });
  it("ventana móvil usa el ritmo de 28 días cuando existe", () => {
    const req = { key: "shorts_views_90d", label: "x", target: 9000000, kind: "rolling", window: 90, pace_key: "shorts_views_per_day_28d" };
    const r = evaluateRequirement(req, { shorts_views_90d: 60000, shorts_views_per_day_28d: 2100 }, [], opts);
    expect(r.per_day_actual).toBe(2100);
    expect(r.pace_source).toBe("28d");
    const r2 = evaluateRequirement(req, { shorts_views_90d: 90000 }, [], opts);
    expect(r2.per_day_actual).toBe(1000);
    expect(r2.pace_source).toBe("ventana");
  });
  it("stock con ritmo suficiente queda en camino", () => {
    const hist = [{ date: d(10), subs: 100 }, { date: d(0), subs: 300 }];
    const r = evaluateRequirement({ key: "subs", label: "s", target: 1000, kind: "stock" }, { subs: 300 }, hist, opts);
    expect(r.per_day_actual).toBe(20);
    expect(r.status).toBe("en_camino");
  });
  it("stock sin tramo suficiente de historia -> midiendo", () => {
    const hist = [{ date: d(1), subs: 100 }, { date: d(0), subs: 120 }];
    const r = evaluateRequirement({ key: "subs", label: "s", target: 1000, kind: "stock" }, { subs: 120 }, hist, opts);
    expect(r.status).toBe("midiendo");
  });
  it("cumplido", () => {
    const r = evaluateRequirement({ key: "subs", label: "s", target: 500, kind: "stock" }, { subs: 700 }, [], opts);
    expect(r.status).toBe("cumplido");
  });
});

describe("stockPace", () => {
  it("ignora snapshots sin dato", () => {
    const hist = [{ date: d(9), subs: null }, { date: d(8), subs: 50 }, { date: d(0), subs: 90 }];
    expect(stockPace(hist, "subs", NOW)).toBe(5);
  });
});

describe("evaluateTier / evaluateYpp", () => {
  it("elige la mejor opción del 'either' (basta una)", () => {
    const snap = { subs: 1200, shorts_views_90d: 100, watch_hours_365d: 5000, uploads_90d: 10 };
    const t = evaluateTier(YPP_TIERS.full, snap, [], opts);
    expect(t.best_option).toBe("watch_hours_365d");
    expect(t.status).toBe("cumplido");
  });
  it("improbable manda sobre sin dato", () => {
    expect(worstStatus(["sin_dato", "improbable", "en_camino"])).toBe("improbable");
    expect(worstStatus(["sin_dato", "en_camino"])).toBe("sin_dato");
  });
  it("próximo hito es el nivel intermedio mientras no se cumpla", () => {
    const y = evaluateYpp({ subs: 56, shorts_views_90d: 200000, uploads_90d: 50 }, [], opts);
    expect(y.next_milestone).toBe("expanded");
    expect(y.feasibility).toBe("improbable");
    expect(y.missing).toContain("watch_hours_365d");
  });
});
