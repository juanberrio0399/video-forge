// oddly_tags.mjs — hashtags y tags de Oddly Loop POR NICHO (T-016).
//
// Antes todo Short salia con "#Shorts #ASMR #satisfying" (produce_oddly.yml) y los clippers
// ponian el nicho literal + "funny" como tag ("tendencia_global" llegaba a YouTube como tag).
// Lo que gana en el canal son los datos curiosos de animales en pregunta; satisfying queda como
// segundo tema. #asmr solo va donde de verdad hay ASMR: satisfying sin voz (variant "puro").
//
// etiquetasOddly(niche, variant) -> { hashtags: "#Shorts #...", tags: [..] (<=30, sin repetir) }

const BASE = {
  animales: { hashtags: ["#Shorts", "#animalfacts", "#animals"], tags: ["shorts", "animal facts", "animals", "did you know"] },
  satisfying: { hashtags: ["#Shorts", "#satisfying", "#oddlysatisfying"], tags: ["shorts", "oddly satisfying", "satisfying"] },
  naturaleza: { hashtags: ["#Shorts", "#nature", "#relaxing"], tags: ["shorts", "nature", "relaxing"] },
  otro: { hashtags: ["#Shorts"], tags: ["shorts"] },
};

const GRUPO = {
  animales_tiernos: "animales",
  tendencia_global: "animales",
  satisfying: "satisfying",
  naturaleza_relax: "naturaleza",
};

export function etiquetasOddly(niche, variant) {
  const b = BASE[GRUPO[String(niche || "")] || "otro"];
  const hashtags = [...b.hashtags];
  const tags = [...b.tags];
  if (GRUPO[niche] === "satisfying" && variant === "puro") { hashtags.push("#asmr"); tags.push("asmr"); }
  return { hashtags: hashtags.join(" "), tags: [...new Set(tags)].slice(0, 30) };
}

/** Une los tags del nicho (primero) con los que ya traia el paquete, sin repetir y con tope 30. */
export function unirTags(delNicho, previos) {
  const out = [];
  for (const t of [...(delNicho || []), ...(Array.isArray(previos) ? previos : [])]) {
    const k = String(t || "").trim();
    if (k && !out.some((x) => x.toLowerCase() === k.toLowerCase())) out.push(k);
  }
  return out.slice(0, 30);
}
