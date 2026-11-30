// Dataset-level output-set API (glossarist-js#132).
//
// One call produces the whole interchange set for a Register/collection.
// Each format is a projection of the same model walk:
//   glossary concepts → rdf/ quad layer (context.jsonld-aligned predicates)
//                       + src/output model-walk writers
//   units/quantities  → rdf/units-node wire-node→quads layer (ROADMAP 2.4
//                       P3; the deployed tenant JSON-LD shape) + the same
//                       document writers + a units-specific CSV
// MECE: one projection per format; no cross-format re-normalization.
// Dispatch is additive (OCP): a glossary register takes exactly the same
// path as before this dispatch existed.

import type { Quad } from '@rdfjs/types';
import { Concept } from '../models/concept.js';
import { conceptToQuads } from '../rdf/gloss-concept.js';
import { writeTurtle, writeJsonld } from '../rdf/document-writer.js';
import { PREFIXES } from '../rdf/prefixes.js';
import {
  isUnitsEntry,
  unitsIdentifier,
  unitsNodeToQuads,
  UNITS_PREFIXES,
  type UnitsEntry,
} from '../rdf/units-node.js';
import { conceptSerializer } from '../concept-serializer.js';
import { InvalidInputError } from '../errors.js';
import { conceptsToCsv } from './csv.js';
import { conceptsToTbx } from './tbx.js';
import { conceptsToJsonl } from './jsonl.js';
import { conceptToTurtle } from './turtle.js';
import { unitsToCsv } from './units-csv.js';
import { unitsNodeToTurtle } from './units-turtle.js';

export type OutputFormat = 'turtle' | 'jsonld' | 'tbx' | 'jsonl' | 'csv' | 'yaml';

export const OUTPUT_FORMATS: readonly OutputFormat[] = Object.freeze([
  'turtle',
  'jsonld',
  'tbx',
  'jsonl',
  'csv',
  'yaml',
]);

/** Formats that have a meaningful per-concept file (feeds GcrWriter.compiledFormats). */
export const PER_CONCEPT_FORMATS: readonly OutputFormat[] = Object.freeze([
  'turtle',
  'jsonld',
  'tbx',
  'jsonl',
  'yaml',
]);

/** Formats supported for units/quantity registers (matches the unit and
 * quantity item classes' exports in glossarist-server src/items.ts:
 * jsonld, turtle, csv — TBX/JSONL/YAML are glossary-concept projections). */
export const UNITS_OUTPUT_FORMATS: readonly OutputFormat[] = Object.freeze([
  'turtle',
  'jsonld',
  'csv',
]);

/** Per-concept units files: turtle + jsonld (csv is aggregate-only). */
export const UNITS_PER_CONCEPT_FORMATS: readonly OutputFormat[] = Object.freeze([
  'turtle',
  'jsonld',
]);

export interface EmitOutputSetOptions {
  /** Required — register id used in concept IRIs and aggregate filenames. */
  registerId: string;
  /** Required — deployment canonical URI root (never defaulted). */
  uriBase: string;
  /** Subset to emit; defaults to all formats the entry kind supports. */
  formats?: readonly OutputFormat[];
  /** Preferred language order for the CSV projection. */
  languageOrder?: readonly string[];
  /** Optional site-navigation URI prefix for the CSV `uri` column —
   * wins over the uriBase/registerId RDF-canonical fallback. */
  conceptUriPrefix?: string;
}

export type OutputSet = Partial<Record<OutputFormat, string>>;

function requireOptions(options: EmitOutputSetOptions, fnName: string): void {
  if (!options?.registerId) {
    throw new InvalidInputError(
      `${fnName} requires options.registerId`,
      'non-empty registerId',
    );
  }
  if (!options?.uriBase) {
    throw new InvalidInputError(
      `${fnName} requires options.uriBase — the deployment canonical URI root is never defaulted`,
      'non-empty uriBase',
    );
  }
}

function resolveFormats(options: EmitOutputSetOptions, fnName: string): OutputFormat[] {
  const formats = options.formats ?? OUTPUT_FORMATS;
  for (const f of formats) {
    if (!OUTPUT_FORMATS.includes(f)) {
      throw new RangeError(`Unknown output format: ${String(f)}`);
    }
  }
  void fnName;
  return [...formats];
}

type EntryKind = 'glossary' | 'units';

/** Dispatch on the register's item class. One output set serves one item
 * class: glossary Concepts walk the glossary model; JSON-LD nodes typed as
 * units-module items (qudt:Unit / qudt:QuantityKind — see UNITS_ITEM_TYPES)
 * walk the units wire shape. Mixing the two is a caller bug. */
function classifyEntries(entries: readonly unknown[], fnName: string): EntryKind {
  let kind: EntryKind | null = null;
  let index = 0;
  for (const entry of entries) {
    const entryKind: EntryKind | null =
      entry instanceof Concept ? 'glossary' : isUnitsEntry(entry) ? 'units' : null;
    if (entryKind == null) {
      throw new InvalidInputError(
        `${fnName} entry ${index} is neither a Concept nor a units/quantity ` +
          'wire node (JSON-LD node typed skos:Concept + qudt:Unit / qudt:QuantityKind)',
        'a Concept or a units/quantity entry',
      );
    }
    if (kind == null) {
      kind = entryKind;
    } else if (kind !== entryKind) {
      throw new InvalidInputError(
        `${fnName} received mixed glossary and units/quantity entries — ` +
          'one output set serves one register item class',
        'entries of a single item class',
      );
    }
    index++;
  }
  return kind ?? 'glossary';
}

function resolveUnitsFormats(
  requested: readonly OutputFormat[],
  supported: readonly OutputFormat[],
  fnName: string,
): OutputFormat[] {
  for (const f of requested) {
    if (!supported.includes(f)) {
      throw new InvalidInputError(
        `${fnName}: format "${f}" is a glossary-concept projection and is not ` +
          `supported for units/quantity entries`,
        `one of ${supported.join(', ')}`,
      );
    }
  }
  return [...requested];
}

function collectQuads(
  concepts: readonly Concept[],
  options: EmitOutputSetOptions,
): Quad[] {
  // n3/@rdfjs term variance bridged once at this seam (same pattern as
  // document-writer's addQuad cast).
  const quads: Quad[] = [];
  for (const concept of concepts) {
    for (const q of conceptToQuads(concept, {
      registerId: options.registerId,
      uriBase: options.uriBase,
    }) as Iterable<Quad>) {
      quads.push(q);
    }
  }
  return quads;
}

function collectUnitsQuads(entries: readonly UnitsEntry[]): Quad[] {
  // Units entries carry absolute @ids — no uriBase/registerId minting here.
  const quads: Quad[] = [];
  for (const entry of entries) {
    for (const q of unitsNodeToQuads(entry) as Iterable<Quad>) {
      quads.push(q);
    }
  }
  return quads;
}

/**
 * Aggregate output set: one document per requested format, keyed by
 * format name. Filenames follow `{registerId}.{ext}`.
 *
 * Accepts glossary Concepts or units/quantity wire nodes (never a mix);
 * the entry kind selects the projection. Defaults to all formats the
 * kind supports.
 */
export async function emitOutputSet(
  entries: readonly (Concept | UnitsEntry)[],
  options: EmitOutputSetOptions,
): Promise<OutputSet> {
  requireOptions(options, 'emitOutputSet');
  const kind = classifyEntries(entries, 'emitOutputSet');
  const requested = resolveFormats(options, 'emitOutputSet');

  if (kind === 'units') {
    const formats = options.formats
      ? resolveUnitsFormats(requested, UNITS_OUTPUT_FORMATS, 'emitOutputSet')
      : [...UNITS_OUTPUT_FORMATS];
    return emitUnitsOutputSet(entries as readonly UnitsEntry[], formats, options);
  }

  const concepts = entries as readonly Concept[];
  const formats = requested;
  const out: OutputSet = {};

  // Shared quad collection for the RDF projections (single model walk).
  const needsQuads = formats.includes('turtle') || formats.includes('jsonld');
  const quads = needsQuads ? collectQuads(concepts, options) : [];

  for (const format of formats) {
    switch (format) {
      case 'turtle':
        out.turtle = await writeTurtle(quads, { prefixes: { ...PREFIXES } });
        break;
      case 'jsonld':
        out.jsonld = await writeJsonld(quads);
        break;
      case 'tbx':
        out.tbx = conceptsToTbx(concepts, { registerId: options.registerId });
        break;
      case 'jsonl':
        out.jsonl = conceptsToJsonl(concepts);
        break;
      case 'csv':
        out.csv = conceptsToCsv(concepts, {
          languageOrder: options.languageOrder,
          uriBase: options.uriBase,
          registerId: options.registerId,
          conceptUriPrefix: options.conceptUriPrefix,
        });
        break;
      case 'yaml': {
        const docs = concepts.map((c) => conceptSerializer.toYaml(c));
        out.yaml = docs.join('');
        break;
      }
    }
  }

  return out;
}

async function emitUnitsOutputSet(
  entries: readonly UnitsEntry[],
  formats: readonly OutputFormat[],
  options: EmitOutputSetOptions,
): Promise<OutputSet> {
  const out: OutputSet = {};

  // Shared quad collection for the RDF projections (single node walk).
  const needsQuads = formats.includes('turtle') || formats.includes('jsonld');
  const quads = needsQuads ? collectUnitsQuads(entries) : [];

  for (const format of formats) {
    switch (format) {
      case 'turtle':
        out.turtle = await writeTurtle(quads, { prefixes: { ...UNITS_PREFIXES } });
        break;
      case 'jsonld':
        out.jsonld = await writeJsonld(quads, { context: { ...UNITS_PREFIXES } });
        break;
      case 'csv':
        out.csv = unitsToCsv(entries, {
          uriBase: options.uriBase,
          registerId: options.registerId,
          conceptUriPrefix: options.conceptUriPrefix,
        });
        break;
      case 'tbx':
      case 'jsonl':
      case 'yaml':
        // resolveUnitsFormats already rejected these for explicit requests;
        // the default format set never contains them.
        break;
    }
  }

  return out;
}

/**
 * Per-concept files: `{conceptId: {format: content}}`. Feeds
 * `GcrWriter.compiledFormats` (compiled/{format}/{id}.{ext}).
 * CSV is aggregate-only and never appears here.
 */
export async function emitPerConceptFiles(
  entries: readonly (Concept | UnitsEntry)[],
  options: EmitOutputSetOptions,
): Promise<Record<string, OutputSet>> {
  requireOptions(options, 'emitPerConceptFiles');
  const kind = classifyEntries(entries, 'emitPerConceptFiles');
  const requested = resolveFormats(options, 'emitPerConceptFiles');

  if (kind === 'units') {
    return emitUnitsPerConceptFiles(
      entries as readonly UnitsEntry[],
      requested,
      options,
    );
  }

  const concepts = entries as readonly Concept[];
  const formats = requested.filter((f) => PER_CONCEPT_FORMATS.includes(f));

  const out: Record<string, OutputSet> = {};

  for (const concept of concepts) {
    const files: OutputSet = {};

    for (const format of formats) {
      switch (format) {
        case 'turtle':
          files.turtle = conceptToTurtle(concept, {
            uriBase: options.uriBase,
            registerId: options.registerId,
          });
          break;
        case 'jsonld': {
          const quads: Quad[] = [];
          for (const q of conceptToQuads(concept, {
            registerId: options.registerId,
            uriBase: options.uriBase,
          }) as Iterable<Quad>) {
            quads.push(q);
          }
          files.jsonld = await writeJsonld(quads);
          break;
        }
        case 'tbx':
          files.tbx = conceptsToTbx([concept], { registerId: options.registerId });
          break;
        case 'jsonl':
          files.jsonl = conceptsToJsonl([concept]);
          break;
        case 'yaml':
          files.yaml = conceptSerializer.toYaml(concept);
          break;
      }
    }

    if (Object.keys(files).length > 0) {
      out[concept.id] = files;
    }
  }

  return out;
}

async function emitUnitsPerConceptFiles(
  entries: readonly UnitsEntry[],
  requested: readonly OutputFormat[],
  options: EmitOutputSetOptions,
): Promise<Record<string, OutputSet>> {
  // Unlike the glossary path (which silently filters aggregate-only
  // formats), an explicit glossary-only request for units entries is a
  // caller bug — fail loudly instead of emitting empty output.
  const formats = options.formats
    ? resolveUnitsFormats(requested, UNITS_PER_CONCEPT_FORMATS, 'emitPerConceptFiles')
    : requested.filter((f) => UNITS_PER_CONCEPT_FORMATS.includes(f));

  const out: Record<string, OutputSet> = {};

  for (const entry of entries) {
    const files: OutputSet = {};

    for (const format of formats) {
      if (format === 'turtle') {
        files.turtle = unitsNodeToTurtle(entry);
      } else if (format === 'jsonld') {
        files.jsonld = await writeJsonld(collectUnitsQuads([entry]), {
          context: { ...UNITS_PREFIXES },
        });
      }
    }

    if (Object.keys(files).length > 0) {
      out[unitsIdentifier(entry)] = files;
    }
  }

  return out;
}
