import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { etiquetasOddly, unirTags } from "../pipeline/lib/oddly_tags.mjs";
import { hashtagsFor } from "../pipeline/lib/distribute.mjs";

// T-016: Oddly Loop se posiciona en datos curiosos de animales; satisfying es el segundo tema.
// Antes todo salia con #ASMR, tambien los animales narrados.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("etiquetasOddly", () => {
  it("animales y tendencias: datos de animales, sin #asmr", () => {
    for (const n of ["animales_tiernos", "tendencia_global"]) {
      const e = etiquetasOddly(n, "un_hecho");
      expect(e.hashtags).toBe("#Shorts #animalfacts #animals");
      expect(e.tags).toEqual(["shorts", "animal facts", "animals", "did you know"]);
      expect(e.hashtags.toLowerCase()).not.toContain("asmr");
    }
  });

  it("satisfying puro lleva #asmr; satisfying narrado no", () => {
    expect(etiquetasOddly("satisfying", "puro").hashtags).toBe("#Shorts #satisfying #oddlysatisfying #asmr");
    expect(etiquetasOddly("satisfying", "narrado").hashtags).toBe("#Shorts #satisfying #oddlysatisfying");
  });

  it("naturaleza relax y nicho desconocido", () => {
    expect(etiquetasOddly("naturaleza_relax").hashtags).toBe("#Shorts #nature #relaxing");
    expect(etiquetasOddly("graciosos")).toEqual({ hashtags: "#Shorts", tags: ["shorts"] });
    expect(etiquetasOddly(undefined).hashtags).toBe("#Shorts");
  });

  it("el nombre interno del nicho nunca llega como tag", () => {
    expect(etiquetasOddly("tendencia_global").tags).not.toContain("tendencia_global");
  });
});

describe("unirTags", () => {
  it("nicho primero, sin repetir (sin importar mayusculas) y como maximo 30", () => {
    const previos = ["Animals", "otters", ...Array.from({ length: 40 }, (_, i) => `t${i}`)];
    const t = unirTags(etiquetasOddly("animales_tiernos").tags, previos);
    expect(t.slice(0, 4)).toEqual(["shorts", "animal facts", "animals", "did you know"]);
    expect(t.filter((x) => x.toLowerCase() === "animals")).toHaveLength(1);
    expect(t.length).toBeLessThanOrEqual(30);
  });
  it("aguanta tags previos que no son lista", () => {
    expect(unirTags(["shorts"], null)).toEqual(["shorts"]);
  });
});

describe("cableado", () => {
  it("produce_oddly.yml ya no fija #ASMR y usa etiquetasOddly", () => {
    const wf = fs.readFileSync(path.join(RAIZ, ".github", "workflows", "produce_oddly.yml"), "utf8");
    expect(wf).not.toContain("#ASMR");
    expect(wf).toContain("etiquetasOddly(process.env.NICHE,process.env.VARIANT)");
  });
  it("los clippers sacan los tags de etiquetasOddly (ni el nicho literal ni 'funny')", () => {
    const clippers = fs.readdirSync(path.join(RAIZ, "pipeline")).filter((f) => /^clip_.*_short\.mjs$/.test(f));
    for (const f of clippers) {
      const src = fs.readFileSync(path.join(RAIZ, "pipeline", f), "utf8");
      expect(src, f).toMatch(/tags: (unirTags\()?etiquetasOddly\(niche\)/);
      expect(src, f).not.toMatch(/tags: \[[^\]]*\bniche\b/);
      expect(src, f).not.toMatch(/"funny"\]/);
    }
  });
  it("la marca del canal habla de datos de animales primero", () => {
    const c = JSON.parse(fs.readFileSync(path.join(RAIZ, "channel", "auto2", "branding", "channel.json"), "utf8"));
    expect(c.description.startsWith("Oddly Loop: one curious animal fact per Short, asked as a question.")).toBe(true);
    expect(c.keywords).toContain("animal facts");
    expect(c.keywords).toContain("did you know");
    expect(c.keywords.indexOf("animal facts")).toBeLessThan(c.keywords.indexOf("oddly satisfying"));
    expect(c.keywords.length).toBeLessThanOrEqual(500);
  });
  it("la difusion no pone #asmr a los animales (aunque su etiqueta diga ASMR)", () => {
    const h = hashtagsFor({ niche_label: "Animales tiernos / ASMR" }, "auto2");
    expect(h).toMatch(/#animals/);
    expect(h).not.toMatch(/#asmr/);
    expect(hashtagsFor({ niche_label: "Satisfying / ASMR" }, "auto2")).toMatch(/#asmr/);
  });
});
