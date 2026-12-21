# Plan — video-forge

Actualizado: 2026-12-21 · Estado: **activo** (Oddly Loop) · **en pausa** (The Data Lens, solo métricas)

El cómo está en el [README](README.md) y en [`docs/`](docs/). Este archivo dice dónde está el proyecto y qué sigue.

## De qué trata

Una fábrica de Shorts de YouTube que corre sola en la nube, sin PC ni servidor: escribe el guion, narra, ensambla, verifica licencias, sube, programa, mide y decide qué producir después. Alimenta dos canales separados de punta a punta:

- **Oddly Loop** (`@oddlyloophq`): ASMR y satisfying con fuentes licenciadas. Full-auto. **Es el foco.**
- **The Data Lens** (`@TheDataLensHQ`): historia y datos. Producción apagada desde el 2026-10-04 (#167); se re-pivota a clipping fuera de este repo. Aquí solo se sigue midiendo.

Meta: que Oddly encuentre un formato que el algoritmo distribuya. YPP es la consecuencia, no el plan.

## Cómo funciona hoy

| Paso | Dónde | Cuándo |
|---|---|---|
| Cerebro: juzga decisiones vencidas y arma el plan de hoy y mañana | `brain_live.yml` → `pipeline/brain_live.mjs`, `pipeline/lib/lineup.mjs` | cada 2 h |
| Cadencia por nicho (satisfying 6 + animales 6, alternando variantes) | `daily_oddly.yml`, estado vivo en R2 `channel/auto2/cadence.json` | diario |
| Producción: guion (Gemini) → voz (Kokoro) → clips → ensamblaje | `produce_oddly.yml`, `compilation_script.mjs`, `build_compilation.mjs` | lo dispara el cerebro |
| Puerta de licencias | `compliance_check.mjs` + `channel/auto2/sources.seed.json` | antes de subir |
| Subida privada + mejor franja libre | `youtube_upload.mjs`, `best_slot.mjs` | tras producir |
| Medición: episodios, score, A/B, retención | `episodes.yml` y la cadena diaria (ver README) | diario |
| Retención por video de TODOS los Shorts (% visto, segundos vistos, vistas engaged) además de las 15 curvas | `retention.yml` → `retention.mjs` (`per_video` en `channel/retention.json` y `channel/auto2/retention.json`) → episodios y score | diario |
| Biblioteca de ganchos medida (solo Oddly): plantilla, n, tasa de hits, lift, % visto, usar/evitar | `hooks.yml` → `hook_library.mjs` → R2 `channel/auto2/hook_library.json`; la leen `compilation_script.mjs` y el banco de creativos | diario |
| Mando e interfaz | Worker `bot/` + Mini App en Telegram; R2 `video-forge` es la memoria | siempre |

La fuente de verdad del estado es **R2**, no el repo: `channel/auto2/state.json` (Oddly) y `channel/state.json` (Data Lens). Los `*.seed.json` del repo solo se usan si R2 no responde.

## Qué se necesita

- **GitHub Actions**: el repo es público, los minutos no cuestan.
- **Cloudflare** (plan gratis): Worker del bot + R2. La cuenta tiene un tope de 5 cron triggers (hoy se usan 3).
- **YouTube Data API**: OAuth por canal (`YT_*` Data Lens, `YT2_*` Oddly). El refresh token no caduca porque la app está "In production".
- **IA gratis**: Gemini (`GEMINI_API_KEY`, `GEMINI_API_KEY2`), con Groq, OpenRouter, Workers AI, Cerebras y SambaNova como respaldo (GitHub Models se quitó); Kokoro para la voz.
- **Fuentes de clips**: Pexels, Pixabay, NASA, Wikimedia, Archive, Freesound.
- **Telegram**: `TELEGRAM_BOT_TOKEN`, `OWNER_CHAT_ID`.
- **`GH_TOKEN`** (PAT): encadena workflows por `workflow_dispatch`.
- Costo mensual: **0**.

## Cómo debe funcionar

- Oddly produce y programa a diario sin intervención, con cola de 1–2 días y 2 piezas por hora como tope.
- Cada pieza queda como decisión con métrica, plazo y criterio; el cerebro la juzga sola.
- El cerebro decide por aritmética: si el volumen no alcanza la meta, pide **cambiar el formato**, no producir más.
- Ninguna conclusión con muestra chica: menos de 5 videos por brazo = "todavía no se sabe".
- Si algo falla, se nota: workflow rojo o aviso en Telegram, nunca un verde que no hizo nada.

**Señal de que va bien:** el A/B de formato da ganador y la mediana de vistas por Short sube de las ~46 actuales (al 2026-10-03).

## Qué se hizo

| Fecha | Qué | PR |
|---|---|---|
| 2026-09-10/14 | Brain OS fases 0–4, AI OS en Telegram, cerebro en vivo, pausa de Data Lens | #57–#117 |
| 2026-09-29 | Shorts finales y su plan por cron, con guardas contra duplicados | #147–#149 |
| 2026-09-29 | LICENSE Apache 2.0 completo (estaba truncado) | #150 |
| 2026-10-03 | Cerebro: volumen vs formato por aritmética; subtítulos que ya no se cortan | #157 |
| 2026-10-03 | **Experimento de formato** `un_hecho` vs lista (narrado), en el mismo nicho | #158, #159 |
| 2026-10-03 | Outliers corregidos por tasa base; veredicto honesto; aviso de muestra chica | #160, #161 |
| 2026-10-03 | Antiduplicados de títulos (Oddly y Data Lens) | #162, #163 |
| 2026-10-04 | Inventario de Data Lens desde `state.json`; largos arreglados y apagados a propósito | #164–#166 |
| 2026-10-04 | Data Lens fuera del foco: producción apagada, cerebro solo para Oddly | #167, #168 |
| 2026-10-08 | `episodes.yml` volvió a correr (llevaba 2 días caído) + test que valida el bash de los workflows | #172, #174 |
| 2026-10-09/10 | El plan ya no tapa franjas de animales con satisfying; `un_hecho` sin ideas de lista | #175, #176 |
| 2026-10-22 | #151 (`uploadLimitExceeded`) cerrado: no se repitió en más de 100 corridas a 12 Shorts/día | — |
| 2026-10-24 | `clipper/` apagado: su filtro de licencia dejaba pasar material ajeno | — |
| 2026-11-09 | README bilingüe; docs de decisiones, operación y producto (historias, flujos, datos) | #234 |
| 2026-11 | **Veredicto del A/B de formato:** ganó `un_hecho` (n6 vs n8, mediana +733 pts en animales); se escala y se prueba en satisfying | #191 |
| 2026-11-27 | **T-016, Oddly sin riesgos con YouTube.** Decidido el 27-nov y hecho el 29-nov. (1) Fuera la pista CC-BY de Kevin MacLeod: la cama de fondo la genera `ambient_bed.mjs` y entra al manifiesto con licencia `original`. Una música sin `music.json` queda `unknown` y la puerta la bloquea. (2) Las banderas de transformación se calculan (`lib/transformacion.mjs`) y los clips sueltos `clip_*` quedan bloqueados a propósito. (3) `trend_oddly` sale por `produce_oddly` con `un_hecho` y `tendencia_global`. (4) Tags por nicho (`lib/oddly_tags.mjs`), animales sin `#asmr`, y el canal se presenta como datos de animales (aplicar con `set_oddly_branding.yml`; la marca anterior queda en `channel.anterior.json`). (5) `produccion_24h` ya no cuenta como "sin video" las corridas en tope | T-016 |
| 2026-12-12 | **Esquema común de experimentos (v1):** contrato JSON, validador y vectores de referencia para portar la lógica a Python sin compartir datos (`docs/ESQUEMA_EXPERIMENTOS.md`, T-024) | — |
| 2026-12-12 | **Validar demanda antes de producir (apagado por defecto):** `demanda_check.mjs` consulta last30days aislado y sin claves y marca los ángulos sin verificar (`docs/DEMANDA.md`, T-066) | — |
| 2026-12-21 | **T-037, ffmpeg y ffprobe sin shell.** Los scripts de `pipeline/` llaman a ffmpeg/ffprobe con arreglos de argumentos por `shared/ffmpeg.mjs` (`execFileSync`, sin shell), y `radar_scan` pasa `gh` y `git` igual. Pruebas de argumentos en `tests/ffmpeg_args.test.mjs` y candado en `tests/sin_shell.test.mjs`. `qa_check.probe` ahora recibe un arreglo. `pipeline/tts_kokoro_simple.py` llama a ffmpeg con `subprocess.run` y arreglo, y el candado también revisa los `.py` de `pipeline/` | T-037 |
| 2026-12-13 | Oddly: tarjeta de gancho 0–2,5 s atada al experimento (apagada en `sensory`; en 9:16 los subtítulos esperan a que se vaya; sin frase entera que quepa, no hay tarjeta); el guion aprende solo de patrones con lift ≥ 1,3 y n ≥ 3, no del top por vistas/día | T-017 |

## Qué falta

En orden de ataque (triaje de issues del 2026-12-11):

- [x] **`shorts_plan.yml`** — resuelto en #264: se quitó el cron y ya no falla si falta `timing.json`.
- [ ] **Radar con Gemini.** Antes daba 404 (modelo retirado) y 429; el último barrido (8-dic) salió en verde, así que primero confirmar si sigue fallando. Sin issue todavía.
- [ ] #180: descubribilidad en GitHub (topics, About, social preview). Es lo único que ataca el problema de negocio.
- [ ] #144: Kokoro solo con ONNX, sin PyTorch (6 workflows lo usan).
- [ ] #152: CLI de HyperFrames pineada en 0.7.68; solo con prueba de render frame por frame, en su propio ticket.
- [ ] #266: observabilidad de la Factory con Axiom (prioridad baja).
- [ ] #271: AI Foley con video-a-audio (idea, prioridad baja).

**Propuestos para cerrar (pendiente de Juan):** #255 (SambaNova ya está en `pipeline/llm.mjs`; GitHub Models se quitó a propósito), #179 (pide GPU; el proyecto cuesta 0), #181 (Actions ya usa ffmpeg nativo), #246 (`pipeline/ab_tests.mjs` solo mide cohortes de formato; en Shorts la miniatura pesa poco y YouTube ya trae su prueba nativa), #254 (apunta a `clipper/`, apagado desde el 2026-10-24), #245 (el radar es un script en Actions; no hay servidores MCP que conectar), #256 (encuestas con Playwright sobre YouTube Studio: frágil y contra sus términos). Cuando Juan los cierre, pasan a "Ya cerrados".

Ya cerrados desde la versión anterior de este plan: #151, #153, #143, #145, #146, #122, #123, #132, #133, #134, #45, #187 y #190.

**Pendientes de T-037**
- `pipeline/radar_implement.mjs:266` corre comandos de npm y ruff que necesitan shell (textos fijos): ticket aparte si se quiere cerrar.
- `.github/workflows/render_phased.yml:70` sigue armando ffmpeg como texto con `execSync`; quedó fuera de alcance y CodeQL podría marcarlo.
- Reforzar el candado `tests/sin_shell.test.mjs`: prohibir `exec` de `child_process` y aceptar solo `shell: false`.
- Mezclar `shared/ffmpeg.mjs` dispara `deploy-bot.yml` por el filtro `shared/**`; excluirlo con `!shared/ffmpeg.mjs` si molesta.

**Depende de Juan**
- Correr un corto de punta a punta (por ejemplo `build_short`) y comprobar que sale igual; revisar CodeQL en el PR.
- Corrida privada de `produce_oddly` (`publish=no`) para revisar la tarjeta de gancho a 1,0 s y 3,0 s y el manifiesto.
- En el brazo `sensory` el subtítulo del beat 1 sigue saliendo desde el segundo 0: decidir si también se oculta (la revisión creativa recomienda ocultarlo).
- En la corrida privada, mirar en el log de Actions (paso «Ensamblar la compilacion») la línea `Manifiesto gancho:`; el archivo `compilation_manifest.json` se pierde con el runner. Trae `hook_card`, `hook_arm`, el texto y `hook_card_delayed_subtitles`: con `hidden: true` el clip acabó antes de 2,5 s y ese subtítulo no llegó a salir. Con brazo `data`, `hook_card_has_number: false` quiere decir que la tarjeta salió sin número.
- Decidir qué pasa con The Data Lens tras el clipping: reactivar, dejar solo métricas o cerrar.
- Encender los largos si algún día se quieren: `channel/largos.json` → `"activo": true`.

## Trampas conocidas

- **La verdad está en R2.** `sync_cadence.yml` pisa la cadencia viva con el seed del repo: poner el seed al día **antes** de dispararlo.
- **Un "success" no prueba nada.** Hay que leer el log. Ojo al buscar en logs de Actions: incluyen la definición de cada comando (parece que todo corrió) y `429` aparece dentro de las marcas de tiempo.
- **Workflows deshabilitados desde la interfaz** no se arreglan editando el YAML: hay que habilitarlos (`gh workflow enable`).
- **YAML válido no es bash válido.** `tests/workflows_bash.test.mjs` pasa cada `run:` por `bash -n`.
- **`inventory_cache.json` no es fuente**: lo escribe el bot solo al abrir la app y 7 workflows lo borran a propósito.
- **Los tests deben usar la forma real de los datos.** En `state.json`, `shorts` es un conteo, no una lista.
- **Protección de `main`**: rama al día (`strict`) y conversaciones resueltas; CodeQL abre hilos que bloquean el merge.
- **ffmpeg y ffprobe se llaman sin shell:** por `shared/ffmpeg.mjs`, con `execFileSync` y arreglo (`ambient_bed.mjs`, `build_compilation.mjs`) o con `subprocess.run` y arreglo (`tts_kokoro_simple.py`). `tests/sin_shell.test.mjs` falla si vuelve un `execSync` con plantilla o un `shell: true` en `pipeline/` o `shared/`, o un `os.system`, `os.popen` o `shell=True` en los `.py` de `pipeline/`.
- **Los dos canales nunca comparten** estado, credenciales ni agendado.
