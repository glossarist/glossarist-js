// Cross-repo fixture parity (glossarist-js#170): the same canonical dataset
// concept YAML parsed by glossarist-js and glossarist-ruby must project to the
// same wire snapshot (see fixtures/parity/README.md).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConcepts } from '../src/concept-reader.js';

type Json = Record<string, unknown>;
const asJson = (v: unknown): Json => (v !== null && typeof v === 'object' ? (v as Json) : {});
const asArray = (v: unknown): Json[] => (Array.isArray(v) ? v.map(asJson) : []);
const pick = (v: Json, keys: readonly string[]): Json =>
  Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));

function sourceSnapshot(s: Json): Json {
  const origin = asJson(s.origin);
  const out: Json = { type: s.type, ref: pick(asJson(origin.ref), ['source', 'id', 'version']) };
  if (origin.locality !== undefined) out.locality = pick(asJson(origin.locality), ['type', 'reference_from', 'reference_to']);
  return out;
}

function project(concept: Json): Json {
  const source = asJson(concept.localizations);
  const localizations: Json = {};
  for (const lang of Object.keys(source).sort()) {
    const l = asJson(source[lang]);
    localizations[lang] = {
      entry_status: l.entry_status,
      terms: asArray(l.terms).map((t) => {
        const term: Json = pick(t, ['type', 'designation', 'normative_status']);
        const related = asArray(t.related).map((r) => pick(r, ['type', 'target']));
        if (related.length) term.related = related;
        return term;
      }),
      definition: asArray(l.definition).map((d) => d.content),
      notes: asArray(l.notes).map((n) => n.content),
      dates: asArray(l.dates).map((d) => pick(d, ['date', 'type'])),
    };
  }
  return {
    id: concept.id,
    status: concept.status,
    schema_version: concept.schema_version,
    localizations,
    related: asArray(concept.related).map((r) => ({ type: r.type, ref: pick(asJson(r.ref), ['source', 'id']) })),
    domains: asArray(concept.domains).map((d) => pick(d, ['concept_id', 'source', 'ref_type'])),
    sources: asArray(concept.sources).map(sourceSnapshot),
  };
}

const HERE = dirname(fileURLToPath(import.meta.url));
const PARITY = resolve(HERE, 'fixtures', 'parity');

describe('fixture parity: glossarist-js matches the shared wire snapshot', () => {
  it('the canonical dataset concept projects to expected.json', () => {
    const [concept] = readConcepts(resolve(PARITY, 'concepts'));
    assert.ok(concept, 'fixture concept must load');
    const actual = project(asJson(concept.toJSON()));
    const expected = JSON.parse(readFileSync(resolve(PARITY, 'expected.json'), 'utf8')) as unknown;
    assert.deepEqual(actual, expected);
  });
});
