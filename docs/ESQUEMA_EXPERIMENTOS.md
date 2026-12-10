# Esquema común de experimentos (v1)

Contrato entre video-forge (Node) y Signal Halo Studio (Python). Cada proyecto lo implementa por su cuenta.
**Lógica sí, datos no.**

## Qué es cada objeto

| Objeto | Qué es | Archivo |
|---|---|---|
| Episodio | Un video medido de un canal: hechos, métricas y las variables que se probaron | `contracts/experimentos/episodio.schema.json` |
| Cohorte | Un A/B por grupos de una sola variable: dos variantes y lo medido en cada una | `contracts/experimentos/cohorte.schema.json` |
| Veredicto | La decisión de una cohorte: `RUNNING`, `INCONCLUSIVE` o `WINNER:<variante>` | `contracts/experimentos/veredicto.schema.json` |

Los nombres de campos son los que video-forge ya produce (`video_id`, `vs_baseline_pct`, `verdict`, `lift`,
`confidence`…), más `schema_version` y `channel`. Así no se toca el pipeline ni lo que ya está en R2.

## Lógica sí, datos no

Se comparte: el formato de los objetos, la lógica pura (A/B por grupos, Thompson, ganchos, retención,
reglas de evidencia) y los vectores de prueba **inventados**.

Nunca se comparte entre proyectos:
- archivos de aprendizaje (hipótesis, scores, memoria de ganchos);
- llaves, tokens o credenciales;
- horarios de publicación;
- pedidos (prompts) a los modelos;
- IDs de video, vistas o cifras reales de un canal.

## Regla de canal único

`channel` es obligatorio y lleva prefijo de proyecto: `video-forge/oddly`, `studio/signal-halo`
(patrón `^[a-z0-9-]+/[a-z0-9_-]+$`). Una cohorte o un veredicto solo puede juntar episodios de **un** canal.
`validate` no detecta el cruce por sí solo y `toCohorte`/`toVeredicto` no llaman a `sameChannel`: quien arma la
cohorte debe llamar `sameChannel(episodios)` (`pipeline/lib/experiment_schema.mjs`) antes de medir y rechazar si da falso.

## Madurez (`mature`)

`mature` es obligatorio y decide quién entra al A/B. `buildEpisode` no lo calcula, así que `toEpisodio` **no lo
supone**: lo toma de `extra.mature` (o de `episode.mature`) solo si es booleano; si no, queda sin definir y `validate`
responde "mature: falta". Regla de video-forge (`pipeline/lib/video_score.mjs`): maduro = **5 días o más** desde la
publicación **y 50 vistas o más**. Un Short de 1 día con 3 vistas es `mature: false`. Studio aplica su propia regla
y la declara en su episodio.

## Del episodio del esquema al A/B

El episodio anida `variables.hook_type` y `metrics.vs_baseline_pct`, mientras que `runExperiment` (`ab_test.mjs`)
lee campos planos (`hook_type`, `vs_baseline_pct`, `mature`, `niche`). Un episodio sin aplanar deja los grupos vacíos
y el resultado es `RUNNING` sin error: aplanar antes de llamar a `runExperiment`. `toEpisodio` acepta `extra.hook_type`
porque `buildEpisode` lo deja siempre en null.

## Idioma de los ganchos

Las palabras clave de `classifyHook` están en inglés. Un título en español sin signos ("Por qué gritó así") da
`statement`. Si Studio titula en español, su biblioteca de ganchos saldría sesgada aunque el port sea exacto:
decisión aparte para T-024b, no se cambia aquí.

## Versionado

`schema_version` es `"1"`. Los campos nuevos van en la v2 sin romper la v1; un lector de v1 ignora lo que no conoce.

## Vectores de referencia

`contracts/experimentos/vectores/*.json`: un archivo por módulo (`retention_calc`, `hook_calc`, `evidence_rules`,
`ab_test`, `decision`) y `redondeo.json`. Todo inventado (`vid-001`…, canales de ejemplo, cifras sin relación con
ningún canal). Cada caso es `{nombre, funcion, entrada, esperado, tolerancia?, generador?}`:

- `entrada` es la lista de argumentos. `{"$rng": 42}` dentro de una entrada significa "el generador `rng(42)`".
- `generador: N` significa que la función devuelve un generador; se llama N veces y se compara la lista.
- `esperado` se compara **exacto** (mismas claves, mismos valores). Un campo ausente en el JSON debe estar ausente
  en la salida (por ejemplo `decide` con una sola variante no trae `lift` ni `confidence`).
- `tolerancia` solo existe en `sampleBeta` (ver abajo).

`tests/contrato_vectores.test.mjs` corre todos contra `pipeline/lib/`. Si un esperado está mal, se corrige en el
vector, nunca en la librería. Studio copia la carpeta `vectores/` a su repo y pasa los mismos casos con pytest.

## Cómo portar a Python

| Tema | JavaScript | Qué hacer en Python |
|---|---|---|
| `rng` (mulberry32) | `Math.imul` y `>>> 0` | Todo en 32 bits: enmascarar con `& 0xFFFFFFFF` después de cada suma y multiplicación. `Math.imul(a, b)` es `(a * b) & 0xFFFFFFFF` (y `\| 0` lo pasa a con signo; aquí basta mantenerlo sin signo si se enmascara igual). La semilla es `(seed >>> 0) or 1`: la semilla 0 equivale a la 1 (hay vector). El resultado es `t / 4294967296`. Debe dar **exacto**. |
| `seedFrom` (FNV-1a) | `charCodeAt(0)` de cada carácter del texto | Usar la primera unidad UTF-16 del carácter: para un carácter fuera del plano básico (emoji) es el sustituto alto (`0xD800 + ((cp - 0x10000) >> 10)`), no `ord`. Hay vectores con `é` y `😀`. Multiplicar por 16777619 y enmascarar a 32 bits en cada vuelta. |
| Redondeo | `Math.round` redondea los .5 hacia +infinito (12.5 → 13, -12.5 → -12) | `round()` de Python redondea a par (12.5 → 12). Usar `math.floor(x + 0.5)`. Ver `redondeo.json`. El resultado debe ser entero (`int`), no `13.0`. |
| `Number.isFinite` | `false` para texto, `null`, `undefined` | No convierte tipos: `"10"` NO es finito. En Python: `isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)`. |
| `Number(x)` | `Number(null)` es 0; `Number("x")` es NaN | `measure` hace `Number(valor)` y descarta los NaN: un `null` cuenta como **0**, un texto no numérico o un campo ausente se descarta. Hay un vector que lo fija; es el comportamiento actual de video-forge. |
| Expresiones regulares (`\b`, `\d`) en `classifyHook` | `\b` y `\d` solo reconocen caracteres ASCII (`[A-Za-z0-9_]` y `[0-9]`) | `re` de Python usa Unicode por defecto: compilar con `re.ASCII` (o `flags=re.ASCII`). Sin eso, "Doña Ana canta" da `statement` en Python y `question` en JS (hay frontera entre `do` y `ñ`). El vector "Doña Ana canta" lo fija; un port sin `re.ASCII` pasaría los demás vectores y aun así clasificaría distinto. |
| Orden de `sort` | Estable | `sorted()` de Python también es estable; usarlo sin `reverse=True` con clave negada para conservar el orden de entrada en los empates (resto de Hamilton, punto más débil). |
| Empates | `>=` en `decide` (gana la primera variante); `>` estricto en el punto más débil (gana el primero) | Respetar el operador exacto. |
| Números en texto | `25` y `25.5` | La nota de `gatherEvidence` imprime la mediana como en JS: `25`, no `25.0`. Convertir a `int` cuando no tenga decimales. |
| `proportionalByScore` / `thompsonAllocate` con `minPerArm` | El donante es el que más slots tiene (primero en caso de empate) | Mismo orden de recorrido (el orden de los candidatos). En `thompsonAllocate`, `picks` NO se corrige con `minPerArm` (solo `alloc`); hay vector. |
| `sampleBeta` (Marsaglia-Tsang con Box-Muller) | `Math.log`, `Math.cos`, `Math.sqrt` | El último decimal de `log`/`cos` puede variar entre motores. Por eso `sampleBeta` es el **único** caso con `tolerancia` (1e-9). `thompsonAllocate` solo se fija en separación clara (0.9 contra 0.1, n=50): el resultado no cambia por un decimal. |

## Ticket hermano para Studio (borrador)

**T-024b · Studio: portar a Python la lógica de experimentos de video-forge** (`ab_test`, `decision` con Thompson,
`hook_calc`, `retention_calc`, `evidence_rules`) en un módulo propio de `signal-halo-studio`.

- Copiar `contracts/experimentos/` (esquemas y `vectores/`) como **copia**, no como submódulo ni ruta compartida.
- pytest que recorra los vectores y compare exacto; `tolerancia` solo en `sampleBeta`.
- Validar las salidas con los `.schema.json` usando `jsonschema`; `channel` con prefijo `studio/…`.
- Seguir la tabla "Cómo portar" (32 bits, redondeo de JS, `isFinite` sin conversión).
- Sin leer datos, aprendizajes, llaves, horarios ni pedidos de video-forge.

## Validación

El validador propio de video-forge no usa dependencias y cubre lo que los esquemas usan: `type` (incluida la lista
con `null`), `required`, `enum`, `properties`, `additionalProperties` (como esquema), `items`, `minItems`/`maxItems`,
`pattern`, `minimum`/`maximum`. Studio puede usar `jsonschema` en Python con los mismos `.schema.json`.
