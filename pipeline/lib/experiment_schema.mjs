// experiment_schema.mjs — validador y adaptador PUROS del esquema común de experimentos (v1).
// Sin dependencias, sin red, sin R2. Nadie lo importa en producción: lo usan las pruebas y quien
// quiera validar lo que produce el pipeline. Contrato: contracts/experimentos/*.schema.json.
// Subconjunto de JSON Schema que cubre: type (texto o lista, con null), required, enum, properties,
// additionalProperties (como esquema), items, minItems/maxItems, pattern, minimum/maximum.

export const SCHEMA_VERSION = "1";

function typeOk(t, x) {
  if (t === "null") return x === null;
  if (t === "string") return typeof x === "string";
  if (t === "boolean") return typeof x === "boolean";
  if (t === "number") return typeof x === "number" && Number.isFinite(x);
  if (t === "integer") return Number.isInteger(x);
  if (t === "array") return Array.isArray(x);
  if (t === "object") return x !== null && typeof x === "object" && !Array.isArray(x);
  return false;
}

function walk(schema, x, path, errors) {
  if (!schema || typeof schema !== "object") return;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeOk(t, x))) {
      errors.push(`${path || "$"}: tipo inválido (se esperaba ${types.join("|")})`);
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(x)) {
    errors.push(`${path || "$"}: valor fuera de la lista (${schema.enum.join(", ")})`);
  }
  if (typeof x === "string" && schema.pattern && !new RegExp(schema.pattern).test(x)) {
    errors.push(`${path || "$"}: no cumple el patrón ${schema.pattern}`);
  }
  if (typeof x === "number") {
    if (schema.minimum !== undefined && x < schema.minimum) errors.push(`${path || "$"}: menor que ${schema.minimum}`);
    if (schema.maximum !== undefined && x > schema.maximum) errors.push(`${path || "$"}: mayor que ${schema.maximum}`);
  }
  if (Array.isArray(x)) {
    if (schema.minItems !== undefined && x.length < schema.minItems) errors.push(`${path || "$"}: menos de ${schema.minItems} elementos`);
    if (schema.maxItems !== undefined && x.length > schema.maxItems) errors.push(`${path || "$"}: más de ${schema.maxItems} elementos`);
    if (schema.items) x.forEach((it, i) => walk(schema.items, it, `${path}[${i}]`, errors));
  }
  if (typeOk("object", x)) {
    for (const k of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(x, k) || x[k] === undefined) errors.push(`${path ? path + "." : ""}${k}: falta`);
    }
    const props = schema.properties || {};
    for (const [k, sub] of Object.entries(props)) {
      if (Object.prototype.hasOwnProperty.call(x, k) && x[k] !== undefined) walk(sub, x[k], path ? `${path}.${k}` : k, errors);
    }
    if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
      for (const [k, v] of Object.entries(x)) {
        if (!(k in props)) walk(schema.additionalProperties, v, path ? `${path}.${k}` : k, errors);
      }
    }
  }
}

// Devuelve { ok, errors[] }.
export function validate(schema, obj) {
  const errors = [];
  walk(schema, obj, "", errors);
  return { ok: errors.length === 0, errors };
}

// ¿Todos los elementos son del mismo canal? Vacío -> true. Sin canal -> false.
export function sameChannel(items) {
  const list = items || [];
  if (!list.length) return true;
  const first = list[0] && list[0].channel;
  if (typeof first !== "string" || !first) return false;
  return list.every((i) => i && i.channel === first);
}

const numOrNull = (x) => (x != null && Number.isFinite(Number(x)) ? Number(x) : null);

// Salida de buildEpisode -> episodio del esquema. extra: { hook_score, early_drop_pct, mature, hook_type }.
// Madurez: buildEpisode NO la calcula, así que no se supone. Se toma de extra.mature o e.mature solo si es
// booleano; si no, queda sin definir y validate responde "mature: falta". Regla de video-forge (video_score.mjs):
// maduro = 5 días o más de publicado Y 50 vistas o más.
export function toEpisodio(episode, channel, extra = {}) {
  const e = episode || {};
  const mature = typeof extra.mature === "boolean" ? extra.mature : typeof e.mature === "boolean" ? e.mature : undefined;
  return {
    schema_version: SCHEMA_VERSION,
    channel,
    video_id: e.video_id,
    published_at: e.published_at || null,
    format: e.format,
    seconds: Number(e.seconds) || 0,
    mature,
    metrics: {
      views: numOrNull(e.views),
      vpd: numOrNull(e.vpd),
      vs_baseline_pct: numOrNull(e.vs_baseline_pct),
      hook_score: numOrNull(extra.hook_score),
      early_drop_pct: numOrNull(extra.early_drop_pct),
    },
    variables: {
      hook_type: e.hook_type || extra.hook_type || null,
      variant: e.variant || null,
      niche: e.niche || null,
      topic: e.topic || null,
    },
  };
}

// exp: { id, variable, metric, variants, niche?, min_per_variant, min_lift } + measured -> cohorte.
export function toCohorte(exp, measured, channel) {
  const x = exp || {};
  return {
    schema_version: SCHEMA_VERSION,
    channel,
    id: x.id,
    variable: x.variable,
    metric: x.metric,
    variants: (x.variants || []).slice(0, 2),
    niche: x.niche || null,
    min_per_variant: x.min_per_variant != null ? x.min_per_variant : 4,
    min_lift: x.min_lift != null ? x.min_lift : 20,
    measured: measured || {},
  };
}

// Resultado de runExperiment -> veredicto.
export function toVeredicto(result, channel, decidedAt) {
  const r = result || {};
  return {
    schema_version: SCHEMA_VERSION,
    channel,
    id: r.id,
    verdict: r.verdict,
    leader: r.leader != null ? r.leader : null,
    lift: r.lift != null ? r.lift : null,
    confidence: r.confidence != null ? r.confidence : null,
    reason: r.reason || "",
    decided_at: decidedAt,
  };
}
