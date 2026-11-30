// Canonical dataset output-set API (glossarist-js#132).
//
// Every interchange format is a projection of a single model walk,
// aligned to concept-model by construction:
//   - glossary concepts: turtle/jsonld predicates come from the generated
//     context.jsonld mapping; yaml/jsonl use the schemas/v3 wire shape;
//     tbx/csv are pure model projections
//   - units/quantities wire nodes (ROADMAP 2.4 P3): the deployed tenant
//     JSON-LD shape projected through the shared document writers
//     (rdf/units-node.ts) plus a units-specific CSV
//
// See TODO.refactor/64-output-set-api-design.md.

export {
  CSV_COLUMNS,
  conceptsToCsv,
  type CsvOptions,
} from './csv.js';
export {
  conceptToTbx,
  conceptsToTbx,
  type TbxOptions,
} from './tbx.js';
export {
  conceptToJsonl,
  conceptsToJsonl,
} from './jsonl.js';
export {
  conceptToTurtle,
  type ConceptTurtleOptions,
} from './turtle.js';
export {
  emitOutputSet,
  emitPerConceptFiles,
  OUTPUT_FORMATS,
  PER_CONCEPT_FORMATS,
  UNITS_OUTPUT_FORMATS,
  UNITS_PER_CONCEPT_FORMATS,
  type OutputFormat,
  type OutputSet,
  type EmitOutputSetOptions,
} from './output-set.js';
export {
  UNITS_CSV_COLUMNS,
  unitsToCsv,
  type UnitsCsvOptions,
} from './units-csv.js';
export { unitsNodeToTurtle } from './units-turtle.js';
