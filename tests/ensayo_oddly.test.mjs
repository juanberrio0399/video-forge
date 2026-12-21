import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Por que existe: produce_oddly.yml tiene la entrada `ensayo` (yes = corrida sin efectos: no sube a
// YouTube, no escribe en R2, no manda Telegram, no programa). Si alguien agrega un paso que publica o
// escribe y se olvida de mirar `ensayo`, un ensayo dejaria de ser seguro sin que nadie lo note.

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
const yml = leer(".github/workflows/produce_oddly.yml");

// Pasos del job: cada uno empieza con "      - " (6 espacios).
const pasos = yml.split(/\n(?=      - )/).filter((p) => p.startsWith("      - "));

// Todo lo que sale de la corrida: subir, programar, escribir en R2/KV, avisar, abrir/mover cosas en GitHub.
const ESCRIBE = /r2 object (put|delete)|r2 bucket|kv (key|bulk) (put|delete)|youtube_upload\.mjs|youtube_schedule\.mjs|notify_telegram\.sh|gh (issue|pr|release|workflow|api)\b|git push/;

describe("produce_oddly: la entrada ensayo", () => {
  it("existe, con 'no' por defecto, y llega al entorno del job", () => {
    expect(yml).toMatch(/ensayo:\n\s+description:[^\n]*\n\s+default: "no"/);
    expect(yml).toContain("ENSAYO: ${{ github.event.inputs.ensayo || 'no' }}");
  });

  it("todo paso que publica o escribe fuera mira ensayo (en su if) o lo hace el script por dentro", () => {
    const sinGuarda = [];
    for (const p of pasos) {
      if (!ESCRIBE.test(p)) continue;
      const nombre = (p.match(/name: ([^\n]*)/) || [])[1] || p.slice(0, 40);
      const ifLinea = (p.match(/\n\s+if: ([^\n]*)/) || [])[1] || "";
      const guardaPaso = /ENSAYO != 'yes'/.test(ifLinea);
      // Los avisos de Telegram dentro de pasos que siguen corriendo en un ensayo los frena el propio script.
      const soloAvisa = !/r2 object (put|delete)|r2 bucket|kv (key|bulk)|youtube_upload\.mjs|youtube_schedule\.mjs|gh (issue|pr|release|workflow|api)\b|git push/.test(p);
      if (!guardaPaso && !soloAvisa) sinGuarda.push(nombre);
    }
    expect(sinGuarda).toEqual([]);
  });

  it("los scripts que publican o avisan se paran solos con ENSAYO=yes", () => {
    for (const r of ["pipeline/notify_telegram.sh", "pipeline/youtube_upload.mjs", "pipeline/youtube_schedule.mjs"]) {
      expect(leer(r), r).toMatch(/ENSAYO/);
    }
    expect(leer("pipeline/notify_telegram.sh")).toMatch(/ENSAYO:-no\}" = "yes"[\s\S]*exit 0/);
  });

  it("el paso de ensayo deja el artefacto con retencion de 3 dias", () => {
    expect(yml).toMatch(/oddly-ensayo[\s\S]*retention-days: 3/);
  });
});
