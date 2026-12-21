import { describe, it, expect } from "vitest";
import { partirSubtitulo, subtituloFiltro } from "../pipeline/lib/subtitulo.mjs";

describe("partirSubtitulo", () => {
  it("parte por palabras sin pasar el ancho y no deja saltos de línea dentro", () => {
    const L = partirSubtitulo("Ordinary sand needs moisture to hold its shape.", 22);
    expect(L).toEqual(["Ordinary sand needs", "moisture to hold its", "shape."]);
    for (const l of L) { expect(l.length).toBeLessThanOrEqual(22); expect(l).not.toMatch(/[\r\n]/); }
  });

  it("recorta a 3 líneas si no cabe", () => {
    expect(partirSubtitulo("a ".repeat(60), 10)).toHaveLength(3);
  });
});

describe("subtituloFiltro", () => {
  it("un drawtext por línea, cada una más abajo y sin saltos de línea en el filtro", () => {
    const f = subtituloFiltro({ textfiles: ["w/s0.txt", "w/s1.txt", "w/s2.txt"], font: "/f.ttf", vertical: true });
    expect(f.startsWith(",drawtext=")).toBe(true);
    expect(f.match(/drawtext=/g)).toHaveLength(3);
    expect(f).toContain("textfile='w/s2.txt'");
    expect(f).toContain("y=h-460+0*(text_h+16)");
    expect(f).toContain("y=h-460+2*(text_h+16)");
    expect(f).not.toContain("\n");
  });

  it("espera a la tarjeta de gancho en cada línea y usa el tamaño horizontal en 16:9", () => {
    const f = subtituloFiltro({ textfiles: ["a", "b"], font: "/f.ttf", vertical: false, wait: 2.5 });
    expect(f.match(/enable='gte\(t\\,2\.5\)'/g)).toHaveLength(2);
    expect(f).toContain("fontsize=40");
    expect(f).toContain("y=h-180+1*(text_h+16)");
  });
});
