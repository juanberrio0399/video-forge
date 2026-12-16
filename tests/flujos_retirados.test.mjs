import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Por que existe: los flujos "Clipear short" se retiraron (la puerta de compliance no deja pasar un
// clip suelto). Un boton o un `gh workflow run` que apunte a un flujo que ya no esta falla en
// silencio para quien lo toca; esta prueba lo avisa antes de mezclar.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FLUJOS = path.join(RAIZ, ".github", "workflows");

const RETIRADOS = ["clip_archive_cc", "clip_nasa", "clip_pd", "clip_pexels", "clip_pixabay", "clip_wikimedia"];
// Los archivos retirados (y esta prueba) no cuentan como "archivos que se quedan".
const EXCLUIDOS = new Set([
  "tests/flujos_retirados.test.mjs",
  ...RETIRADOS.flatMap((r) => [`.github/workflows/${r}.yml`, `pipeline/${r}_short.mjs`]),
]);

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) {
      const saltar = ["node_modules", "clipper"].includes(e.name) || (e.name.startsWith(".") && e.name !== ".github");
      return saltar ? [] : archivos(ruta);
    }
    return /\.(ya?ml|m?js|json|md|toml|sh|py|html)$/.test(e.name) ? [ruta] : [];
  });
}

const vigentes = archivos(RAIZ)
  .map((ruta) => ({ rel: path.relative(RAIZ, ruta).split(path.sep).join("/"), ruta }))
  .filter((a) => !EXCLUIDOS.has(a.rel))
  .map((a) => ({ rel: a.rel, texto: fs.readFileSync(a.ruta, "utf8") }));

describe("los flujos retirados no dejan referencias vivas", () => {
  it("cada flujo que la Mini App puede disparar existe", () => {
    const bot = fs.readFileSync(path.join(RAIZ, "bot", "src", "index.js"), "utf8");
    const lista = bot.match(/const APP_WORKFLOWS = new Set\(\[([\s\S]*?)\]\)/);
    expect(lista).not.toBeNull();
    const nombres = [...lista[1].matchAll(/"([\w-]+\.yml)"/g)].map((m) => m[1]);
    expect(nombres.length).toBeGreaterThan(0);
    expect(nombres.filter((n) => !fs.existsSync(path.join(FLUJOS, n)))).toEqual([]);
  });

  it("cada clip_*.yml nombrado en el bot o en los workflows existe", () => {
    const faltan = vigentes
      .filter((a) => a.rel.startsWith("bot/src/") || a.rel.startsWith(".github/workflows/"))
      .flatMap((a) => [...a.texto.matchAll(/\bclip_\w+\.yml\b/g)].map((m) => ({ donde: a.rel, flujo: m[0] })))
      .filter((r) => !fs.existsSync(path.join(FLUJOS, r.flujo)));
    expect(faltan).toEqual([]);
  });

  it("ningun archivo que se queda nombra un flujo o script retirado", () => {
    const vivas = vigentes.flatMap((a) =>
      RETIRADOS.flatMap((r) => [`${r}.yml`, `${r}_short.mjs`])
        .filter((nombre) => a.texto.includes(nombre))
        .map((nombre) => `${a.rel}: ${nombre}`),
    );
    expect(vivas).toEqual([]);
  });
});
