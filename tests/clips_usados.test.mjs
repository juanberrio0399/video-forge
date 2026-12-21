import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claveClip, leerUsados, elegir, registrar, unir, MAX_USADOS } from "../pipeline/lib/clips_usados.mjs";
import { keepStock, keepFootage, FOOTAGE_BAD } from "../pipeline/footage_filter.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const c = (id, text = `https://www.pexels.com/video/soap-cutting-${id}/`, source = "pexels") => ({ id, text, source, url: `u${id}`, license: source });

describe("clave y lectura tolerante de la memoria", () => {
  it("la clave es fuente:id", () => {
    expect(claveClip("pexels", 123)).toBe("pexels:123");
    expect(claveClip("Pixabay", "9")).toBe("pixabay:9");
  });
  it("vacío, roto o con otra forma -> memoria vacía (no revienta)", () => {
    expect(leerUsados("")).toEqual({});
    expect(leerUsados("{roto")).toEqual({});
    expect(leerUsados("[]")).toEqual({});
    expect(leerUsados(null)).toEqual({});
    expect(leerUsados(undefined)).toEqual({});
    expect(leerUsados('{"pexels:1":"no es fecha","sin_dos_puntos":"2026-11-01T00:00:00Z"}')).toEqual({});
  });
  it("lee una memoria buena", () => {
    expect(leerUsados('{"pexels:1":"2026-11-01T00:00:00.000Z"}')).toEqual({ "pexels:1": "2026-11-01T00:00:00.000Z" });
  });
});

describe("elegir no repite clips", () => {
  it("un clip usado en otro video no vuelve a salir", () => {
    const usados = { "pexels:1": "2026-11-01T00:00:00Z", "pexels:2": "2026-11-02T00:00:00Z" };
    for (let i = 0; i < 20; i++) {
      const r = elegir([c(1), c(2), c(3)], usados, new Set(), "soap cutting");
      expect(r.elegido.id).toBe(3);
      expect(r.reusado).toBe(false);
    }
  });
  it("tampoco se repite dentro del mismo video", () => {
    const ya = new Set();
    const elegidos = [];
    for (let i = 0; i < 3; i++) {
      const r = elegir([c(1), c(2), c(3)], {}, ya, "soap cutting");
      ya.add(claveClip(r.elegido.source, r.elegido.id));
      elegidos.push(r.elegido.id);
    }
    expect(new Set(elegidos).size).toBe(3);
  });
  it("con todo usado reusa el más viejo y no falla", () => {
    const usados = { "pexels:1": "2026-11-05T00:00:00Z", "pexels:2": "2026-10-01T00:00:00Z", "pexels:3": "2026-11-09T00:00:00Z" };
    const r = elegir([c(1), c(2), c(3)], usados, new Set(), "soap cutting");
    expect(r.elegido.id).toBe(2);
    expect(r.elegido.reusado).toBe(true);
    expect(r.reusado).toBe(true);
  });
  it("al reusar evita, si puede, el que ya va en este video", () => {
    const usados = { "pexels:1": "2026-10-01T00:00:00Z", "pexels:2": "2026-11-01T00:00:00Z" };
    const r = elegir([c(1), c(2)], usados, new Set(["pexels:1"]), "soap cutting");
    expect(r.elegido.id).toBe(2);
  });
  it("sin reuso permitido devuelve null para pedir otra página", () => {
    const r = elegir([c(1)], { "pexels:1": "2026-10-01T00:00:00Z" }, new Set(), "soap cutting", { permitirReuso: false });
    expect(r.elegido).toBeNull();
  });
  it("sin candidatos devuelve null sin excepción", () => {
    expect(elegir([], {}, new Set(), "x").elegido).toBeNull();
    expect(elegir(null, "{roto", null, "x").elegido).toBeNull();
  });
  it("rechaza footage malo y lo cuenta", () => {
    const malo = c(7, "https://www.pexels.com/video/press-conference-microphones-7/");
    const r = elegir([malo, c(8)], {}, new Set(), "soap cutting");
    expect(r.elegido.id).toBe(8);
    expect(r.rechazados).toBe(1);
  });
  it("si solo hay footage malo no lo usa", () => {
    const malo = c(7, "news anchor press conference");
    expect(elegir([malo], {}, new Set(), "soap cutting").elegido).toBeNull();
  });
  it("pone primero los que traen palabras de la consulta", () => {
    const fuera = c(1, "https://www.pexels.com/video/woman-walking-street-1/");
    const tema = c(2, "https://www.pexels.com/video/hands-cutting-soap-bar-2/");
    for (let i = 0; i < 10; i++) expect(elegir([fuera, tema], {}, new Set(), "soap cutting").elegido.id).toBe(2);
  });
});

describe("elegir con minAfinidad (nuevo y del tema primero)", () => {
  const fuera = c(1, "https://www.pexels.com/video/woman-walking-street-1/");
  const tema = c(2, "https://www.pexels.com/video/hands-cutting-soap-bar-2/");
  it("con minAfinidad 1 ignora un nuevo fuera de tema", () => {
    expect(elegir([fuera], {}, new Set(), "soap cutting", { permitirReuso: false, minAfinidad: 1 }).elegido).toBeNull();
  });
  it("con minAfinidad 1 elige el del tema aunque haya otro nuevo", () => {
    for (let i = 0; i < 10; i++) expect(elegir([fuera, tema], {}, new Set(), "soap cutting", { minAfinidad: 1 }).elegido.id).toBe(2);
  });
  it("con minAfinidad 1 no reusa aunque se permita (devuelve null para seguir buscando)", () => {
    const r = elegir([tema], { "pexels:2": "2026-11-01T00:00:00Z" }, new Set(), "soap cutting", { minAfinidad: 1 });
    expect(r.elegido).toBeNull();
    expect(r.reusado).toBe(false);
  });
  it("con minAfinidad 0 el fuera de tema sirve de respaldo", () => {
    expect(elegir([fuera], {}, new Set(), "soap cutting", { minAfinidad: 0 }).elegido.id).toBe(1);
  });
});

describe("registrar y unir", () => {
  it("registrar guarda la fecha y no muta la entrada", () => {
    const a = {};
    const b = registrar(a, ["pexels:1", "pixabay:2"], "2026-11-29T00:00:00.000Z");
    expect(a).toEqual({});
    expect(b).toEqual({ "pexels:1": "2026-11-29T00:00:00.000Z", "pixabay:2": "2026-11-29T00:00:00.000Z" });
  });
  it(`registrar guarda máximo ${MAX_USADOS} y descarta las más viejas`, () => {
    const base = {};
    for (let i = 0; i < MAX_USADOS; i++) base[`pexels:${i}`] = new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString();
    const r = registrar(base, ["pexels:nuevo"], "2026-12-01T00:00:00.000Z");
    expect(Object.keys(r)).toHaveLength(MAX_USADOS);
    expect(r["pexels:nuevo"]).toBeDefined();
    expect(r["pexels:0"]).toBeUndefined();
  });
  it("unir no pierde claves y deja la fecha más reciente", () => {
    const a = { "pexels:1": "2026-11-01T00:00:00.000Z", "pexels:2": "2026-11-05T00:00:00.000Z" };
    const b = { "pexels:2": "2026-11-03T00:00:00.000Z", "pixabay:9": "2026-11-04T00:00:00.000Z" };
    const u = unir(a, b);
    expect(Object.keys(u).sort()).toEqual(["pexels:1", "pexels:2", "pixabay:9"]);
    expect(u["pexels:2"]).toBe("2026-11-05T00:00:00.000Z");
    expect(unir("{roto", b)).toEqual(b);
  });
});

describe("keepStock: filtro de footage según la consulta", () => {
  const seed = JSON.parse(fs.readFileSync(path.join(RAIZ, "channel/auto2/sources.seed.json"), "utf8"));
  const consultas = Object.values(seed.niches || {}).flatMap((n) => n.queries || []);
  it("hay consultas que revisar", () => expect(consultas.length).toBeGreaterThan(20));
  it("ninguna consulta del canal se rechaza a sí misma", () => {
    const rechazadas = consultas.filter((q) => !keepStock(q, q));
    expect(rechazadas).toEqual([]);
  });
  it("y tampoco con el slug de Pexels de esa consulta", () => {
    const rechazadas = consultas.filter((q) => !keepStock(`https://www.pexels.com/video/${q.replace(/ /g, "-")}-123456/`, q));
    expect(rechazadas).toEqual([]);
  });
  it("las consultas que FOOTAGE_BAD tumbaría tal cual sí pasan con keepStock", () => {
    for (const q of ["hydraulic press crushing", "pressure washing dirty", "laboratory experiment"]) {
      expect(FOOTAGE_BAD.test(q)).toBe(true);
      expect(keepStock(q, q)).toBe(true);
    }
  });
  it('"press conference" sí se rechaza con otra consulta', () => {
    expect(keepStock("https://www.pexels.com/video/press-conference-123/", "soap cutting")).toBe(false);
    expect(keepStock("press conference", "hydraulic press crushing")).toBe(false); // "conference" sigue
  });
  it("palabras repetidas de la consulta salen todas", () => {
    expect(keepStock("press press machine", "hydraulic press")).toBe(true);
  });
  it("keepFootage no cambió", () => {
    expect(keepFootage("hydraulic press crushing", [])).toBe(false);
    expect(keepFootage("galaxy flythrough", ["galaxy"])).toBe(true);
    expect(keepFootage("galaxy flythrough", ["nebula"])).toBe(false);
  });
});
