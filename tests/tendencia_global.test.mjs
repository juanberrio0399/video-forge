import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEMAS } from "../pipeline/trend_topics.mjs";

// T-016: las tendencias de otros paises salen como Short narrado de un dato (produce_oddly
// un_hecho), no como clip suelto resubido. Este test vigila el cableado.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seed = JSON.parse(fs.readFileSync(path.join(RAIZ, "channel", "auto2", "sources.seed.json"), "utf8"));
const wf = fs.readFileSync(path.join(RAIZ, ".github", "workflows", "trend_oddly.yml"), "utf8");

describe("nicho tendencia_global", () => {
  const n = seed.niches.tendencia_global;
  it("existe con queries, fuentes de stock y forma de un_hecho (3-4 beats)", () => {
    expect(n).toBeTruthy();
    expect(n.sources).toEqual(["pexels", "pixabay"]);
    expect(n.short).toMatchObject({ min_beats: 3, max_beats: 4 });
  });
  it("sus queries son las de TEMAS de trend_topics.mjs", () => {
    expect([...n.queries].sort()).toEqual(Object.values(TEMAS).map((t) => t.query).sort());
  });
});

describe("trend_oddly.yml", () => {
  it("dispara produce_oddly con niche=tendencia_global y variant=un_hecho", () => {
    expect(wf).toMatch(/gh workflow run produce_oddly\.yml -f niche=tendencia_global -f variant=un_hecho -f kind=short/);
    expect(wf).toContain('-f idea="$IDEA"');
  });
  it("ya no resube clips sueltos ni depende de HAY_PIXABAY", () => {
    expect(wf).not.toMatch(/gh workflow run "?\$WF/);
    expect(wf).not.toMatch(/clip_p(exels|ixabay)\.yml"? -f/);
    expect(wf).not.toContain("HAY_PIXABAY");
  });
});
