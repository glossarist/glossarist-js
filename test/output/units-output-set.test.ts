// Units/quantities output-set specs (ROADMAP 2.4 P3; relates to
// concept-model#104 + glossarist-server#32).
//
// Fixtures are the REAL deployed wire nodes from the units tenants
// (glossarist-units-tenant dist/data/si-units + si-quantities
// concepts/*.json — verbatim structure and values): ampere (unit, full
// mirror), absorbed_dose (quantity kind, dimension vector), arc_minute
// (unit with skos:altLabel), ampere_per_meter (unit without the
// localizations mirror).
//
// Assertions are structural (task bar for this item); the glossary
// register through the SAME entry points must keep its full six-format
// set — the dispatch is additive.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Concept } from '../../src/models/concept.js';
import { Expression } from '../../src/models/designation.js';
import { InvalidInputError } from '../../src/errors.js';
import {
  emitOutputSet,
  emitPerConceptFiles,
  UNITS_OUTPUT_FORMATS,
  UNITS_PER_CONCEPT_FORMATS,
} from '../../src/output/output-set.js';
import { UNITS_CSV_COLUMNS, unitsToCsv } from '../../src/output/units-csv.js';
import { unitsNodeToTurtle } from '../../src/output/units-turtle.js';
import { isUnitsEntry, unitsNodeToQuads } from '../../src/rdf/units-node.js';

const URI_BASE = 'https://vocab.oimlsmart.org/vocab';

// ── Real deployed tenant wire nodes (verbatim) ──────────────────────────

const AMPERE = {
  '@id': 'https://vocab.oimlsmart.org/vocab/si-units/concept/ampere',
  '@type': ['skos:Concept', 'gloss:Concept', 'qudt:Unit'],
  'gloss:identifier': 'ampere',
  'gloss:hasStatus': { '@id': 'gloss:status/valid' },
  'skos:inScheme': { '@id': 'https://vocab.oimlsmart.org/vocab/si-units' },
  'skos:prefLabel': [
    { '@language': 'eng', '@value': 'ampere' },
    { '@language': 'fra', '@value': 'ampère' },
  ],
  'skos:notation': ['NISTu4', 'u:ampere', 'ucum:unit:si:code:A'],
  'skos:exactMatch': [
    { '@id': 'http://si-digital-framework.org/SI/units/ampere' },
    { '@id': 'http://qudt.org/vocab/unit/A' },
  ],
  'qudt:symbol': 'A',
  localizations: {
    eng: {
      languageCode: 'eng',
      entryStatus: 'valid',
      designation: 'ampere',
      sources: [
        { type: 'normative', origin: { ref: { id: 'http://si-digital-framework.org/SI/units/ampere', authority: 'si-digital-framework' } } },
        { type: 'informative', origin: { ref: { id: 'ucum:unit:si:code:A', authority: 'ucum' } } },
        { type: 'informative', origin: { ref: { id: 'http://qudt.org/vocab/unit/A', authority: 'qudt' } } },
      ],
    },
    fra: {
      languageCode: 'fra',
      entryStatus: 'valid',
      designation: 'ampère',
      sources: [
        { type: 'normative', origin: { ref: { id: 'http://si-digital-framework.org/SI/units/ampere', authority: 'si-digital-framework' } } },
        { type: 'informative', origin: { ref: { id: 'ucum:unit:si:code:A', authority: 'ucum' } } },
        { type: 'informative', origin: { ref: { id: 'http://qudt.org/vocab/unit/A', authority: 'qudt' } } },
      ],
    },
  },
} as const;

const ABSORBED_DOSE = {
  '@id': 'https://vocab.oimlsmart.org/vocab/si-quantities/concept/absorbed_dose',
  '@type': ['skos:Concept', 'gloss:Concept', 'qudt:QuantityKind'],
  'gloss:identifier': 'absorbed_dose',
  'gloss:hasStatus': { '@id': 'gloss:status/valid' },
  'skos:inScheme': { '@id': 'https://vocab.oimlsmart.org/vocab/si-quantities' },
  'skos:prefLabel': [
    { '@language': 'eng', '@value': 'absorbed dose' },
    { '@language': 'fra', '@value': 'dose absorbée' },
  ],
  'skos:notation': ['NISTq36', 'q:absorbed_dose'],
  'skos:exactMatch': [
    { '@id': 'http://si-digital-framework.org/quantities/ABDO' },
    { '@id': 'http://qudt.org/vocab/quantitykind/AbsorbedDose' },
  ],
  'qudt:hasDimensionVector': {
    '@id': 'http://qudt.org/vocab/dimensionvector/A0E0L2I0M0H0T-2D0',
  },
  localizations: {
    eng: {
      languageCode: 'eng',
      entryStatus: 'valid',
      designation: 'absorbed dose',
      sources: [
        { type: 'normative', origin: { ref: { id: 'http://si-digital-framework.org/quantities/ABDO', authority: 'si-digital-framework' } } },
        { type: 'informative', origin: { ref: { id: 'http://qudt.org/vocab/quantitykind/AbsorbedDose', authority: 'qudt' } } },
      ],
    },
    fra: {
      languageCode: 'fra',
      entryStatus: 'valid',
      designation: 'dose absorbée',
      sources: [
        { type: 'normative', origin: { ref: { id: 'http://si-digital-framework.org/quantities/ABDO', authority: 'si-digital-framework' } } },
        { type: 'informative', origin: { ref: { id: 'http://qudt.org/vocab/quantitykind/AbsorbedDose', authority: 'qudt' } } },
      ],
    },
  },
} as const;

const ARC_MINUTE = {
  '@id': 'https://vocab.oimlsmart.org/vocab/si-units/concept/arc_minute',
  '@type': ['skos:Concept', 'gloss:Concept', 'qudt:Unit'],
  'gloss:identifier': 'arc_minute',
  'gloss:hasStatus': { '@id': 'gloss:status/valid' },
  'skos:inScheme': { '@id': 'https://vocab.oimlsmart.org/vocab/si-units' },
  'skos:prefLabel': [
    { '@language': 'eng', '@value': 'arcminute' },
    { '@language': 'fra', '@value': 'arcminute' },
  ],
  'skos:notation': ['NISTu147', 'u:arc_minute', "ucum:unit:iso1000:code:'"],
  'skos:altLabel': [{ '@language': 'eng', '@value': 'minute (minute of arc)' }],
  'skos:exactMatch': [
    { '@id': 'http://si-digital-framework.org/SI/units/arcminute' },
    { '@id': 'http://qudt.org/vocab/unit/ARCMIN' },
  ],
  'qudt:symbol': '′',
  localizations: {
    eng: {
      languageCode: 'eng',
      entryStatus: 'valid',
      designation: 'arcminute',
      sources: [
        { type: 'normative', origin: { ref: { id: 'http://si-digital-framework.org/SI/units/arcminute', authority: 'si-digital-framework' } } },
      ],
    },
  },
} as const;

// ampere_per_meter: real node without the localizations mirror (the
// builder only writes it when sources exist).
const AMPERE_PER_METER = {
  '@id': 'https://vocab.oimlsmart.org/vocab/si-units/concept/ampere_per_meter',
  '@type': ['skos:Concept', 'gloss:Concept', 'qudt:Unit'],
  'gloss:identifier': 'ampere_per_meter',
  'gloss:hasStatus': { '@id': 'gloss:status/valid' },
  'skos:inScheme': { '@id': 'https://vocab.oimlsmart.org/vocab/si-units' },
  'skos:prefLabel': [{ '@language': 'eng', '@value': 'ampere per meter' }],
  'skos:notation': ['NISTu4.u1e-1/1', 'u:ampere_per_meter'],
  'qudt:symbol': 'A·m⁻¹',
} as const;

const UNITS_ENTRIES = [AMPERE, ABSORBED_DOSE, ARC_MINUTE, AMPERE_PER_METER];

// ── Minimal RFC 4180 parser (same shape as output-set.test.ts) ──────────

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const body = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (body[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n') {
      row.push(cell); cell = '';
      if (!(row.length === 1 && row[0] === '')) rows.push(row);
      row = [];
    } else if (ch === '\r') {
      continue;
    } else {
      cell += ch;
    }
  }
  return rows;
}

function glossaryConcept(): Concept {
  return new Concept({
    id: '111-01-01',
    termid: '111-01-01',
    status: 'valid',
    localizations: {
      eng: {
        terms: [new Expression({ designation: 'facility', normative_status: 'preferred' })],
        definition: [{ content: 'body of work' }],
      },
    },
  });
}

// ── Detection ────────────────────────────────────────────────────────────

describe('units entry detection', () => {
  it('accepts the deployed tenant node shapes', () => {
    for (const entry of UNITS_ENTRIES) {
      assert.equal(isUnitsEntry(entry), true, `${entry['gloss:identifier']} must be detected`);
    }
  });

  it('accepts full-IRI and single-string @type forms', () => {
    assert.equal(isUnitsEntry({
      '@id': 'https://example.org/u/one',
      '@type': 'http://qudt.org/schema/qudt/Unit',
    }), true);
    assert.equal(isUnitsEntry({
      '@id': 'https://example.org/u/two',
      '@type': 'https://www.glossarist.org/ontologies/Unit',
    }), true);
  });

  it('rejects glossary shapes', () => {
    assert.equal(isUnitsEntry(glossaryConcept()), false);
    assert.equal(isUnitsEntry({ id: 'x', localizations: {} }), false);
    assert.equal(isUnitsEntry({ '@id': 'https://example.org/c/1', '@type': ['skos:Concept'] }), false);
    assert.equal(isUnitsEntry(null), false);
    assert.equal(isUnitsEntry('ampere'), false);
  });
});

// ── Node → quads ─────────────────────────────────────────────────────────

describe('unitsNodeToQuads', () => {
  it('emits one triple per wire field; the localizations mirror never becomes quads', () => {
    // ampere_per_meter: 3 types + identifier + hasStatus + inScheme
    // + 1 prefLabel + 2 notations + symbol = 10 quads.
    const quads = [...unitsNodeToQuads(AMPERE_PER_METER)];
    assert.equal(quads.length, 10);
    const predSet = new Set(quads.map((q) => q.predicate.value));
    assert.ok(predSet.has('http://qudt.org/schema/qudt/symbol'));
    assert.ok(!predSet.has('localizations'), 'the ingest mirror is not an RDF term');
  });

  it('expands wire CURIEs against the canonical prefix map', () => {
    const quads = [...unitsNodeToQuads(AMPERE_PER_METER)];
    const status = quads.find((q) => q.predicate.value === 'https://www.glossarist.org/ontologies/hasStatus');
    assert.equal(status?.object.value, 'https://www.glossarist.org/ontologies/status/valid');
    const inScheme = quads.find((q) => q.predicate.value === 'http://www.w3.org/2004/02/skos/core#inScheme');
    assert.equal(inScheme?.object.value, 'https://vocab.oimlsmart.org/vocab/si-units');
  });
});

// ── Output-set dispatch (units) ──────────────────────────────────────────

describe('emitOutputSet — units/quantity register', () => {
  it('defaults to the units format set (turtle, jsonld, csv)', async () => {
    const out = await emitOutputSet(UNITS_ENTRIES, { registerId: 'si-units', uriBase: URI_BASE });
    assert.deepEqual(Object.keys(out).sort(), [...UNITS_OUTPUT_FORMATS].sort());
    for (const f of UNITS_OUTPUT_FORMATS) {
      assert.ok(out[f] != null && out[f]!.length > 0, `format ${f} must be non-empty`);
    }
  });

  it('jsonld projection keeps the deployed node structure (qudt-aligned)', async () => {
    const out = await emitOutputSet([AMPERE, ABSORBED_DOSE], {
      registerId: 'si-units', uriBase: URI_BASE, formats: ['jsonld'],
    });
    const doc = JSON.parse(out.jsonld!);
    assert.ok(Array.isArray(doc['@graph']));
    const nodes = doc['@graph'] as Record<string, unknown>[];
    assert.equal(nodes.length, 2);

    const ampere = nodes.find((n) => n['@id'] === AMPERE['@id']) as Record<string, unknown>;
    // RDF types are a set — the quad layer sorts them (qudt expands to an
    // http IRI, gloss to https), so compare unordered.
    assert.deepEqual(
      [...(ampere['@type'] as string[])].sort(),
      ['gloss:Concept', 'qudt:Unit', 'skos:Concept'],
    );
    assert.equal(ampere['qudt:symbol'], 'A');
    assert.deepEqual(ampere['skos:prefLabel'], [
      { '@language': 'eng', '@value': 'ampere' },
      { '@language': 'fra', '@value': 'ampère' },
    ]);
    assert.deepEqual(ampere['gloss:hasStatus'], { '@id': 'gloss:status/valid' });
    const exactMatches = ampere['skos:exactMatch'] as ReadonlyArray<Record<string, string>>;
    assert.ok(
      exactMatches.some((m) => m['@id'] === 'http://qudt.org/vocab/unit/A'),
      'the qudt.org exact-match IRI must round-trip as an exact node',
    );
    // The localizations mirror is an ingest-compat field, not RDF — never
    // re-emitted into the RDF projections.
    assert.equal(ampere['localizations'], undefined);

    const dose = nodes.find((n) => n['@id'] === ABSORBED_DOSE['@id']) as Record<string, unknown>;
    assert.ok((dose['@type'] as string[]).includes('qudt:QuantityKind'));
    assert.deepEqual(dose['qudt:hasDimensionVector'], {
      '@id': 'http://qudt.org/vocab/dimensionvector/A0E0L2I0M0H0T-2D0',
    });
    // The qudt namespace is bound in the projection context so qudt-aligned
    // predicates compact back to the wire CURIEs.
    const context = doc['@context'] as Record<string, string>;
    assert.equal(context.qudt, 'http://qudt.org/schema/qudt/');
  });

  it('turtle projection carries the same qudt-aligned predicates', async () => {
    const out = await emitOutputSet([AMPERE], {
      registerId: 'si-units', uriBase: URI_BASE, formats: ['turtle'],
    });
    const ttl = out.turtle!;
    assert.ok(ttl.includes('@prefix qudt: <http://qudt.org/schema/qudt/>'));
    assert.ok(ttl.includes('qudt:Unit'));
    assert.ok(ttl.includes('qudt:symbol'));
    assert.ok(ttl.includes('skos:exactMatch'));
    assert.ok(ttl.includes('<http://qudt.org/vocab/unit/A>'));
    assert.ok(ttl.includes('"ampère"@fra'));
    // gloss:hasStatus points at the status IRI (N3 keeps the slash-local
    // name as a full IRI in Turtle output).
    assert.ok(ttl.includes('gloss:hasStatus'));
    assert.ok(ttl.includes('<https://www.glossarist.org/ontologies/status/valid>'));
  });

  it('csv projection: unit symbol/code columns replace the glossary prose columns', async () => {
    const out = await emitOutputSet(UNITS_ENTRIES, {
      registerId: 'si-units', uriBase: URI_BASE, formats: ['csv'],
    });
    const csv = out.csv!;
    assert.equal(csv.charCodeAt(0), 0xFEFF, 'must start with UTF-8 BOM');
    const rows = parseCsvRows(csv);
    assert.equal(rows[0]!.join(','), UNITS_CSV_COLUMNS.join(','));
    assert.ok(!UNITS_CSV_COLUMNS.includes('definition'), 'no glossary prose columns');
    assert.ok(UNITS_CSV_COLUMNS.includes('symbol'));
    assert.ok(UNITS_CSV_COLUMNS.includes('codes'));
    assert.ok(UNITS_CSV_COLUMNS.includes('quantity_kinds'));
    assert.ok(UNITS_CSV_COLUMNS.includes('dimension_vector'));

    // Header + 7 language rows: ampere eng/fra, absorbed_dose eng/fra,
    // arc_minute eng/fra, ampere_per_meter eng = 8.
    assert.equal(rows.length, 8);

    const ampereEng = rows[1]!;
    assert.equal(ampereEng[0], 'ampere');
    assert.equal(ampereEng[1], AMPERE['@id']);
    assert.equal(ampereEng[2], 'valid');
    assert.equal(ampereEng[3], 'eng');
    assert.equal(ampereEng[4], 'ampere');
    assert.equal(ampereEng[6], 'A');
    assert.equal(ampereEng[7], 'NISTu4; u:ampere; ucum:unit:si:code:A');
    assert.equal(ampereEng[8], '', 'no quantity-kind link on the deployed unit node');
    assert.equal(ampereEng[9], '', 'no dimension vector on the deployed unit node');
    assert.equal(
      ampereEng[10],
      'si-digital-framework: http://si-digital-framework.org/SI/units/ampere; ' +
      'ucum: ucum:unit:si:code:A; qudt: http://qudt.org/vocab/unit/A',
    );

    const ampereFra = rows[2]!;
    assert.equal(ampereFra[3], 'fra');
    assert.equal(ampereFra[4], 'ampère');

    // Quantity row: dimension vector present, symbol empty.
    const doseEng = rows[3]!;
    assert.equal(doseEng[0], 'absorbed_dose');
    assert.equal(doseEng[4], 'absorbed dose');
    assert.equal(doseEng[6], '', 'quantity kinds carry no symbol in the deployed data');
    assert.equal(doseEng[9], 'http://qudt.org/vocab/dimensionvector/A0E0L2I0M0H0T-2D0');

    // altLabel lands in alt_terms for its language only.
    const arcEng = rows[5]!;
    assert.equal(arcEng[0], 'arc_minute');
    assert.equal(arcEng[5], 'minute (minute of arc)');
    const arcFra = rows[6]!;
    assert.equal(arcFra[5], '');

    // No-localizations node: row present, sources empty (no silent drops).
    const apm = rows[7]!;
    assert.equal(apm[0], 'ampere_per_meter');
    assert.equal(apm[4], 'ampere per meter');
    assert.equal(apm[10], '');
  });

  it('rejects glossary-only formats for units entries', async () => {
    for (const format of ['tbx', 'jsonl', 'yaml'] as const) {
      await assert.rejects(
        () => emitOutputSet(UNITS_ENTRIES, {
          registerId: 'si-units', uriBase: URI_BASE, formats: [format],
        }),
        (err: unknown) => {
          assert.ok(err instanceof InvalidInputError);
          assert.match(String((err as Error).message), /units\/quantity/);
          return true;
        },
      );
    }
  });

  it('rejects mixed glossary + units entries', async () => {
    await assert.rejects(
      () => emitOutputSet([AMPERE, glossaryConcept()], {
        registerId: 'si-units', uriBase: URI_BASE,
      }),
      /single item class/,
    );
  });

  it('rejects entries that are neither Concept nor units wire nodes', async () => {
    await assert.rejects(
      () => emitOutputSet([{ id: 'x' } as never], {
        registerId: 'si-units', uriBase: URI_BASE,
      }),
      /neither a Concept nor a units\/quantity/,
    );
  });
});

describe('emitPerConceptFiles — units/quantity register', () => {
  it('defaults to turtle + jsonld keyed by gloss:identifier', async () => {
    const out = await emitPerConceptFiles([AMPERE, AMPERE_PER_METER], {
      registerId: 'si-units', uriBase: URI_BASE,
    });
    assert.deepEqual(Object.keys(out).sort(), ['ampere', 'ampere_per_meter']);
    for (const id of ['ampere', 'ampere_per_meter']) {
      assert.deepEqual(Object.keys(out[id]!).sort(), [...UNITS_PER_CONCEPT_FORMATS].sort());
      assert.ok(out[id]!.turtle!.includes('qudt:Unit'));
    }
    const doc = JSON.parse(out['ampere']!.jsonld!);
    assert.equal(doc['@id'], AMPERE['@id']);
    assert.equal(doc['qudt:symbol'], 'A');
    assert.equal(doc['@graph'], undefined, 'single node emits without a @graph wrapper');
  });

  it('rejects explicit glossary-only per-concept formats for units entries', async () => {
    await assert.rejects(
      () => emitPerConceptFiles([AMPERE], {
        registerId: 'si-units', uriBase: URI_BASE, formats: ['tbx'],
      }),
      /units\/quantity/,
    );
    // csv is aggregate-only
    await assert.rejects(
      () => emitPerConceptFiles([AMPERE], {
        registerId: 'si-units', uriBase: URI_BASE, formats: ['csv'],
      }),
      /units\/quantity/,
    );
  });
});

// ── Direct projection helpers ────────────────────────────────────────────

describe('unitsToCsv / unitsNodeToTurtle (direct)', () => {
  it('unitsToCsv matches the output-set csv projection', async () => {
    const direct = unitsToCsv([AMPERE, ABSORBED_DOSE]);
    const out = await emitOutputSet([AMPERE, ABSORBED_DOSE], {
      registerId: 'si-units', uriBase: URI_BASE, formats: ['csv'],
    });
    assert.equal(direct, out.csv);
  });

  it('unitsNodeToTurtle emits the qudt-aligned predicates sync', () => {
    const ttl = unitsNodeToTurtle(ABSORBED_DOSE);
    assert.ok(ttl.includes('qudt:QuantityKind'));
    assert.ok(ttl.includes('qudt:hasDimensionVector'));
    assert.ok(ttl.includes('<http://qudt.org/vocab/dimensionvector/A0E0L2I0M0H0T-2D0>'));
  });
});

// ── Glossary regression — additive dispatch, same entry points ──────────

describe('glossary register through the same entry points (no regression)', () => {
  it('keeps the full six-format set incl. glossary-only projections', async () => {
    const out = await emitOutputSet([glossaryConcept()], {
      registerId: 'test-reg', uriBase: 'https://example.org/vocab',
    });
    for (const f of ['turtle', 'jsonld', 'tbx', 'jsonl', 'csv', 'yaml'] as const) {
      assert.ok(out[f] != null && out[f]!.length > 0, `format ${f} must be non-empty`);
    }
    const csvRows = parseCsvRows(out.csv!);
    assert.equal(csvRows[1]![0], '111-01-01', 'glossary csv keeps its columns');
    assert.ok(out.turtle!.includes('skos:Concept'));
    assert.ok(out.yaml!.includes('111-01-01'));
  });

  it('glossary csv header is unchanged', async () => {
    const out = await emitOutputSet([glossaryConcept()], {
      registerId: 'test-reg', uriBase: 'https://example.org/vocab', formats: ['csv'],
    });
    assert.ok(out.csv!.includes('termid,uri,status,section,language,term,alt_terms,definition'));
  });

  it('glossary per-concept files keep tbx/jsonl/yaml', async () => {
    const out = await emitPerConceptFiles([glossaryConcept()], {
      registerId: 'test-reg', uriBase: 'https://example.org/vocab',
    });
    const files = out['111-01-01']!;
    for (const f of ['turtle', 'jsonld', 'tbx', 'jsonl', 'yaml'] as const) {
      assert.ok(files[f] != null, `glossary per-concept ${f} must survive`);
    }
  });
});
