// demanda_check.mjs — ejecutor AISLADO de last30days para validar demanda (T-066). Corre solo en el PC de Juan.
//
//   DEMANDA_ACTIVA=1 node pipeline/demanda_check.mjs --canal oddly-loop --tema "pulpos que usan herramientas" [--idea-id i1]
//
// Reglas (todas probadas con un lanzador falso en tests/demanda.test.mjs):
//  - APAGADO por defecto: sin DEMANDA_ACTIVA=1 no corre nada.
//  - Entorno virtual propio fuera del repo y de carpetas sincronizadas: <LOCALAPPDATA>/video-forge/last30days (se resuelve al
//    ejecutar; ninguna ruta del PC vive en el repo). Si no existe, avisa y sale con código 0.
//  - Subproceso con spawn SIN shell, argumentos fijos (--no-browser-cookies), solo fuentes sin clave, tiempo
//    límite duro, carpeta de salida propia y entorno mínimo: sin cookies, sin sesión, sin llaves heredadas.
//  - Gasto cero: máximo de corridas por día, caché por canal+tema+día, pausa entre consultas, un solo reintento.
//  - La salida es DATO NO CONFIABLE: pasa por construirResultado (normalizar + limpiar) y se guarda como dato en
//    state/demanda/<canal>.json. Nunca se ejecuta ni se pasa a un agente como instrucción.
//  - Fuentes de pago (TikTok/Instagram con ScrapeCreators, X con XAI): gancho listo y APAGADO. Este código no
//    lee ni escribe claves. TikTok es solo lectura: no hay subida ni programación en ningún punto.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CANAL_BANCO, FUENTES_SIN_CLAVE, canalValido, construirResultado, resultadoValido } from "./lib/demanda.mjs";

export const VERSION_HERRAMIENTA = "fijar-tag-o-commit"; // Juan anota aquí el tag/commit verificado (ver docs/DEMANDA.md)
// SUPUESTO sin confirmar (no se leyó la herramienta): módulo y banderas de salida/fuentes. Se ajustan con la muestra real.
export const MODULO_HERRAMIENTA = "last30days";
export const ARGS_FIJOS = Object.freeze(["--no-browser-cookies", "--emit", "json"]);
export const LIMITES_EJECUCION = Object.freeze({ timeoutMs: 120000, maxBytes: 2 * 1024 * 1024, maxPorDia: 6, pausaMs: 20000, reintentos: 1, maxResultados: 200 });
// Gancho de fuentes de pago: presente pero APAGADO. Activarlo lo decide y lo configura Juan; no hay código que lea claves.
export const FUENTES_PAGO = Object.freeze({
  tiktok_instagram: Object.freeze({ activa: false, requiere: "ScrapeCreators", solo_lectura: true }),
  x: Object.freeze({ activa: false, requiere: "XAI" }),
});
// Única lista blanca del entorno heredado. Nada con KEY, TOKEN, SECRET, AUTH, CT0 ni COOKIE pasa.
const ENTORNO_PERMITIDO = ["SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "LANG"];

export function resolverRaiz(env = process.env, plataforma = process.platform) {
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "video-forge", "last30days");
  if (plataforma !== "win32" && env.HOME) return path.join(env.HOME, ".local", "share", "video-forge", "last30days");
  return null;
}

export function rutaPython(raiz, plataforma = process.platform) {
  return plataforma === "win32" ? path.join(raiz, "venv", "Scripts", "python.exe") : path.join(raiz, "venv", "bin", "python");
}

// Entorno MÍNIMO del subproceso (se arma desde cero, no se hereda).
export function construirEntorno(base = process.env, { raiz, salidaDir, plataforma = process.platform } = {}) {
  const env = {};
  for (const k of ENTORNO_PERMITIDO) if (base[k] != null) env[k] = String(base[k]);
  const binVenv = raiz ? path.join(raiz, "venv", plataforma === "win32" ? "Scripts" : "bin") : "";
  const sistema = plataforma === "win32" ? [base.SYSTEMROOT && path.join(base.SYSTEMROOT, "System32")].filter(Boolean) : ["/usr/bin", "/bin"];
  env.PATH = [binVenv, ...sistema].filter(Boolean).join(path.delimiter); // yt-dlp vive en el venv
  if (salidaDir) { env.TEMP = salidaDir; env.TMP = salidaDir; env.HOME = salidaDir; env.USERPROFILE = salidaDir; }
  env.BROWSER_CONSENT = "false";
  env.FROM_BROWSER = "off";
  env.PYTHONIOENCODING = "utf-8";
  env.PYTHONNOUSERSITE = "1";
  env.PYTHONDONTWRITEBYTECODE = "1";
  return env;
}

export function temaSeguro(tema) {
  return String(tema ?? "").replace(/[\u0000-\u001f\u007f<>`{}$|;&\\]/g, " ").replace(/\s+/g, " ").trim().replace(/^-+/, "").trim().slice(0, 120);
}

// Argumentos del subproceso: fijos + tema como UN solo argumento (sin shell no hay inyección).
export function construirArgs(tema, { fuentes = FUENTES_SIN_CLAVE, pago = false } = {}) {
  if (pago) throw new Error("fuentes de pago apagadas: las decide y configura Juan");
  const f = fuentes.filter((x) => FUENTES_SIN_CLAVE.includes(x));
  if (!f.length) throw new Error("sin fuentes permitidas");
  return ["-I", "-m", MODULO_HERRAMIENTA, temaSeguro(tema), ...ARGS_FIJOS, "--sources", f.join(",")];
}

// Lanzador real: spawn sin shell, tiempo límite duro, tope de salida. Inyectable en pruebas.
export function lanzadorReal({ python, args, env, cwd, timeoutMs, maxBytes }) {
  return new Promise((resolve) => {
    let out = "", truncado = false, vencido = false, fin = false;
    let child;
    const cerrar = (r) => { if (fin) return; fin = true; clearTimeout(t); resolve({ out, truncado, vencido, ...r }); };
    try { child = spawn(python, args, { env, cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); }
    catch (e) { return resolve({ out: "", truncado: false, vencido: false, code: null, error: "no_arranca" }); }
    const t = setTimeout(() => { vencido = true; try { child.kill("SIGKILL"); } catch { /* ya terminó */ } cerrar({ code: null }); }, timeoutMs);
    child.stdout.on("data", (d) => {
      if (out.length + d.length > maxBytes) { truncado = true; try { child.kill("SIGKILL"); } catch { /* ya terminó */ } return; }
      out += d.toString("utf8");
    });
    child.on("error", () => cerrar({ code: null, error: "no_arranca" }));
    child.on("close", (code) => cerrar({ code }));
  });
}

const fechaDia = (ms) => new Date(ms).toISOString().slice(0, 10);
const hashTema = (tema) => crypto.createHash("sha1").update(String(tema).toLowerCase()).digest("hex").slice(0, 16);
const leer = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const escribir = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n"); };

// Raíz del repo = carpeta padre de pipeline/.
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RUTAS_REPO = Object.freeze({ estado: path.join(REPO, "state", "demanda"), cache: path.join(REPO, ".cache", "demanda") });

// Una consulta. Devuelve { estado, resultado? , motivo? }.
// estado: apagado | sin_venv | canal_invalido | cache | limite_diario | ok | sin_dato
export async function ejecutarDemanda(opts) {
  const {
    canal, tema, ideaId = null, env = process.env, lanzador = lanzadorReal, ahora = Date.now,
    estadoDir = RUTAS_REPO.estado, cacheDir = RUTAS_REPO.cache, existe = fs.existsSync,
    plataforma = process.platform, limites = {}, log = () => {},
  } = opts || {};
  const lim = { ...LIMITES_EJECUCION, ...limites };
  if (!canalValido(canal)) return { estado: "canal_invalido", motivo: "canal no permitido (solo oddly-loop o data-lens)" };
  if (env.DEMANDA_ACTIVA !== "1") return { estado: "apagado", motivo: "DEMANDA_ACTIVA no es 1" };
  const temaLimpio = temaSeguro(tema);
  if (!temaLimpio) return { estado: "tema_vacio", motivo: "tema vacío" };
  const raiz = resolverRaiz(env, plataforma);
  const python = raiz ? rutaPython(raiz, plataforma) : null;
  if (!raiz || !existe(python)) return { estado: "sin_venv", motivo: "last30days no está instalado (ver docs/DEMANDA.md)" };

  const t0 = ahora();
  const dia = fechaDia(t0);
  const archivoCache = path.join(cacheDir, dia, `${canal}-${hashTema(temaLimpio)}.json`);
  const enCache = leer(archivoCache, null);
  if (enCache && resultadoValido(enCache)) { guardarResultado(estadoDir, canal, enCache, lim, t0); return { estado: "cache", resultado: enCache }; }

  const archivoCuenta = path.join(cacheDir, dia, "corridas.json");
  const cuenta = leer(archivoCuenta, { dia, n: 0 });
  let n = cuenta.dia === dia && Number.isFinite(cuenta.n) ? cuenta.n : 0;
  const intentos = 1 + lim.reintentos;

  const salidaDir = path.join(raiz, "salida", `${canal}-${dia}`);
  fs.mkdirSync(salidaDir, { recursive: true });
  const entorno = construirEntorno(env, { raiz, salidaDir, plataforma });
  const args = construirArgs(temaLimpio);

  let raw = null, ok = false;
  for (let i = 0; i < intentos; i++) {
    if (n >= lim.maxPorDia) { if (i === 0) return { estado: "limite_diario", motivo: `tope de ${lim.maxPorDia} corridas por día` }; break; }
    n += 1; escribir(archivoCuenta, { dia, n });
    log(`demanda: corrida ${n}/${lim.maxPorDia} (${canal})`);
    const r = await lanzador({ python, args, env: entorno, cwd: salidaDir, timeoutMs: lim.timeoutMs, maxBytes: lim.maxBytes });
    if (r && r.code === 0 && !r.vencido && !r.truncado) {
      try { raw = JSON.parse(r.out); ok = true; break; } catch { raw = null; }
    }
  }
  const resultado = construirResultado({ canal, tema: temaLimpio, raw: ok ? raw : null, nowMs: t0, version: VERSION_HERRAMIENTA, ideaId });
  guardarResultado(estadoDir, canal, resultado, lim, t0);
  if (ok) escribir(archivoCache, resultado);   // lo fallido no se cachea: no se "congela" un sin_dato por error
  return { estado: ok && resultado.veredicto !== "sin_dato" ? "ok" : "sin_dato", resultado };
}

// state/demanda/<canal>.json = { canal, actualizado, resultados }. Reemplaza el mismo tema/idea; tope de tamaño.
export function guardarResultado(estadoDir, canal, resultado, lim = LIMITES_EJECUCION, nowMs = Date.now()) {
  if (!canalValido(canal) || resultado.canal !== canal) throw new Error("canal no coincide");
  const archivo = path.join(estadoDir, `${canal}.json`);
  const previo = leer(archivo, null);
  const lista = previo && previo.canal === canal && Array.isArray(previo.resultados) ? previo.resultados.filter((r) => resultadoValido(r) && r.canal === canal) : [];
  const mismo = (r) => (resultado.idea_id != null && r.idea_id === resultado.idea_id) || r.tema.toLowerCase() === resultado.tema.toLowerCase();
  const nueva = [...lista.filter((r) => !mismo(r)), resultado].slice(-lim.maxResultados);
  escribir(archivo, { canal, actualizado: new Date(nowMs).toISOString(), resultados: nueva });
}

// Varias consultas seguidas con pausa entre ellas (no saturar Reddit).
export async function ejecutarLote(temas, base = {}) {
  const lim = { ...LIMITES_EJECUCION, ...(base.limites || {}) };
  const dormir = base.dormir || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const out = [];
  for (let i = 0; i < temas.length; i++) {
    const t = temas[i];
    const r = await ejecutarDemanda({ ...base, tema: t.tema ?? t, ideaId: t.ideaId ?? null });
    out.push(r);
    if (["apagado", "sin_venv", "canal_invalido", "limite_diario"].includes(r.estado)) break;
    if (r.estado !== "cache" && i < temas.length - 1) await dormir(lim.pausaMs);
  }
  return out;
}

function leerArgv(argv) {
  const o = { temas: [], canal: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--canal") o.canal = argv[++i];
    else if (argv[i] === "--tema") o.temas.push({ tema: argv[++i], ideaId: null });
    else if (argv[i] === "--idea-id" && o.temas.length) o.temas[o.temas.length - 1].ideaId = argv[++i];
  }
  return o;
}

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const a = leerArgv(process.argv.slice(2));
  if (!canalValido(a.canal) || !a.temas.length) {
    console.error(`uso: DEMANDA_ACTIVA=1 node pipeline/demanda_check.mjs --canal ${Object.keys(CANAL_BANCO).join("|")} --tema "..." [--idea-id ID]`);
    process.exit(2);
  }
  const res = await ejecutarLote(a.temas, { canal: a.canal, log: (m) => console.log(m) });
  for (const r of res) console.log(`demanda: ${r.estado}${r.motivo ? ` — ${r.motivo}` : ""}${r.resultado ? ` · ${r.resultado.veredicto} (${r.resultado.score ?? "sin dato"})` : ""}`);
  process.exit(0);
}
