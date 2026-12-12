// transformacion.mjs — las banderas de "pieza transformadora" que lee la puerta de compliance
// (compliance_check.mjs), CALCULADAS por lo que el ensamblador hizo de verdad.
//
// Antes se declaraban a mano y fijas (todo en true en los clippers): un clip ajeno recortado
// salia como "narrado/editado/con guion/con diseño de sonido" y la puerta lo dejaba pasar.
// Ese es justo el riesgo de "contenido reutilizado" de YouTube.
//
// banderas({ voz, clips, guion, camaSonido }):
//   voz        = segundos (o bytes/true) de la voz que se mezclo. > 0 = hubo narracion real.
//   clips      = cuantos clips se unieron en la pieza.
//   guion      = hubo guion con texto propio (beats con texto escrito para la pieza).
//   camaSonido = se mezclo de verdad una cama o acentos (Freesound / biblioteca ASMR).
//                La musica de fondo sola NO cuenta como diseño de sonido.
export function banderas({ voz = 0, clips = 0, guion = false, camaSonido = false } = {}) {
  const v = typeof voz === "boolean" ? voz : Number(voz) > 0;
  return {
    narration: !!v,
    editing: Number(clips) >= 2,
    original_script: !!guion,
    sound_design: !!camaSonido,
  };
}

/**
 * ¿El guion trae texto propio? Al menos la mitad de los beats con texto, y no el mismo texto
 * repetido en todos (el respaldo sin IA de la variante "puro" pone "Satisfying ASMR visual" en
 * cada beat: eso no es un guion escrito para la pieza).
 */
export function hayGuion(beats) {
  if (!Array.isArray(beats) || !beats.length) return false;
  const textos = beats.map((b) => String((b && (b.text || b.subtitle)) || "").trim()).filter(Boolean);
  if (textos.length * 2 < beats.length) return false;
  return textos.length === 1 || new Set(textos.map((t) => t.toLowerCase())).size > 1;
}
