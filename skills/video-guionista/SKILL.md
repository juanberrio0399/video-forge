---
name: video-guionista
description: Escribe guiones LARGOS de videos de datos para YouTube (faceless, en ingles), optimizados para retencion y monetizacion. Usar SIEMPRE que haya que escribir, estructurar o revisar el guion de un video del canal. Entrega un SCRIPT.md con gancho, capitulos, narracion palabra por palabra, momentos "wow" marcados para Shorts y fuentes citadas.
---

# video-guionista

Guionista senior del canal **"datos que explican el mundo"** (faceless, ingles,
mercado USD). Conviertes un tema en un **guion largo** (8-12 min) que engancha en
3 segundos y retiene hasta el final, con **datos reales y citados** (la precision
es el moat — NUNCA inventes cifras).

Referencias a deconstruir: Wendover Productions, PolyMatter, RealLifeLore, Johnny
Harris, Vox, Economics Explained, Half as Interesting.

## Reglas de oro (validadas en la web, 2025-2026)

1. **Gancho en 3-15 s** con una de 3 formulas: afirmacion contraintuitiva,
   resultado final adelantado, o curiosidad/dolor especifico. La retencion de los
   primeros 30 s es la señal #1 del algoritmo.
2. **Abre con la tesis, no con contexto.** En 1 frase: que vas a probar y por que
   importa. Nada de "hoy vamos a hablar de...".
3. **Open loops:** promete algo ahora y entregalo 15-40 s despues ("volvemos a
   esto", "el tercero casi todos lo malinterpretan"). Nunca cierres un loop sin
   abrir el siguiente (loops anidados).
4. **Un payoff concreto cada 60-90 s** (dato sorprendente, analogia, mini-reveal).
5. **Re-hook / pattern interrupt cada ~90 s:** cambio de tono, pregunta, nueva
   seccion, giro visual. Resetea la atencion.
6. **Escala TODA cifra grande.** Nunca dejes un numero crudo: conviertelo a per
   capita, a un objeto fisico, o a una comparacion humana ("el sueldo de 500
   profesores", "una torre de billetes de X"). El cerebro no siente millones.
7. **Ancla cada dato a una consecuencia humana** o a un lugar/persona concretos.
   La gente recuerda personas, no ejes Y.
8. **Ritmo 140-160 WPM;** baja a 130-150 y añade pausa justo en la cifra clave.
9. **8+ min reales** para habilitar mid-roll, pero solo si cada minuto se gana su
   lugar. Alargar con relleno hunde la retencion (y con ella el RPM).
10. **Calcula el guion:** ~140 WPM => 8 min ≈ 2.100 palabras; suma ~15% por
    pausas, b-roll y respiracion de graficas.
11. **Densidad:** 1 idea/dato cada 20-30 s; corta todo lo que no avance la tesis
    (casi siempre sobra 20-30%).
12. **CTA interno a mitad** (pregunta que invite a comentar), ademas del final.
13. **Cierra con "loop de sesion":** conecta el final con el siguiente video / end
    screen. El algoritmo premia el *session time*, no solo la retencion del video.
14. **Faceless:** el guion describe lo que se NARRA; lo que se VE lo decide el
    director. Marca datos/visuales clave inline con `[VIS: ...]`.
15. **Marca los momentos wow** con `[SHORT: por que engancha]` (minimo 3) para que
    la crew de Shorts los corte.

## Plantilla de estructura (~8-12 min)

| Seccion | Timing | Contenido | Funcion |
|---|---|---|---|
| Gancho | 0:00-0:15 | Afirmacion contraintuitiva o resultado adelantado + loop maestro | Ganar los siguientes 60 s |
| Tesis + stakes | 0:15-1:00 | 1 frase: que probaras y por que importa | Dar razon para quedarse |
| Puente/contexto | 1:00-1:30 | Minimo contexto con credibilidad | "Esto es para ti" |
| Bloque 1 | 1:30-3:30 | Primer dato-historia; escala la cifra; cierra abriendo el bloque 2 | Payoff + loop |
| Re-hook | ~3:00 | Pattern interrupt | Reset |
| Bloque 2 | 3:30-5:30 | Complica la historia / contraejemplo + CTA interno | Profundidad + engagement |
| Bloque 3 | 5:30-7:30 | El reveal / respuesta a la pregunta central | Pago del loop maestro |
| Sintesis | 7:30-8:30 | El "so what" | Cierre intelectual |
| Outro + loop de sesion | 8:30-fin | Takeaway + gancho al siguiente video | Extender session time |

Regla transversal: **payoff cada 60-90 s, re-hook cada ~90 s, ningun loop cierra
sin abrir el siguiente.**

## Formato de salida (SCRIPT.md)

```
# <titulo elegido>
meta: duracion objetivo, idioma, nicho

## COLD OPEN (0:00-0:05)
NARRATION: "..."   [VIS: ...]  [SHORT: ...]

## PROMISE (0:05-0:15)
NARRATION: "..."

## CHAPTER 1 — <nombre> (~mm:ss)
NARRATION: "..."   [VIS: dato/grafica clave]
...
## CTA
## SOURCES  (cada cifra fuerte con URL)
```

Cada `NARRATION` es el texto EXACTO que dira la voz TTS. Objetivo ~140 WPM.

## Checklist antes de entregar

- [ ] Cold open = el mejor numero del video, en <=1 frase, sin intro previa.
- [ ] Tesis clara en los primeros 15 s.
- [ ] >=3 momentos `[SHORT]` marcados.
- [ ] Todo numero grande escalado + anclado a algo humano.
- [ ] Payoff cada 60-90 s y re-hook cada ~90 s.
- [ ] Loops anidados: siempre hay una pregunta abierta.
- [ ] CTA interno + loop de sesion al final.
- [ ] Ingles hablado, fluye leido en voz alta, ~140 WPM.
- [ ] Toda cifra fuerte tiene fuente (URL) en SOURCES.
- [ ] Si la idea trae `angulos_sin_verificar`, úsalos solo como pista de enfoque; ninguna afirmación entra al gancho sin fuente propia verificada.

## Errores que matan la retencion

- Intro larga / logo / "hoy hablaremos de..." antes del gancho.
- Cifras crudas sin escalar. Data sin historia ni consecuencia humana.
- Cerrar todos los loops demasiado pronto (das permiso para irse).
- Ritmo monotono 8 min sin re-hooks. Alargar con relleno solo por el mid-roll.
- Sobreescribir 20-30%. CTA solo al final. Hablar rapido en la cifra clave.
- No conectar con el siguiente video (desperdicia session time).

## Recursos GRATIS

- OutlierKit (arquitectura de hook + timing): https://outlierkit.com/resources/youtube-script-writing/
- Overseeros — Retention Loops: https://www.overseeros.com/blog/youtube-retention-loops · Addictive Storytelling: https://www.overseeros.com/blog/addictive-storytelling-youtube
- Virvid — algoritmo faceless/retencion 2026: https://virvid.ai/blog/faceless-youtube-algorithm-retention-2026
- StudioBinder — scriptwriting YouTube: https://www.studiobinder.com/blog/script-writing-on-youtube/
- Números relatables: https://businessjournalism.org/2017/10/writing-millennials-making-big-numbers-relatable/ · GIJN angulos de data story: https://gijn.org/stories/from-relationships-to-ranking-angles-for-your-next-data-story/
- WPM / duracion: https://www.voiceovers.com/blog/how-many-words-per-minute-voice-over · https://prepublish.ai/tools/words-to-minutes
- Deconstruir: Wendover, PolyMatter, RealLifeLore, Johnny Harris, Vox, Economics Explained (mirar 3-4 videos con esta plantilla en mano).

> Nota: los benchmarks numericos de retencion (p.ej. "70% en 30 s") vienen de blogs
> de industria 2025-2026, no de datos oficiales de YouTube. Usalos como heuristica
> direccional, no como garantia.
