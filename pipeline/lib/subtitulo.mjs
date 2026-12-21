// subtitulo.mjs — subtítulo quemado de Oddly (caja legible abajo), como funciones puras y con pruebas.

// Parte el texto en lineas de `per` caracteres, hasta `maxLineas` (3). Con 2 se cortaban
// frases a media palabra en TODOS los verticales: 22 caracteres x 2 lineas = 44, y los
// hechos pasan de ahi. Visto en el canal el 2026-10-03: "Puppies have soft paws that
// secrete sweat to" (44 exactos) y "The crisp sound of cured soap bars being" (40), las
// dos cortadas. Si aun asi no cabe se avisa por consola, en vez de tirar el final en silencio.
export function partirSubtitulo(t, per, maxLineas = 3) {
  const w = (t || "").split(/\s+/).filter(Boolean);
  const L = [];
  let c = "";
  for (const x of w) {
    if ((c + " " + x).trim().length > per && c) { L.push(c); c = x; }
    else c = (c + " " + x).trim();
  }
  if (c) L.push(c);
  if (L.length > maxLineas) {
    console.warn(`[subtitulo] no cabe en ${maxLineas} lineas de ${per}: se recorta "${(t || "").slice(0, 60)}"`);
  }
  return L.slice(0, maxLineas);
}

/**
 * Un drawtext por línea, cada una con su caja: el ffmpeg de los runners dibuja el salto de línea de
 * un textfile como un cuadrito vacío al final de cada línea ("needs□"). Con y_align=font la altura
 * de cada línea es la de la fuente, así que las cajas quedan pegadas sin montarse.
 * Empieza con "," para ir detrás del resto del filtro del clip.
 */
export function subtituloFiltro({ textfiles, font, vertical, wait = 0 }) {
  const fsz = vertical ? 52 : 40, y = vertical ? "h-460" : "h-180";
  const espera = wait > 0 ? `:enable='gte(t\\,${wait})'` : "";
  return textfiles.map((tf, k) =>
    `,drawtext=fontfile='${font}':textfile='${tf}':fontcolor=white:fontsize=${fsz}:box=1:boxcolor=black@0.55:boxborderw=8|22` +
    `:x=(w-text_w)/2:y_align=font:y=${y}+${k}*(text_h+16)${espera}`).join("");
}
