// Sync Turtle projection of a units/quantity wire node.
//
// Reuses the shared document writers via the node→quads layer
// (rdf/units-node.ts), so per-concept units Turtle carries exactly the
// predicates the deployed tenant data carries — skos:prefLabel /
// skos:notation / skos:exactMatch plus the qudt-aligned class and property
// IRIs (concept-model units.ttl mappings). Mirrors output/turtle.ts's role
// for glossary concepts.

import type { Quad } from '@rdfjs/types';
import { unitsNodeToQuads, UNITS_PREFIXES, type UnitsEntry } from '../rdf/units-node.js';
import { writeTurtleSync } from '../rdf/write-turtle-sync.js';

/**
 * Sync per-concept units Turtle. Browser-safe (no node: imports).
 * Units entries carry their own absolute `@id`, so — unlike the glossary
 * projection — no uriBase/registerId options are needed and none are
 * invented.
 */
export function unitsNodeToTurtle(entry: UnitsEntry): string {
  const quads: Quad[] = [];
  for (const q of unitsNodeToQuads(entry) as Iterable<Quad>) {
    quads.push(q);
  }
  return writeTurtleSync(quads, { prefixes: { ...UNITS_PREFIXES } });
}
