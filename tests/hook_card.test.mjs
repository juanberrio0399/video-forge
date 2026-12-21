import { describe, it, expect } from "vitest";
import { HOOK_PAIRS } from "../pipeline/lib/oddly_goal.mjs";
import { hookArmFromIdea, hookCardOn, hookCardText, hookCardFilter, hookCardFilterLineas, hookCardHasNumber, hookCardFontSize, hookCardLines, hookCardNumbersBacked, hookCardRepiteSubtitulo, hookCardSubtitleWait, cortarPorPalabra, hookCardManifestLine, HOOK_CARD_MAX } from "../pipeline/lib/hook_card.mjs";

const par = HOOK_PAIRS.find((p) => p.id === "dato-vs-sensorial");

describe("hookArmFromIdea", () => {
  it("detecta los dos brazos del par dato-vs-sensorial", () => {
    expect(hookArmFromIdea(par.text.data)).toBe("data");
    expect(hookArmFromIdea(par.text.sensory)).toBe("sensory");
  });

  it("los encuentra con el brazo primero y la idea después (orden de brain_live)", () => {
    expect(hookArmFromIdea(`${par.text.sensory} · Kinetic sand cut in slow motion`)).toBe("sensory");
    expect(hookArmFromIdea(`${par.text.data} · Otters`)).toBe("data");
  });

  it("sin experimento devuelve null", () => {
    expect(hookArmFromIdea("")).toBeNull();
    expect(hookArmFromIdea(null)).toBeNull();
    expect(hookArmFromIdea("Slime satisfying en cámara lenta")).toBeNull();
  });

  it("reconoce los brazos de los otros pares", () => {
    const otro = HOOK_PAIRS.find((p) => p.id === "tu-vs-observador");
    expect(hookArmFromIdea(otro.text.you)).toBe("you");
  });
});

describe("hookCardOn", () => {
  it("el brazo sensorial apaga la tarjeta", () => {
    expect(hookCardOn("sensory")).toBe(false);
  });
  it("sin experimento, o con cualquier otro brazo, queda encendida", () => {
    for (const a of [null, undefined, "data", "you", "observer", "wait", "payoff"]) expect(hookCardOn(a)).toBe(true);
  });
});

describe("hookCardText", () => {
  it("prefiere hook_card de la IA, en mayúsculas", () => {
    expect(hookCardText({ hook_card: "Otters hold hands", beats: [{ text: "x" }], title: "t" })).toBe("OTTERS HOLD HANDS");
  });

  it("respeta el tope de 32 caracteres", () => {
    const t = hookCardText({ hook_card: "a".repeat(80) });
    expect(t.length).toBeLessThanOrEqual(HOOK_CARD_MAX);
    expect(HOOK_CARD_MAX).toBe(32);
  });

  it("cadena de respaldo: thumb_text, luego el beat 1 si es corto, luego el título sin #Shorts", () => {
    expect(hookCardText({ thumb_text: "97% water", beats: [{ text: "It is 97% water" }] })).toBe("97% WATER");
    expect(hookCardText({ beats: [{ text: "Watch this soap bar split" }], title: "Soap" })).toBe("WATCH THIS SOAP BAR SPLIT");
    expect(hookCardText({ beats: [], title: "Why Does Sand Hold Its Shape? #Shorts" })).toBe("WHY DOES SAND HOLD ITS SHAPE?");
    expect(hookCardText({})).toBe("");
    expect(hookCardText(null)).toBe("");
  });

  it("nunca deja una frase a medias: beat 1 largo cede al título, y si no cabe no hay tarjeta", () => {
    const beats = [{ text: "Did you know that the sand never fully dries" }];
    expect(hookCardText({ beats, title: "Kinetic Sand Secrets #Shorts" })).toBe("KINETIC SAND SECRETS");
    expect(hookCardText({ beats, title: "Why does kinetic sand hold its shape? #Shorts" })).toBe("");
    expect(hookCardText({ beats })).toBe("");
    expect(hookCardText({ beats: [{ text: "Extraordinarily mesmerizing kaleidoscopic transformations" }] })).toBe("");
  });

  it("el título de respaldo tampoco estrena una cifra", () => {
    const beats = [{ text: "This one is long enough to never be the card" }];
    expect(hookCardText({ beats, title: "7 Sand Tricks #Shorts" })).toBe("");
  });

  it("quita saltos de línea y caracteres de control", () => {
    const t = hookCardText({ hook_card: "line one\nline\u0007 two\r" });
    expect(t).toBe("LINE ONE LINE TWO");
    expect(t).not.toMatch(/[\u0000-\u001f]/);
  });
});

describe("recorte sin partir palabras", () => {
  it("corta en el último espacio antes del tope", () => {
    const largo = "Why does kinetic sand hold its shape";
    expect(cortarPorPalabra(largo)).toBe("Why does kinetic sand hold its");
    expect(hookCardText({ hook_card: largo })).toBe("WHY DOES KINETIC SAND HOLD ITS");
  });

  it("no toca lo que ya cabe, ni una palabra que termina justo en el tope", () => {
    expect(cortarPorPalabra("abc def", 7)).toBe("abc def");
    expect(cortarPorPalabra("abc def ghi", 7)).toBe("abc def");
  });
});

describe("cifras de la tarjeta", () => {
  const beats = [{ text: "Sand is 98 percent sand" }, { text: "It holds 1,000 times" }];

  it("acepta una cifra que dice algún beat", () => {
    expect(hookCardNumbersBacked("98% PURE SAND", { beats })).toBe(true);
    expect(hookCardNumbersBacked("1000X STRONGER", { beats })).toBe(true);
    expect(hookCardText({ hook_card: "98% pure sand", beats })).toBe("98% PURE SAND");
  });

  it("descarta una cifra inventada y usa el respaldo", () => {
    expect(hookCardNumbersBacked("500% STRONGER", { beats })).toBe(false);
    expect(hookCardText({ hook_card: "500% stronger", beats })).toBe("SAND IS 98 PERCENT SAND");
    expect(hookCardText({ hook_card: "9 secrets", thumb_text: "Watch it hold", beats })).toBe("WATCH IT HOLD");
  });

  it("sin cifras no filtra nada", () => {
    expect(hookCardNumbersBacked("IT NEVER COLLAPSES", { beats: [] })).toBe(true);
  });
});

describe("hookCardRepiteSubtitulo", () => {
  it("detecta que la tarjeta es el arranque del subtítulo", () => {
    expect(hookCardRepiteSubtitulo("THIS SOAP BAR", "This soap bar hides a secret")).toBe(true);
    expect(hookCardRepiteSubtitulo("SOAP SECRET", "This soap bar hides a secret")).toBe(false);
    expect(hookCardRepiteSubtitulo("", "x")).toBe(false);
  });
});

describe("hookCardSubtitleWait", () => {
  it("en vertical el primer subtítulo espera siempre a que se vaya la tarjeta", () => {
    expect(hookCardSubtitleWait({ inicio: 0 })).toBe(2.5);
    expect(hookCardSubtitleWait({ inicio: 0, repite: true })).toBe(2.5);
  });

  it("un clip que entra antes de 2,5 s espera lo que falta, y después no espera", () => {
    expect(hookCardSubtitleWait({ inicio: 1.6 })).toBe(0.9);
    expect(hookCardSubtitleWait({ inicio: 2.5 })).toBe(0);
    expect(hookCardSubtitleWait({ inicio: 7 })).toBe(0);
  });

  it("en horizontal solo espera el que repite la tarjeta", () => {
    expect(hookCardSubtitleWait({ inicio: 0, vertical: false })).toBe(0);
    expect(hookCardSubtitleWait({ inicio: 0, vertical: false, repite: true })).toBe(2.5);
  });
});

describe("líneas y tamaño de la tarjeta", () => {
  it("hasta 16 caracteres va en una línea; más largo, en dos parejas", () => {
    expect(hookCardLines("OTTERS HOLD")).toEqual(["OTTERS HOLD"]);
    expect(hookCardLines("WHY DOES KINETIC SAND HOLD ITS")).toEqual(["WHY DOES KINETIC", "SAND HOLD ITS"]);
  });

  it("en 1080 de ancho no baja de 64 px con texto normal", () => {
    for (const t of ["HI", "OTTERS HOLD HANDS", "WHY DOES KINETIC SAND HOLD ITS", "SATISFYING SOAP CUTTING SECRETS"]) {
      expect(hookCardFontSize(t, 1080)).toBeGreaterThanOrEqual(64);
    }
  });
});

describe("hookCardHasNumber", () => {
  it("detecta dígitos (lo que pide el brazo data)", () => {
    expect(hookCardHasNumber("97% WATER")).toBe(true);
    expect(hookCardHasNumber("OTTERS HOLD HANDS")).toBe(false);
  });
});

describe("hookCardManifestLine (lo que se lee en el log de la corrida privada)", () => {
  const leer = (linea) => JSON.parse(linea.replace("Manifiesto gancho: ", ""));

  it("trae tarjeta, brazo, texto, falta de número y subtítulos retrasados en una sola línea", () => {
    const linea = hookCardManifestLine({
      transform: { hook_card: true },
      hook_arm: "data",
      hook_card_text: "OTTERS\nHOLD",
      hook_card_has_number: false,
      hook_card_delayed_subtitles: [{ clip: 0, wait: 2.5, hidden: true }],
    });
    expect(linea.startsWith("Manifiesto gancho: ")).toBe(true);
    expect(linea).not.toContain("\n");
    expect(leer(linea)).toEqual({
      hook_card: true,
      hook_arm: "data",
      hook_card_text: "OTTERS\nHOLD",
      hook_card_has_number: false,
      hook_card_delayed_subtitles: [{ clip: 0, wait: 2.5, hidden: true }],
    });
  });

  it("sin tarjeta lo dice explícito", () => {
    expect(leer(hookCardManifestLine({ transform: { hook_card: false }, hook_arm: "sensory", hook_card_delayed_subtitles: [] })))
      .toEqual({ hook_card: false, hook_arm: "sensory", hook_card_text: null, hook_card_delayed_subtitles: [] });
  });
});

describe("hookCardFilter", () => {
  const f = hookCardFilter({ textfile: "comp/hookcard.txt", font: "/f.ttf", W: 1080, text: "OTTERS HOLD HANDS" });

  it("pasa el texto solo por archivo, sin expansión", () => {
    expect(f.startsWith("drawtext=")).toBe(true);
    expect(f).toContain("textfile='comp/hookcard.txt'");
    expect(f).toContain("expansion=none");
    expect(f).not.toContain("text='");
    expect(f).not.toContain("OTTERS");
  });

  it("solo es visible en los primeros 2,5 s, con entrada y salida", () => {
    expect(f).toContain("enable='lt(t\\,2.5)'");
    expect(f).toContain("t/0.3");
    expect(f).toContain("lt(t\\,2)");
    expect(f).toContain("(2.5-t)/0.5");
    expect(f).toContain("y=(h*0.26)");
  });

  it("el tamaño se adapta al ancho y al largo del texto", () => {
    expect(hookCardFontSize("A".repeat(32), 1080)).toBeLessThan(hookCardFontSize("A".repeat(32), 1920));
    expect(hookCardFontSize("HI", 1080)).toBe(80);
    expect(hookCardFontSize("A".repeat(32), 1080)).toBeGreaterThanOrEqual(42);
  });
});

describe("hookCardFilterLineas", () => {
  it("un drawtext por linea, cada una mas abajo, sin saltos de linea en el filtro", () => {
    const f = hookCardFilterLineas({ textfiles: ["w/h0.txt", "w/h1.txt"], font: "/f.ttf", W: 1080, text: "100,000 GRAINS PER SECOND" });
    expect(f.match(/drawtext=/g)).toHaveLength(2);
    expect(f).toContain("textfile='w/h0.txt'");
    expect(f).toContain("textfile='w/h1.txt'");
    expect(f).toContain("y=(h*0.26+0)");
    expect(f).toMatch(/y=\(h\*0\.26\+[1-9]\d*\)/);
    expect(f).not.toContain("\n");
  });
});
