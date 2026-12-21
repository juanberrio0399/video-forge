// oddly_learn.mjs — CLI: imprime el texto de ODDLY_LEARN a partir del scores.json de Oddly
// (channel/auto2/scores.json, bajado por produce_oddly.yml). Recibe UN solo archivo y nunca
// falla: sin archivo, sin patrón real o con JSON roto, imprime vacío (el guion usa el prompt base).
//
// Uso: node pipeline/oddly_learn.mjs auto2_scores.json
import { learnFromFile } from "./lib/oddly_learn.mjs";

const file = process.argv[2];
process.stdout.write(file ? learnFromFile(file) : "");
