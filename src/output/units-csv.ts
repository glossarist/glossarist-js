// Aggregate CSV projection of the units/quantities wire nodes
// (ROADMAP 2.4 P3). Same wire contract as the glossary CSV (glossarist-js#132,
// layout proven in concept-browser#214): UTF-8 BOM + CRLF, RFC 4180 quoting,
// no-drop rows — one row per (entry × language).
//
// Where the glossary layout carries prose columns (definition/notes/examples,
// structurally absent in units data), this projection carries the unit
// domain columns: symbol, codes, quantity_kinds, dimension_vector. Names and
// languages stay as rows because the deployed tenant data genuinely carries
// eng/fra designations (skos:prefLabel / skos:altLabel) — dropping them
// would drop data.

import type { UnitsEntry } from '../rdf/units-node.js';
import {
  unitsIdentifier,
  unitsStatus,
  unitsSymbol,
  unitsNotations,
  unitsLanguages,
  unitsLabels,
  unitsAltLabels,
  unitsQuantityKinds,
  unitsDimensionVector,
  unitsSources,
} from '../rdf/units-node.js';
import { csvEscape, joinSemicolons } from './csv.js';
import { stripTrailingSlashes } from '../utils/strings.js';

export const UNITS_CSV_COLUMNS = Object.freeze([
  'termid',
  'uri',
  'status',
  'language',
  'term',
  'alt_terms',
  'symbol',
  'codes',
  'quantity_kinds',
  'dimension_vector',
  'sources',
  'source_links',
]) as readonly string[];

export interface UnitsCsvOptions {
  /** Kept for contract parity with the glossary CSV options. Units entries
   * always carry an absolute `@id`, which wins for the `uri` column — these
   * fallbacks only apply to a (malformed) entry without one. */
  uriBase?: string;
  registerId?: string;
  conceptUriPrefix?: string;
}

interface UnitsSourceRef {
  id?: string | null;
  source?: string | null;
  authority?: string | null;
}

function sourceRefString(src: Record<string, unknown>): string {
  const origin = src.origin as { ref?: UnitsSourceRef | null; link?: string | null } | undefined;
  const ref = origin?.ref;
  if (!ref) return '';
  // Tenant mirror refs carry {id, authority}; glossary-shaped refs carry
  // {source, id} — both project as "authority: id".
  return [ref.authority ?? ref.source, ref.id]
    .filter((p): p is string => p != null && p !== '')
    .join(': ');
}

function sourceLinkString(src: Record<string, unknown>): string {
  const origin = src.origin as { link?: string | null } | undefined;
  return origin?.link ?? '';
}

function unitsRowCells(entry: UnitsEntry, lang: string, options: UnitsCsvOptions): string[] {
  const sources = unitsSources(entry, lang);
  const id = unitsIdentifier(entry);
  const uri =
    entry['@id'] ??
    (options.conceptUriPrefix != null
      ? `${options.conceptUriPrefix}${id}`
      : options.uriBase && options.registerId
        ? `${stripTrailingSlashes(options.uriBase)}/${options.registerId}/concept/${id}`
        : '');

  return [
    id,
    uri,
    unitsStatus(entry),
    lang,
    unitsLabels(entry, lang).join('; '),
    unitsAltLabels(entry, lang).join('; '),
    unitsSymbol(entry),
    joinSemicolons(unitsNotations(entry)),
    joinSemicolons(unitsQuantityKinds(entry)),
    unitsDimensionVector(entry),
    joinSemicolons(sources.map(sourceRefString)),
    joinSemicolons(sources.map(sourceLinkString)),
  ];
}

/**
 * Aggregate units CSV: one row per (entry × language). UTF-8 BOM + CRLF.
 * An entry with no `skos:prefLabel` still gets a row (no silent drops),
 * mirroring the glossary contract.
 */
export function unitsToCsv(
  entries: readonly UnitsEntry[],
  options: UnitsCsvOptions = {},
): string {
  const rows: string[] = [UNITS_CSV_COLUMNS.join(',')];

  for (const entry of entries) {
    const languages = unitsLanguages(entry);

    if (languages.length === 0) {
      rows.push(unitsRowCells(entry, '', options).map(csvEscape).join(','));
      continue;
    }

    for (const lang of languages) {
      rows.push(unitsRowCells(entry, lang, options).map(csvEscape).join(','));
    }
  }

  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}
