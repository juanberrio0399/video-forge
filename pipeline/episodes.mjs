// episodes.mjs — Episodic Memory (Fase 2). Construye un episodio por video desde el inventario del
// canal (el que ya vive en R2) + baseline por-video (mediana de vpd), y escribe episodes.json.
// El workflow lo sube a channel/episodes.json (Data Lens) o channel/auto2/episodes.json (Oddly).
// Uso: node pipeline/episodes.mjs <inventarioR2.json> <salida.json> [niche_map.json|-] [retention.json]
// retention.json (opcional) es el del MISMO canal: aporta % visto, segundos vistos y vistas engaged.
import fs from "node:fs";
import { medianVpd, buildEpisode } from "./lib/episode_calc.mjs";
import { retentionIndex } from "./lib/retention_calc.mjs";
import { anotarVideos } from "./lib/niche_map.mjs";
import { normalizarInventario } from "./lib/inventario.mjs";

const src = process.argv[2];
const out = process.argv[3] || "episodes.json";
let data = {};
try { data = JSON.parse(fs.readFileSync(src, "utf8")); }
catch (e) { console.error("episodes: no pude leer", src, "-", e.message); process.exit(0); }

// Mapa video -> categoria/variante (solo Oddly lo tiene). Sin el, los episodios salen
// igual que antes pero sin variante: el A/B de formato simplemente no mide, no falla.
const mapaF = process.argv[4];
let mapa = {};
if (mapaF && mapaF !== "-") { try { mapa = JSON.parse(fs.readFileSync(mapaF, "utf8")); } catch { mapa = {}; } }
const videos = anotarVideos(normalizarInventario(data), mapa);

// Retención del día anterior (episodios corre 14:00, retención 15:00). Sin archivo -> índice vacío
// y los tres campos nuevos salen en null.
const retF = process.argv[5];
let retIdx = {};
if (retF) { try { retIdx = retentionIndex(JSON.parse(fs.readFileSync(retF, "utf8"))); } catch { retIdx = {}; } }

const now = Date.now();
const medVpd = medianVpd(videos, now);
const episodes = videos.map((v) => buildEpisode(v, medVpd, now, retIdx[v.video_id] || null));
fs.writeFileSync(out, JSON.stringify({ at: new Date(now).toISOString(), median_vpd: medVpd, count: episodes.length, episodes }, null, 2));
const conRet = episodes.filter((e) => e.avg_view_pct != null).length;
console.log(`episodes: ${episodes.length} episodios, mediana vpd ${medVpd}, ${conRet} con % visto -> ${out}`);
