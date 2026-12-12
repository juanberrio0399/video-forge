import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promptBlock, TEMPLATES } from "../pipeline/lib/hook_library.mjs";

// Punta a punta (T-018) con datos FALSOS de los dos canales, sin YouTube ni R2:
// episodes -> video_scores -> hook_library -> experiment_report auto2 (y data-lens aparte).
// Prueba que cada canal se queda con SUS métricas y que la biblioteca/banco solo tocan Oddly.

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const P = (f) => path.join(RAIZ, "pipeline", f);
const DAY = 86400000;
let dir;
const F = (f) => path.join(dir, f);
const W = (f, x) => fs.writeFileSync(F(f), JSON.stringify(x, null, 2));
const R = (f) => JSON.parse(fs.readFileSync(F(f), "utf8"));
const node = (script, ...args) => execFileSync(process.execPath, [P(script), ...args], { cwd: dir, stdio: "pipe" }).toString();

const pub = new Date(Date.now() - 10 * DAY).toISOString();
const short = (id, title, views) => ({ video_id: id, title, seconds: 30, views, likes: Math.round(views / 40), published_at: pub, privacy: "public" });

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "t018-"));
  // Oddly: 6 "Why" que ganan, 10 listas planas, 2 "How" (n chico).
  const od = [];
  for (let i = 0; i < 6; i++) od.push(short(`od_why${i}`, `Why Do Otters ${i}? #Shorts`, 2000));
  for (let i = 0; i < 10; i++) od.push(short(`od_num${i}`, `${10 + i} Cute Animal Facts #Shorts`, 300));
  for (let i = 0; i < 2; i++) od.push(short(`od_how${i}`, `How Do Bees ${i}? #Shorts`, 1000));
  W("inv_od.json", { list: od });
  W("ret_od.json", {
    videos: [{ video_id: "od_why0", hook_score: 0.95, early_drop_pct: 8 }],
    per_video: od.map((v) => ({ video_id: v.video_id, views: v.views, engaged_views: Math.round(v.views * 0.6), avg_view_sec: 20, avg_view_pct: v.title.startsWith("Why") ? 91 : 44 })),
    availability: { per_video: true, engaged_views: true, shorts_filter: true },
  });
  // Data Lens: 6 Shorts iguales (sin outliers) y su propio % visto (33.3).
  const dl = [];
  for (let i = 0; i < 6; i++) dl.push(short(`dl_${i}`, `Data chart ${i}`, 500));
  W("inv_dl.json", { published: dl });
  W("ret_dl.json", { videos: [], per_video: dl.map((v) => ({ video_id: v.video_id, views: 500, engaged_views: 250, avg_view_sec: 10, avg_view_pct: 33.3 })) });
  // Bancos: el de Oddly trae una idea de Data Lens mezclada a propósito (no debe tocarse).
  W("bank_dl.json", [{ id: "dl1", kind: "idea", channel: "data-lens", text: "Gancho medido: number_list — x", state: "BACKLOG", source: "hook_library", priority: 1, bucket: "P3" }]);
  W("bank_od.json", [{ id: "dl_mix", kind: "hook", channel: "data-lens", text: `Gancho medido: number_list — ${TEMPLATES.number_list}`, state: "BACKLOG", source: "hook_library", priority: 4, bucket: "P2" }]);

  node("episodes.mjs", F("inv_od.json"), F("ep_od.json"), "-", F("ret_od.json"));
  node("episodes.mjs", F("inv_dl.json"), F("ep_dl.json"), "-", F("ret_dl.json"));
  node("video_scores.mjs", F("ep_od.json"), F("ret_od.json"), F("sc_od.json"));
  node("video_scores.mjs", F("ep_dl.json"), F("ret_dl.json"), F("sc_dl.json"));
  node("hook_library.mjs", F("ep_od.json"), F("ret_od.json"), F("hook_library.json"));
  node("experiment_report.mjs", "auto2", F("sc_od.json"), F("none.json"), F("none.json"), F("none.json"), F("bank_od.json"), F("rep_od.json"), F("bank_od_new.json"), F("none.json"), F("hook_library.json"));
  node("experiment_report.mjs", "data-lens", F("sc_dl.json"), F("none.json"), F("none.json"), F("none.json"), F("bank_dl.json"), F("rep_dl.json"), F("bank_dl_new.json"), F("none.json"));
}, 120_000);

afterAll(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

describe("cadena retención -> episodios -> score -> biblioteca -> banco (fixtures)", () => {
  it("episodios: cada canal lleva SUS métricas por video", () => {
    const od = R("ep_od.json").episodes, dl = R("ep_dl.json").episodes;
    expect(od.length).toBe(18);
    expect(od.find((e) => e.video_id === "od_why1")).toMatchObject({ avg_view_pct: 91, avg_view_sec: 20, engaged_views: 1200 });
    expect(dl.every((e) => e.avg_view_pct === 33.3 && e.engaged_views === 250)).toBe(true);
    expect(dl.some((e) => e.video_id.startsWith("od_"))).toBe(false);
    expect(od.some((e) => e.avg_view_pct === 33.3)).toBe(false);
  });

  it("scores: llevan los 3 campos y el Why gana SCALE", () => {
    const s = R("sc_od.json").scores;
    const why = s.find((x) => x.video_id === "od_why2");
    expect(why).toMatchObject({ avg_view_pct: 91, engaged_views: 1200, verdict: "SCALE" });
    expect(R("sc_dl.json").scores.every((x) => x.avg_view_pct === 33.3)).toBe(true);
  });

  it("hook_library.json de Oddly con plantillas y estados", () => {
    const lib = R("hook_library.json");
    expect(lib.channel).toBe("auto2");
    expect(lib.n_mature).toBe(18);
    const t = Object.fromEntries(lib.templates.map((x) => [x.template, x]));
    expect(t.why_question.state).toBe("usar");
    expect(t.why_question.avg_view_pct).toBe(91);
    expect(t.number_list.state).toBe("evitar");
    expect(t.how_question.state).toBe("probando");
  });

  it("el bloque del prompt sale NO vacío desde el archivo generado", () => {
    const s = promptBlock(R("hook_library.json"));
    expect(s.length).toBeGreaterThan(0);
    expect(s).toContain(TEMPLATES.why_question);
    expect(s).not.toMatch(/Otters|Bees|Animal Facts/); // ningún título real llega al prompt
  });

  it("banco de Oddly sembrado; la idea de Data Lens mezclada queda intacta", () => {
    const bank = R("bank_od_new.json");
    const before = R("bank_od.json")[0];
    expect(bank.find((i) => i.id === "dl_mix")).toEqual(before);
    expect(bank.some((i) => i.channel === "auto2" && i.source === "hook_library" && i.text.includes("why_question"))).toBe(true);
  });

  it("banco de Data Lens igual byte a byte (sin biblioteca)", () => {
    expect(fs.readFileSync(F("bank_dl_new.json"), "utf8")).toBe(fs.readFileSync(F("bank_dl.json"), "utf8"));
  });
});
