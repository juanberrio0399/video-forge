// clips_merge.mjs — mezcla la memoria de clips de ESTA corrida con la que hay en R2 (Oddly Loop).
//   node pipeline/clips_merge.mjs <local.json> <remoto.json> <salida.json>
// Uso en produce_oddly.yml: se baja la remota justo antes del put y se mezcla con la local, así dos
// corridas a la vez no se pisan (lo peor que puede pasar es repetir un clip). Tolerante: un archivo
// faltante o roto cuenta como memoria vacía. Solo trabaja con fuente:id y fecha; nunca imprime URLs.
import fs from "node:fs";
import { leerUsados, unir } from "./lib/clips_usados.mjs";

const [local, remoto, salida] = process.argv.slice(2);
if (!local || !remoto || !salida) {
  console.error("Uso: node pipeline/clips_merge.mjs <local.json> <remoto.json> <salida.json>");
  process.exit(2);
}
const leer = (f) => { try { return leerUsados(fs.readFileSync(f, "utf8")); } catch { return {}; } };
const mezcla = unir(leer(remoto), leer(local));
fs.writeFileSync(salida, JSON.stringify(mezcla));
console.log(`memoria de clips: ${Object.keys(mezcla).length} claves`);
