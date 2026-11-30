// Units/quantities wire-node layer (ROADMAP 2.4 P3; relates to
// concept-model#104's units model + glossarist-server#32's unit/quantity
// item classes).
//
// The units tenants (si-units, si-quantities) publish register items as
// JSON-LD nodes typed `skos:Concept + gloss:Concept + qudt:Unit` (units)
// or `… + qudt:QuantityKind` (quantity kinds) — the deployed tenant wire
// shape. Names, external codes and counterpart links ride the SKOS
// predicates the classes carry (concept-model ontologies/units.ttl:
// skos:prefLabel / skos:notation / skos:exactMatch; QUDT stays external —
// mapped, never restated). `localizations` is the tenant's non-RDF
// ingest-compat mirror (per the tenant builder: "not an RDF term;
// ignored by JSON-LD processors").
//
// This module turns such nodes into RDF/JS quads so the units projection
// reuses the SAME document writers as the glossary path (no second
// serialization shape), plus typed field accessors for the CSV projection.

import type { Quad, Quad_Object } from '@rdfjs/types';
import { PREFIXES } from './prefixes.js';
import { resolveIri, RDF_TYPE } from './curie.js';
import { namedNode, literal, quad } from './terms.js';
import { InvalidInputError } from '../errors.js';

/** QUDT 2.x schema namespace. External by design (units.ttl maps the
 * qudt counterparts via skos:exactMatch and never restates them); this is
 * a canonical vocabulary namespace, not deployment configuration. */
export const QUDT_SCHEMA_NS = 'http://qudt.org/schema/qudt/';

/** The canonical prefix map extended with the one external namespace the
 * units wire data uses. The generated PREFIXES map itself stays untouched
 * (no qudt binding in the canonical context — units.ttl full-IRI rule). */
export const UNITS_PREFIXES: Record<string, string> = Object.freeze({
  ...PREFIXES,
  qudt: QUDT_SCHEMA_NS,
});

/** Item-type IRIs that mark a register entry as a units-module item: the
 * deployed tenant typing (qudt:Unit / qudt:QuantityKind) plus the
 * gloss-local classes units.ttl declares (gloss:Unit / gloss:QuantityKind /
 * gloss:UnitPrefix — the migration target when tenant data moves off the
 * qudt type tags). Detection is by expanded IRI, so CURIE and full-IRI
 * `@type` values both match. */
export const UNITS_ITEM_TYPES: readonly string[] = Object.freeze([
  `${QUDT_SCHEMA_NS}Unit`,
  `${QUDT_SCHEMA_NS}QuantityKind`,
  `${PREFIXES.gloss}Unit`,
  `${PREFIXES.gloss}QuantityKind`,
  `${PREFIXES.gloss}UnitPrefix`,
]);

/** Wire shape of a units/quantity register entry (one JSON-LD node as
 * published by the units tenants: `dist/data/<register>/concepts/*.json`). */
export interface UnitsEntry {
  '@id': string;
  '@type'?: string | readonly string[];
  [key: string]: unknown;
}

/** The tenant's ingest-compat localization mirror key. Carries
 * languageCode/entryStatus/designation/sources for server ingest — it is
 * explicitly NOT an RDF term, so it never becomes quads. */
const LOCALIZATIONS_MIRROR_KEY = 'localizations';

function entryTypes(node: Record<string, unknown>): string[] {
  const t = node['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((v): v is string => typeof v === 'string');
  return [];
}

/** True when the value is a JSON-LD node whose `@type` marks it as a
 * units-module item (see UNITS_ITEM_TYPES). Concept instances and plain
 * glossary objects never carry those type tags. */
export function isUnitsEntry(value: unknown): value is UnitsEntry {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  if (typeof node['@id'] !== 'string' || node['@id'].length === 0) return false;
  return entryTypes(node).some(
    (t) => UNITS_ITEM_TYPES.includes(resolveIri(t, UNITS_PREFIXES)),
  );
}

/** Convert one units/quantity wire node to RDF/JS quads: `@id` subject,
 * `@type` triples, one triple per (predicate × value); `localizations`
 * (the non-RDF ingest mirror) and other JSON-LD keywords are skipped. */
export function* unitsNodeToQuads(node: UnitsEntry): Generator<Quad> {
  const subject = namedNode(resolveIri(node['@id'], UNITS_PREFIXES));

  for (const t of entryTypes(node)) {
    yield quad(subject, namedNode(RDF_TYPE), namedNode(resolveIri(t, UNITS_PREFIXES)));
  }

  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('@')) continue;
    if (key === LOCALIZATIONS_MIRROR_KEY) continue;
    const predicate = namedNode(resolveIri(key, UNITS_PREFIXES));
    for (const object of objectsFor(value, key)) {
      yield quad(subject, predicate, object);
    }
  }
}

function* objectsFor(value: unknown, key: string): Generator<Quad_Object> {
  if (Array.isArray(value)) {
    for (const item of value) yield* objectsFor(item, key);
    return;
  }
  if (typeof value === 'string') {
    yield literal(value);
    return;
  }
  if (typeof value === 'boolean') {
    yield literal(String(value), `${PREFIXES.xsd}boolean`);
    return;
  }
  if (typeof value === 'number') {
    yield literal(
      String(value),
      Number.isInteger(value) ? `${PREFIXES.xsd}integer` : `${PREFIXES.xsd}decimal`,
    );
    return;
  }
  if (value != null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj['@id'] === 'string') {
      yield namedNode(resolveIri(obj['@id'], UNITS_PREFIXES));
      return;
    }
    if (typeof obj['@value'] === 'string') {
      yield typeof obj['@language'] === 'string'
        ? literal(obj['@value'], obj['@language'])
        : literal(obj['@value']);
      return;
    }
  }
  throw new InvalidInputError(
    `units entry field "${key}" carries an unsupported JSON-LD value shape`,
    'a string, number, boolean, language-tagged/@value literal or @id node',
  );
}

// ── Field accessors (CSV projection reads; RDF projection needs none) ──

// Candidates are wire keys as the tenants publish them (CURIEs); the
// expanded-IRI key is checked too so full-IRI-keyed nodes read the same.
function firstValue(node: UnitsEntry, keys: readonly string[]): unknown {
  for (const k of keys) {
    const v = node[k] ?? node[resolveIri(k, UNITS_PREFIXES)];
    if (v != null) return v;
  }
  return undefined;
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap((v) => strings(v));
  return [];
}

function refIris(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => refIris(v));
  if (value != null && typeof value === 'object') {
    const id = (value as Record<string, unknown>)['@id'];
    if (typeof id === 'string') return [id];
  }
  return [];
}

function langTagged(node: UnitsEntry, key: string, lang?: string): { language: string; value: string }[] {
  const raw = node[key];
  const items = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
  const out: { language: string; value: string }[] = [];
  for (const item of items) {
    if (item == null || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj['@value'] !== 'string') continue;
    const language = typeof obj['@language'] === 'string' ? obj['@language'] : '';
    if (lang != null && language !== lang) continue;
    out.push({ language, value: obj['@value'] });
  }
  return out;
}

/** Management identifier: `gloss:identifier` when carried, else the
 * decoded last path segment of the entry IRI (the tenant filename base). */
export function unitsIdentifier(node: UnitsEntry): string {
  const id = firstValue(node, ['gloss:identifier']);
  if (typeof id === 'string' && id.length > 0) return id;
  const iri = node['@id'];
  const segment = iri.split('/').filter(Boolean).pop() ?? iri;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Status local name (`valid`) from the `gloss:status/…` node — the same
 * surface the glossary CSV's status column carries for `concept.status`. */
export function unitsStatus(node: UnitsEntry): string {
  const iri = refIris(firstValue(node, ['gloss:hasStatus']))[0];
  if (iri == null) return '';
  const marker = 'status/';
  const at = iri.lastIndexOf(marker);
  return at >= 0 ? iri.slice(at + marker.length) : iri;
}

/** Canonical symbol (unitsdb symbols[].unicode; `qudt:symbol` in the
 * deployed data, `gloss:symbol` per units.ttl). */
export function unitsSymbol(node: UnitsEntry): string {
  const v = firstValue(node, ['qudt:symbol', 'gloss:symbol']);
  return typeof v === 'string' ? v : '';
}

/** External codes (unitsdb identifiers[] → `skos:notation`). */
export function unitsNotations(node: UnitsEntry): string[] {
  return strings(firstValue(node, ['skos:notation']));
}

/** Entry languages, in data order (from `skos:prefLabel` language tags). */
export function unitsLanguages(node: UnitsEntry): string[] {
  const seen: string[] = [];
  for (const { language } of langTagged(node, 'skos:prefLabel')) {
    if (language && !seen.includes(language)) seen.push(language);
  }
  return seen;
}

/** Preferred / alternative designations for one language (or all when no
 * language is given). */
export function unitsLabels(node: UnitsEntry, lang?: string): string[] {
  return langTagged(node, 'skos:prefLabel', lang).map((t) => t.value);
}

export function unitsAltLabels(node: UnitsEntry, lang?: string): string[] {
  return langTagged(node, 'skos:altLabel', lang).map((t) => t.value);
}

/** Quantity kinds the unit measures (`gloss:hasQuantityKind` /
 * `qudt:hasQuantityKind`) — entry IRIs, empty when the node carries none. */
export function unitsQuantityKinds(node: UnitsEntry): string[] {
  return refIris(firstValue(node, ['gloss:hasQuantityKind', 'qudt:hasQuantityKind']));
}

/** Dimension vector IRI (`qudt:hasDimensionVector` / `gloss:hasDimension`)
 * — empty when absent (optional on units per units.ttl). */
export function unitsDimensionVector(node: UnitsEntry): string {
  return refIris(firstValue(node, [
    'qudt:hasDimensionVector',
    'gloss:hasDimension',
  ]))[0] ?? '';
}

/** The node's ingest-mirror sources for one language. Raw objects — the
 * CSV projection owns the ref formatting. */
export function unitsSources(node: UnitsEntry, lang: string): ReadonlyArray<Record<string, unknown>> {
  const mirror = node[LOCALIZATIONS_MIRROR_KEY];
  if (mirror == null || typeof mirror !== 'object' || Array.isArray(mirror)) return [];
  const loc = (mirror as Record<string, unknown>)[lang];
  if (loc == null || typeof loc !== 'object') return [];
  const sources = (loc as Record<string, unknown>).sources;
  return Array.isArray(sources)
    ? (sources.filter((s) => s != null && typeof s === 'object') as Record<string, unknown>[])
    : [];
}
