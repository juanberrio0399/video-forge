import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Por que existe: los comandos de ffmpeg/ffprobe se armaban como un texto con rutas y filtros
// pegados y pasaban por la shell (T-037). Una ruta con comillas, & o $ rompia el comando o colaba
// otro, y CodeQL lo marca. Ahora todo va con execFileSync y un arreglo de argumentos
// (shared/ffmpeg.mjs). Este candado evita que vuelva a entrar un execSync con texto.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function archivos(dir, extension) {
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") salida.push(...archivos(p, extension)); }
    else if (extension.test(e.name)) salida.push(p);
  }
  return salida;
}
const rel = (p) => path.relative(RAIZ, p).replace(/\\/g, "/");
const codigo = [
  ...archivos(path.join(RAIZ, "pipeline"), /\.(mjs|cjs|js)$/),
  ...archivos(path.join(RAIZ, "shared"), /\.(mjs|cjs|js)$/),
];
const python = archivos(path.join(RAIZ, "pipeline"), /\.py$/);
// Se leen una sola vez al cargar: dentro de un test, con la suite completa en paralelo, el disco
// lento agotaba el tiempo de 5 s.
const texto = new Map([...codigo, ...python].map((f) => [f, fs.readFileSync(f, "utf8")]));

// Unicas excepciones: archivos que aun usan execSync, con el motivo.
const EXCEPCIONES = {
  // Corre los comandos del proyecto que se esta revisando (npm install / test / lint, ruff...), que
  // salen de lib/ y necesitan la shell. Sin datos externos dentro del texto. Pendiente: ticket aparte.
  "pipeline/radar_implement.mjs": "comandos fijos del proyecto (npm, ruff) elegidos por el motor",
  // Un solo comando constante (npx wrangler ... r2 object get) sin datos externos; en Windows npx
  // es un .cmd y necesita la shell.
  "pipeline/yt_inventory_check.mjs": "comando constante de wrangler, sin datos externos",
};

describe("candado: nada de shell en pipeline/ ni shared/", () => {
  it("hay codigo que revisar", () => {
    expect(codigo.length).toBeGreaterThan(30);
  });

  it("ningun archivo usa shell: true", () => {
    const malos = codigo.filter((f) => /shell\s*:\s*true/.test(texto.get(f))).map(rel);
    expect(malos).toEqual([]);
  });

  it("execSync solo aparece en las excepciones documentadas", () => {
    const usan = codigo.filter((f) => /\bexecSync\b/.test(texto.get(f))).map(rel).sort();
    expect(usan).toEqual(Object.keys(EXCEPCIONES).sort());
  });

  it("las excepciones no arman el comando con plantillas ${...}", () => {
    for (const r of Object.keys(EXCEPCIONES)) {
      const txt = fs.readFileSync(path.join(RAIZ, r), "utf8");
      const llamadas = [...txt.matchAll(/execSync\(\s*`[^`]*`/g)].map((m) => m[0]);
      for (const l of llamadas) expect(l, `${r}: ${l.slice(0, 80)}`).not.toContain("${");
    }
  });

  it("no queda un comando de ffmpeg/ffprobe escrito como texto", () => {
    const malos = codigo.filter((f) => /[`"']\s*(ffmpeg|ffprobe)\s+-/.test(texto.get(f))).map(rel);
    expect(malos).toEqual([]);
  });

  it("los .py de pipeline/ no pasan comandos por la shell", () => {
    expect(python.length).toBeGreaterThan(0);
    const malos = python.filter((f) => /\bos\.(system|popen)\(|shell\s*=\s*True/.test(texto.get(f))).map(rel);
    expect(malos).toEqual([]);
  });

  it("el ayudante compartido existe y no usa shell", () => {
    const txt = fs.readFileSync(path.join(RAIZ, "shared/ffmpeg.mjs"), "utf8");
    expect(txt).toContain("execFileSync");
    expect(txt).not.toMatch(/\bexecSync\b/);
    expect(txt).not.toMatch(/shell\s*:\s*true/);
  });
});
