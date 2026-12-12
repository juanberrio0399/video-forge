# Validar la demanda antes de producir (last30days)

Paso opcional del Cerebro de Oddly Loop: antes de producir una idea, mira qué está votando la gente con su
atención (Reddit, Hacker News, YouTube, Polymarket, GitHub, arXiv) y con eso **sube**, **mantiene** o **omite**
la idea, y deja 2 o 3 ángulos cortos para el guionista. Todo está **apagado por defecto**: sin el archivo de
demanda el Cerebro se comporta igual que antes.

## Piezas

| Pieza | Qué hace |
|---|---|
| `pipeline/lib/demanda.mjs` | Puro: normaliza la salida, puntúa, da el veredicto, limpia ángulos, aplica la demanda al banco. |
| `pipeline/demanda_check.mjs` | Ejecutor aislado que llama a la herramienta como subproceso. Solo corre en el PC de Juan. |
| `state/demanda/<canal>.json` | Resultado guardado (dato, sin llaves). `oddly-loop.json` o `data-lens.json`. |
| `pipeline/brain_live.mjs` | Lee `state/demanda/oddly-loop.json` (si existe y es válido) antes de armar el plan. |
| `pipeline/lib/lineup.mjs` | Omite las ideas con veredicto `descartar` y expone los ángulos como `idea.angulos_sin_verificar` (con `idea.angulos_aviso`). |

## Contrato

Entrada `{canal, tema}`. Salida:
`{canal, tema, score 0-100 | null, veredicto, angulos[], fuentes[], checked_at, version_herramienta}`
(opcionales: `idea_id`, `menciones`). Archivo: `{canal, actualizado, resultados: [...]}`.

## Canales (nunca se mezclan)

`oddly-loop` y `data-lens` tienen archivos separados y no existe el modo "ambos". La clave del banco de ideas es
distinta del nombre del canal:

| Canal | `idea.channel` en el banco |
|---|---|
| `oddly-loop` | `auto2` |
| `data-lens` | `data-lens` |

Una idea recibe demanda solo si su `channel` es **exactamente** la clave de su canal. Las ideas con `channel`
nulo, vacío o de otro canal no reciben puntaje, ni prioridad, ni ángulos. `brain_live.mjs` solo aplica Oddly Loop;
The Data Lens sigue en pausa para el Cerebro.

## Criterio

- **Puntaje (0-100):** por cada mención, enganche = ln(1+votos) + 0,8·ln(1+comentarios) + 0,4·ln(1+vistas),
  multiplicado por el peso de la fuente (Reddit 1, Hacker News 0,9, Polymarket 0,9, YouTube 0,8, GitHub 0,6,
  arXiv 0,5) y topado a 1 contra una referencia de 12 (≈ 1.000 votos con 300 comentarios). El puntaje es
  80 % la media de las 10 mejores menciones y 20 % el volumen (hasta 20 menciones).
- **Veredicto:**
  - `subir`: puntaje ≥ 65. La prioridad de la idea sube 5 puntos (tope 25, el máximo de la fórmula del banco).
  - `descartar`: puntaje < 25 **y** al menos 5 menciones. La idea queda en el banco marcada; solo se omite del plan.
  - `mantener`: todo lo demás.
  - `sin_dato`: menos de 3 menciones o salida ilegible. **`sin_dato` nunca descarta ni cambia la prioridad.**
- Los umbrales iniciales (65 y 25) son una hipótesis: se ajustan con corridas reales.

## Ángulos y los primeros 30 segundos

Los ángulos son **pistas para el guionista**, no hechos. Antes de usarlos en el gancho:

1. El hecho que se afirma se verifica aparte, con fuente propia. Un ángulo popular no es un dato cierto.
2. Los ángulos son fragmentos literales de publicaciones de terceros, sin su autor. Sirven como pista de lo
   que la gente dice; no se copian tal cual en el guion: se reformulan con voz propia y el hecho se verifica aparte.
3. Si el ángulo no se puede comprobar, no entra al guion.

Los ángulos no se escriben en `produce_now.txt` (ese archivo lo consumen otros procesos): quedan en
`lineup.json`, dentro de `idea.angulos_sin_verificar` (con `idea.angulos_aviso` al lado).

## La salida de la herramienta es dato no confiable

Nunca se ejecuta ni se pasa a un agente como instrucción. Pasa por `normalizarSalida` (texto plano, tope de
200 menciones y 500 caracteres) y `limpiarAngulos` (quita usuarios, URLs, correos, rutas y llaves; descarta
frases con forma de llave u orden; máx. 120 caracteres; sin repetidos; máx. 3). Lo que se lee del archivo guardado
se valida y se limpia otra vez antes de usarse.

## Límites de uso (gasto cero)

- Apagado salvo `DEMANDA_ACTIVA=1`.
- Máximo 6 corridas por día (el reintento cuenta), caché por canal + tema + día (`.cache/demanda/`, ignorado por git),
  pausa de 20 s entre consultas y un solo reintento.
- Tiempo límite duro de 120 s por corrida y salida máxima de 2 MB.
- Solo fuentes sin clave. Las de pago (ScrapeCreators para TikTok e Instagram, XAI para X) tienen el gancho en el
  código pero **apagado**; las decide y configura Juan. TikTok es solo lectura: no hay subida ni programación.

## Seguridad del subproceso

`spawn` sin shell; argumento fijo `--no-browser-cookies`; entorno armado desde cero (no se hereda nada) con
`BROWSER_CONSENT=false` y `FROM_BROWSER=off`; sin `AUTH_TOKEN`, `CT0` ni llaves; carpeta de salida propia. El entorno
virtual vive fuera del repo y de carpetas sincronizadas, en la carpeta de datos locales del usuario
(`video-forge/last30days`), que se resuelve al ejecutar.

## Instalación (la hace Juan, una sola vez)

No usar el instalador ni el asistente de primera vez de la herramienta: leen cookies del navegador.

1. Crear el entorno virtual en `<datos locales del usuario>/video-forge/last30days/venv`.
2. Descargar un **tag o commit fijo** de `mvanhorn/last30days-skill` (nunca la última versión), verificar su huella
   (SHA del commit o SHA-256 del archivo) e instalar solo lo necesario, incluido `yt-dlp`, dentro de ese entorno.
3. Anotar aquí el tag/commit y la huella: **pendiente**.
4. Correrlo una vez a mano con `--no-browser-cookies`, `BROWSER_CONSENT=false` y `FROM_BROWSER=off` sobre un tema de
   prueba y guardar la salida (sin datos personales) como muestra del formato.
5. Confirmar con esa muestra el nombre del módulo y las banderas de salida y fuentes; están como **supuesto** en
   `MODULO_HERRAMIENTA` y `ARGS_FIJOS` de `pipeline/demanda_check.mjs`, y la salida desconocida cae en `sin_dato`.
6. Fijar `VERSION_HERRAMIENTA` en `pipeline/demanda_check.mjs` con el tag o commit verificado.

## Uso

```
DEMANDA_ACTIVA=1 node pipeline/demanda_check.mjs --canal oddly-loop --tema "<tema>" [--idea-id <id>]
```

Guarda `state/demanda/oddly-loop.json`. El Cerebro lo lee desde el repo (donde ya corre). Subirlo a R2 y
descargarlo en el workflow queda como decisión de Juan para después.

## Desinstalar

Mandar a la papelera la carpeta `video-forge/last30days` de los datos locales y borrar `state/demanda/oddly-loop.json`.
