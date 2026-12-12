// hook_library.mjs — runner de la biblioteca de ganchos medida (solo Oddly, T-018).
// Lee los episodios + la retención del canal y escribe la biblioteca. hooks.yml la sube a
// channel/auto2/hook_library.json solo si trae plantillas (nonempty.mjs ... templates).
// Uso: node pipeline/hook_library.mjs <episodes.json> <retention.json> <out.json>
import fs from "node:fs";
import { buildHookLibrary } from "./lib/hook_library.mjs";
import { retentionIndex } from "./lib/retention_calc.mjs";

const [epFile, retFile, outFile = "hook_library.json"] = process.argv.slice(2);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

const episodes = (read(epFile, {}).episodes) || [];
const lib = buildHookLibrary(episodes, retentionIndex(read(retFile, {})), { channel: "auto2" });
fs.writeFileSync(outFile, JSON.stringify(lib, null, 2));
const resumen = lib.templates.map((t) => `${t.template}:${t.state}(n${t.n})`).join(" · ");
console.log(`hook_library: ${lib.n_mature} Shorts maduros · tasa base ${lib.base_hit_rate} · ${resumen || "sin plantillas"} -> ${outFile}`);
