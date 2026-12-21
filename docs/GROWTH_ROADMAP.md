# Sistema de crecimiento (Oddly Loop + The Data Lens)

Cómo el sistema decide qué producir y qué escalar. Objetivo: **llegar a monetizar** por la ruta de
Shorts (10M vistas en 90 días) o la estándar (1.000 subs + 4.000 h). El ciclo es
`investigar → idear → priorizar → crear → publicar → medir → analizar → aprender → iterar → escalar`,
y cada paso vive en un workflow. Todo en la nube (GitHub Actions + R2 + Telegram).

## Fase 0 — Base (hecho)
- Auto-optimizador de Oddly (`rebalance_oddly.mjs` + `oddly_niche_review.yml`, lunes): cadencia por datos, sube ganador, corta flojo, slot de experimento.
- **El Cerebro** (`channel_brain.mjs` + `channel_brain.yml`, diario): salud de los 2 canales, mide qué rinde, escala a "reestructurar" si nada funciona. No producir masivo sin probar.
- The Data Lens **pivotado** (nicho $ saturado → 3 formatos: rankings / relatable / escala), `direction.json` configurable; viejo oculto.
- **Mis Clips**: subir video IA desde la Mini App → SEO IA → Oddly → programa → playlist.
- **Resumen** (ventana principal): los 2 canales de un vistazo + 👀 pendientes por aprobar + 🎯 meta de monetización con ritmo.

## Fase 1 — Growth Radar (hecho)
Investigación semanal (GitHub Actions + Gemini con búsqueda): tendencias, competencia, **OUTLIERS**, algoritmo/políticas, IA/contenido reutilizado, **verificar requisitos YPP actuales**. Clasifica por evidencia (OFICIAL/FUERTE/EXPERIMENTAL/HIPÓTESIS/RUMOR) y propone **experimentos** (hipótesis · variable · métrica · criterio de éxito). → Telegram + R2 + alimenta al Cerebro.
- Archivos: `pipeline/growth_radar.mjs`, `.github/workflows/growth_radar.yml`, `channel/growth_radar.json` (R2).

## Fase 2 — Score universal y matriz de outliers (hecho)
- `lib/video_score.mjs` + `video_scores.mjs` (en `episodes.yml`): score 0-100 por video (rendimiento vs baseline + retención/hook + engagement, ponderado por confianza) → veredicto **SCALE / ITERATE / TEST_AGAIN / STOP**.
- **Outliers propios** (`findOutliers`): maduros con vistas suficientes que superan la mediana → extrae patrón (hook/formato) → sugiere experimento. R2: `channel/scores.json` + `channel/auto2/scores.json`.
- **El guion de Oddly aprende de ahí** (`oddly_learn.mjs`, variable `ODDLY_LEARN` en `produce_oddly.yml`): solo de un patrón con lift ≥ 1,3 y n ≥ 3 en `channel/auto2/scores.json`; sin patrón, prompt base. Antes imitaba el top 5 por vistas/día.

## Fase 3 — A/B sistemático y banco de creativos (hecho)
- **Banco de creativos** (`lib/creative_bank.mjs`): ideas/hooks/títulos con estado (BACKLOG→TESTING→WINNER/KILLED) y prioridad `IMPACTO × PROBABILIDAD × VELOCIDAD ÷ COSTE` → P0/P1/P2/P3/KILL. Se auto-siembra desde los outliers de Fase 2. R2: `channel/brain/creative_bank.json`.
- **A/B por cohortes** (`lib/ab_test.mjs` + `ab_tests.mjs` en `episodes.yml`): una variable a la vez (hook), sobre videos REALES ya scoreados; agrupa por variante, mide vs baseline, decide GANADOR con muestra+lift (sin p-values falsos). R2: `channel/*/ab_tests.json`.
- **Reporte semanal de experimentos** (`lib/experiment_report.mjs` + `experiment_report.yml`, domingos): ensambla monetización/veredictos/ganadores/outliers/hipótesis/**A/B**/próximo-a-probar/plan → Telegram + `channel/*/experiment_report.json`.
- **Retención por video de todos los Shorts** (`retention.mjs`, `lib/retention_calc.mjs`): además de las 15 curvas, una consulta `dimensions=video` paginada (tope 1.000) trae `views`, `engagedViews`, `averageViewDuration` y `averageViewPercentage` de cada Short → `per_video` + `availability`. Columnas leídas por nombre; si `engagedViews` o el filtro de Shorts no se aceptan, hay respaldo y el dato queda en null. Los episodios y el score llevan `avg_view_pct`, `avg_view_sec` y `engaged_views`; sin curva, el % visto entra al score, pero **la puerta SCALE sigue mirando solo la curva**.
- **Avance YPP con vistas engaged** (`ypp_metrics.mjs`, `lib/ypp.mjs` → `pickShortsViews`): `shorts_views_90d` y su ritmo de 28 días usan `engagedViews` cuando la API lo da (lo más cercano a las "qualified Shorts views"); `shorts_views_basis` dice la base y las crudas van en `*_raw`.
- **Biblioteca de ganchos medida, solo Oddly** (`lib/hook_library.mjs` + `hook_library.mjs` en `hooks.yml` → `channel/auto2/hook_library.json`): agrupa los Shorts maduros (≥5 días, ≥50 vistas) por plantilla (`why_question`, `what_happens`, `how_question`, `other_question`, `number_list`, `curiosity`, `contrast`, `statement`). Hit = ≥ +30 % sobre la mediana (el umbral de SCALE). Por plantilla: n, hits, tasa de hits, **lift sobre la tasa base del canal**, % visto y segundos. Estado `usar` (n≥5 y lift≥1.3), `evitar` (n≥5 y lift≤0.7), `probando` (n<5) o `neutral`. El guionista (`compilation_script.mjs`) recibe un bloque USAR/EVITAR que solo trae descripciones fijas y números, nunca títulos ni texto de R2, y respeta el A/B: no menciona la lista en "narrado" y en "puro" solo sugiere preguntas. El banco de Oddly (`seedFromHookLibrary`) siembra las plantillas `usar` y caduca las que pasan a `evitar`, sin tocar ideas de otro canal.

## Fase 4 — Alertas (hecho)
- `lib/alerts.mjs` + `alerts.mjs` + `alerts.yml` (diario): reglas puras sobre la memoria existente — **crecimiento cayendo** (subs/vistas 7d vs 7d previos), **saturación de formato** (cohorte reciente vs vieja), **dependencia de un nicho** (concentración del reparto), **pipeline parado** (sin publicar hace >4d), **meta atrasada**. Avisa por Telegram SOLO warn/critical (sin ruido). R2: `channel/*/alerts.json`.
- Pendiente (necesita datos que aún no guardamos): caída de retención/CTR con histórico propio, competidor acelerando, "reutilizado".

## Fase 5 — Cruce de evidencia externa e interna (hecho)
- `lib/cross_validate.mjs` + `cross_validate.mjs` + `cross_validate.yml` (domingos): cruza el **Growth Radar** (externo, `channel/growth_radar.json`) con la **evidencia interna** medida (hipótesis + A/B + outliers) por canal. Extrae afirmaciones tagueadas por evidencia, las matchea por keywords (sinónimos ES/EN de las palancas) y clasifica **CONFIRMADA / PROBABLE / CONTRADICTORIA / REQUIERE_EXPERIMENTO / INCIERTA**. Avisa por Telegram lo accionable → `channel/*/cross_validation.json`. Nunca da por cierto un "hack" externo sin cruzarlo con datos.

Las fases 0 a 5 están en producción. Lo que falta de cada una queda anotado en su propia sección.

## Reglas permanentes
- **Investigar antes de recomendar** (fuentes oficiales primero) y verificar lo ACTUAL (YouTube cambia).
- **No enamorarse de ideas**: decide por datos (KEEP/ITERATE/KILL).
- **Nada de atajos destructivos** (bots, views/subs comprados, contenido robado, reuploads sin transformación, evadir políticas). Crecimiento agresivo pero sostenible.
- **Cada publicación** debe dar WIN / LEARNING / SIGNAL; si no, analizar por qué.
- **Series > videos sueltos** cuando conviertan mejor.
- **Nunca "esto se hará viral"**: se habla de potencial, probabilidad y evidencia.
