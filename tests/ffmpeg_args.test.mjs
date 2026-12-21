import { describe, it, expect, vi, beforeEach } from "vitest";

// Por que existe: los comandos de ffmpeg/ffprobe se armaban como un texto que pasaba por la shell;
// una ruta con comillas, & o $ rompia el comando o colaba otro. Ahora cada argumento es un
// elemento del arreglo y no hay shell. Estas pruebas no necesitan ffmpeg: se simula execFileSync.

const llamadas = [];
let respuesta = () => Buffer.from("");
vi.mock("node:child_process", () => ({
  execFileSync: (...a) => { llamadas.push(a); return respuesta(...a); },
  execSync: () => { throw new Error("execSync no debe usarse"); },
}));

const { ffmpeg, ffprobeTexto, hasAudio, armarEntradas } = await import("../shared/ffmpeg.mjs");

const RARA = `C:/mis videos/a "b" & c $HOME 'd'.mp4`;

beforeEach(() => { llamadas.length = 0; respuesta = () => Buffer.from(""); });

describe("armarEntradas", () => {
  it("cada ruta queda como UN solo argumento, con su -i", () => {
    expect(armarEntradas([RARA, "x.mp4"])).toEqual(["-i", RARA, "-i", "x.mp4"]);
  });
  it("lista vacia -> arreglo vacio", () => {
    expect(armarEntradas([])).toEqual([]);
  });
});

describe("ffmpeg", () => {
  it("antepone -y, no usa shell y respeta las opciones del llamador", () => {
    ffmpeg(["-i", RARA, "-vf", "zoompan=z='min(zoom+0.001,1.3)'", "out file.mp4"], { stdio: "ignore", timeout: 5000 });
    const [prog, args, opts] = llamadas[0];
    expect(prog).toBe("ffmpeg");
    expect(args).toEqual(["-y", "-i", RARA, "-vf", "zoompan=z='min(zoom+0.001,1.3)'", "out file.mp4"]);
    expect(opts.shell).toBeUndefined();
    expect(opts.stdio).toBe("ignore");
    expect(opts.timeout).toBe(5000);
    expect(opts.windowsHide).toBe(true);
    expect(opts.maxBuffer).toBeGreaterThan(1024 * 1024);
  });
  it("los numeros pasan a texto", () => {
    ffmpeg(["-t", 4.5, "-r", 30]);
    expect(llamadas[0][1]).toEqual(["-y", "-t", "4.5", "-r", "30"]);
  });
});

describe("ffprobeTexto", () => {
  it("devuelve texto y pasa la ruta como un argumento", () => {
    respuesta = () => Buffer.from("h264\n");
    expect(ffprobeTexto(["-v", "error", RARA])).toBe("h264\n");
    expect(llamadas[0][0]).toBe("ffprobe");
    expect(llamadas[0][1]).toEqual(["-v", "error", RARA]);
    expect(llamadas[0][2].shell).toBeUndefined();
  });
});

describe("hasAudio", () => {
  it("true si ffprobe lista un stream de audio", () => {
    respuesta = () => Buffer.from("1\n");
    expect(hasAudio(RARA)).toBe(true);
    expect(llamadas[0][1].at(-1)).toBe(RARA);
  });
  it("false si no hay stream", () => {
    respuesta = () => Buffer.from("\n");
    expect(hasAudio(RARA)).toBe(false);
  });
  it("false si ffprobe falla (por ejemplo ENOENT)", () => {
    respuesta = () => { throw Object.assign(new Error("spawn ffprobe ENOENT"), { code: "ENOENT" }); };
    expect(hasAudio(RARA)).toBe(false);
  });
});
