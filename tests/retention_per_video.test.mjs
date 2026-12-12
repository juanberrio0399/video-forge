import { describe, it, expect } from "vitest";
import { parsePerVideoRows, retentionIndex, fetchPerVideoAll, onlyInventoryShorts, PER_VIDEO_FULL } from "../pipeline/lib/retention_calc.mjs";

// Página falsa de la API: n filas desde `from`, con o sin engagedViews.
function fakePage(from, n, withEngaged = true) {
  const cols = withEngaged ? ["video", "views", "engagedViews", "averageViewDuration", "averageViewPercentage"] : ["video", "views", "averageViewDuration", "averageViewPercentage"];
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(withEngaged ? [`v${from + i}`, 100, 60, 20, 50] : [`v${from + i}`, 100, 20, 50]);
  return { ok: true, status: 200, json: { columnHeaders: cols.map((name) => ({ name })), rows } };
}

describe("fetchPerVideoAll (paginación y respaldos, sin red)", () => {
  it("pagina hasta la primera página incompleta", async () => {
    const calls = [];
    const getPage = async (m, f, start) => { calls.push(start); return start < 401 ? fakePage(start, 200) : fakePage(start, 37); };
    const r = await fetchPerVideoAll(getPage, { page: 200, maxRows: 1000 });
    expect(calls).toEqual([1, 201, 401]);
    expect(r.rows.length).toBe(437);
    expect(r.availability).toEqual({ per_video: true, engaged_views: true, shorts_filter: true });
  });

  it("corta en la primera página vacía", async () => {
    const calls = [];
    const getPage = async (m, f, start) => { calls.push(start); return start === 1 ? fakePage(1, 200) : fakePage(start, 0); };
    const r = await fetchPerVideoAll(getPage, { page: 200, maxRows: 1000 });
    expect(calls).toEqual([1, 201]);
    expect(r.rows.length).toBe(200);
  });

  it("respeta el tope de 1.000 filas", async () => {
    const calls = [];
    const getPage = async (m, f, start) => { calls.push(start); return fakePage(start, 200); };
    const r = await fetchPerVideoAll(getPage, { page: 200, maxRows: 1000 });
    expect(calls).toEqual([1, 201, 401, 601, 801]);
    expect(r.rows.length).toBe(1000);
  });

  it("engagedViews da 400 -> repite sin la métrica", async () => {
    const getPage = async (m) => (m === PER_VIDEO_FULL ? { ok: false, status: 400 } : fakePage(1, 3, false));
    const r = await fetchPerVideoAll(getPage);
    expect(r.availability).toEqual({ per_video: true, engaged_views: false, shorts_filter: true });
    expect(r.rows[0].engaged_views).toBe(null);
  });

  it("filtro de Shorts da 400 -> repite sin filtro", async () => {
    const getPage = async (m, withFilter) => (withFilter ? { ok: false, status: 400 } : fakePage(1, 2));
    const r = await fetchPerVideoAll(getPage);
    expect(r.availability).toEqual({ per_video: true, engaged_views: true, shorts_filter: false });
  });

  it("403 no se reintenta y deja per_video vacío", async () => {
    let n = 0;
    const r = await fetchPerVideoAll(async () => { n++; return { ok: false, status: 403 }; });
    expect(n).toBe(1);
    expect(r.rows).toEqual([]);
    expect(r.availability.per_video).toBe(false);
  });

  it("sin filtro: solo quedan los Shorts del inventario del canal", () => {
    const rows = [{ video_id: "s" }, { video_id: "l" }, { video_id: "x" }];
    const inv = [{ video_id: "s", seconds: 45 }, { video_id: "l", seconds: 600 }];
    expect(onlyInventoryShorts(rows, inv)).toEqual([{ video_id: "s" }]);
  });
});

const H = (...names) => names.map((name) => ({ name }));

describe("parsePerVideoRows (columnas por nombre)", () => {
  it("lee las columnas en el orden de la API", () => {
    const out = parsePerVideoRows(
      H("video", "views", "engagedViews", "averageViewDuration", "averageViewPercentage"),
      [["a1", 1000, 640, 21.37, 72.44]],
    );
    expect(out).toEqual([{ video_id: "a1", views: 1000, engaged_views: 640, avg_view_sec: 21.4, avg_view_pct: 72.4 }]);
  });

  it("columnas en OTRO orden dan el mismo resultado", () => {
    const out = parsePerVideoRows(
      H("averageViewPercentage", "video", "averageViewDuration", "engagedViews", "views"),
      [[72.44, "a1", 21.37, 640, 1000]],
    );
    expect(out[0]).toEqual({ video_id: "a1", views: 1000, engaged_views: 640, avg_view_sec: 21.4, avg_view_pct: 72.4 });
  });

  it("sin engagedViews (respaldo) -> engaged_views null", () => {
    const out = parsePerVideoRows(H("video", "views", "averageViewDuration", "averageViewPercentage"), [["b", 50, 10, 40]]);
    expect(out[0].engaged_views).toBe(null);
    expect(out[0].avg_view_pct).toBe(40);
  });

  it("falta una métrica obligatoria -> null (no se adivina)", () => {
    expect(parsePerVideoRows(H("video", "views", "averageViewDuration"), [["b", 50, 10]])).toBe(null);
    expect(parsePerVideoRows(H("views", "averageViewDuration", "averageViewPercentage"), [[50, 10, 40]])).toBe(null);
    expect(parsePerVideoRows(undefined, [])).toBe(null);
  });

  it("filas vacías o ausentes -> lista vacía", () => {
    const h = H("video", "views", "averageViewDuration", "averageViewPercentage");
    expect(parsePerVideoRows(h, [])).toEqual([]);
    expect(parsePerVideoRows(h, undefined)).toEqual([]);
  });

  it("filas basura se saltan y valores no numéricos quedan null", () => {
    const h = H("video", "views", "averageViewDuration", "averageViewPercentage");
    const out = parsePerVideoRows(h, [null, "x", ["", 1, 2, 3], ["c", "n/a", 5, 30]]);
    expect(out).toEqual([{ video_id: "c", views: null, engaged_views: null, avg_view_sec: 5, avg_view_pct: 30 }]);
  });
});

describe("retentionIndex (une curvas y métricas por video)", () => {
  it("sin per_video es el mismo índice de antes", () => {
    const ret = { videos: [{ video_id: "a", hook_score: 0.8, early_drop_pct: 10 }] };
    expect(retentionIndex(ret)).toEqual({ a: { video_id: "a", hook_score: 0.8, early_drop_pct: 10 } });
  });

  it("une curva + métricas del mismo video y agrega los que solo tienen métricas", () => {
    const ret = {
      videos: [{ video_id: "a", hook_score: 0.8, early_drop_pct: 10 }],
      per_video: [
        { video_id: "a", views: 900, engaged_views: 500, avg_view_sec: 20, avg_view_pct: 70 },
        { video_id: "b", views: 100, engaged_views: null, avg_view_sec: 8, avg_view_pct: 35 },
      ],
    };
    const idx = retentionIndex(ret);
    expect(idx.a).toMatchObject({ hook_score: 0.8, early_drop_pct: 10, avg_view_pct: 70, engaged_views: 500 });
    expect(idx.b).toEqual({ video_id: "b", views: 100, engaged_views: null, avg_view_sec: 8, avg_view_pct: 35 });
    expect(idx.b.hook_score).toBeUndefined(); // sin curva: no se inventa hook
  });

  it("entrada vacía o inválida -> {}", () => {
    expect(retentionIndex(null)).toEqual({});
    expect(retentionIndex({ videos: "x", per_video: 3 })).toEqual({});
  });
});
