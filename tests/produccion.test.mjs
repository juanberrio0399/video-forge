import { describe, it, expect } from "vitest";
import { clasificar, resumir, mensaje } from "../pipeline/lib/produccion.mjs";

const VIDEO = { conclusion: "success", subida: "success" };
const SIN = (motivo) => ({ conclusion: "success", subida: "skipped", motivo });
const ROJA = { conclusion: "failure", subida: "skipped" };

describe("clasificar", () => {
  it("verde con la subida saltada es 'sin_video' (el caso que nadie veia)", () => {
    expect(clasificar(SIN("x"))).toBe("sin_video");
  });
  it("subida ok es video; roja es fallida; cancelada aparte", () => {
    expect(clasificar(VIDEO)).toBe("video");
    expect(clasificar(ROJA)).toBe("fallida");
    expect(clasificar({ conclusion: "cancelled", subida: null })).toBe("cancelada");
  });
});

describe("resumir", () => {
  it("el dia real del error (30-oct): 2 videos de 24 -> alerta, con el motivo agrupado", () => {
    const corridas = [VIDEO, VIDEO, ...Array(22).fill(SIN("TITULO REPETIDO tras reintentar"))];
    const r = resumir(corridas);
    expect(r).toMatchObject({ corridas: 24, videos: 2, sin_video: 22, fallidas: 0, alerta: true });
    expect(r.motivos).toEqual({ "TITULO REPETIDO tras reintentar": 22 });
  });

  it("dia sano o pocas corridas: sin alerta", () => {
    expect(resumir([VIDEO, VIDEO, VIDEO, SIN("x")]).alerta).toBe(false);   // 3 de 4
    expect(resumir([SIN("x"), SIN("x"), SIN("x")]).alerta).toBe(false);    // menos de 4 corridas
    expect(resumir([]).alerta).toBe(false);
  });

  it("justo la mitad no alerta; menos de la mitad si", () => {
    expect(resumir([VIDEO, VIDEO, SIN("a"), SIN("b")]).alerta).toBe(false);
    expect(resumir([VIDEO, SIN("a"), SIN("b"), ROJA]).alerta).toBe(true);
  });

  it("las canceladas no cuentan como corridas", () => {
    const r = resumir([VIDEO, VIDEO, { conclusion: "cancelled" }, { conclusion: "cancelled" }]);
    expect(r).toMatchObject({ corridas: 2, canceladas: 2 });
  });

  it("sin advertencia el motivo queda registrado como tal", () => {
    expect(resumir([SIN("")]).motivos).toEqual({ "sin motivo registrado": 1 });
  });
});

describe("corridas en tope (la cola ya cubre 2 dias)", () => {
  const TOPE = { conclusion: "success", subida: "skipped", motivo: "", tope: true };

  it("verde en tope es 'en_tope', no 'sin_video'", () => {
    expect(clasificar(TOPE)).toBe("en_tope");
    expect(clasificar({ conclusion: "success", subida: null, tope: true })).toBe("en_tope");
  });

  it("el tope no esconde una falla real ni un video subido", () => {
    expect(clasificar({ conclusion: "failure", subida: "skipped", tope: true })).toBe("fallida");
    expect(clasificar({ conclusion: "success", subida: "success", tope: true })).toBe("video");
    expect(clasificar({ conclusion: "cancelled", subida: null, tope: true })).toBe("cancelada");
  });

  it("20 en tope + 2 videos -> sin alerta y solo 2 corridas", () => {
    const r = resumir([VIDEO, VIDEO, ...Array(20).fill(TOPE)]);
    expect(r).toMatchObject({ corridas: 2, videos: 2, en_tope: 20, sin_video: 0, alerta: false });
    expect(r.motivos).toEqual({});
  });

  it("mezcla de tope y sin video reales: la alerta sale solo por los reales", () => {
    const sana = resumir([VIDEO, VIDEO, SIN("x"), ...Array(10).fill(TOPE)]);
    expect(sana).toMatchObject({ corridas: 3, en_tope: 10, sin_video: 1, alerta: false });
    const mala = resumir([VIDEO, ...Array(4).fill(SIN("TITULO REPETIDO")), ...Array(10).fill(TOPE)]);
    expect(mala).toMatchObject({ corridas: 5, videos: 1, sin_video: 4, en_tope: 10, alerta: true });
    expect(mala.motivos).toEqual({ "TITULO REPETIDO": 4 });
  });

  it("el mensaje dice cuantas en tope como algo normal", () => {
    const m = mensaje(resumir([VIDEO, SIN("a"), SIN("a"), SIN("a"), TOPE, TOPE]));
    expect(m).toContain("solo 1 video(s) en 4 corridas");
    expect(m).toContain("2 en tope (normal");
  });
});

describe("mensaje", () => {
  it("dice cuantos videos, cuantas sin video y por que", () => {
    const m = mensaje(resumir([VIDEO, SIN("TITULO REPETIDO"), SIN("TITULO REPETIDO"), ROJA]));
    expect(m).toContain("solo 1 video(s) en 4 corridas");
    expect(m).toContain("2x TITULO REPETIDO");
    expect(m).toContain("1 fallida(s)");
  });
});
