// Public RDF layer. Mirrors lib/glossarist/rdf/ in glossarist-ruby.
export { PRED, PREFIXES, SKOSXL, WELL_KNOWN } from './prefixes.js';
export {
  resolveIri,
  compactIri,
  isAbsoluteIri,
  RDF_TYPE,
  RDF_VALUE,
  RDFS_LABEL,
} from './curie.js';
export { deterministicBnodeId } from './bnode-id.js';
export { deterministicId, deterministicBnode } from './deterministic-id.js';
export { encodeIriPathSegment } from './iri.js';
export { namedNode, blankNode, literal, defaultGraph, quad } from './terms.js';
export {
  conceptUri,
  conceptToQuads,
} from './gloss-concept.js';
export {
  localizedConceptUri,
  localizedConceptToQuads,
} from './gloss-localized-concept.js';
export {
  designationToQuads,
  skosLabelPredicate,
  skosxlLabelPredicate,
} from './gloss-designation.js';
export { detailedDefinitionToQuads } from './gloss-detailed-definition.js';
export { conceptSourceToQuads } from './gloss-source.js';
export { partitiveMemberToQuads, MULTIPLICITY_NS, PRESENCE_NS, COUNT_NS } from './gloss-partitive-member.js';
export { partitiveRelationToQuads, partitiveRelationSubjectUri } from './gloss-partitive-relation.js';
export {
  nonVerbalRepToQuads,
  nonVerbalEntityToQuads,
  nonVerbalEntityUri,
} from './gloss-non-verbal-rep.js';
export {
  vocabularySchemeToQuads,
  vocabularyToQuads,
} from './vocabulary-emitter.js';
export { datasetToQuads } from './dataset-emitter.js';
export { groupToQuads } from './group-emitter.js';
export { bibliographyToQuads, bibliographyEntryIri, normalizeBibliographyData } from './bibliography-emitter.js';
export { buildActivityIri, buildActivityToQuads } from './build-activity-emitter.js';
export {
  agentsFromContributors,
  agentsToQuads,
  agentsSchemeToQuads,
  slugify,
  agentRoleIri,
  AGENT_ROLE_SCHEME,
  AGENT_ROLE_PREDICATE,
  AGENT_ROLE_IRIS,
} from './agents-emitter.js';
export { versionToQuads, versionHistoryToQuads } from './version-emitter.js';
export { imageVariantIri, imageVariantToQuads } from './image-variant-emitter.js';
export {
  collectQuads,
  writeTurtle,
  writeNTriples,
  writeJsonld,
  writeJsonldDirect,
  writeJsonldReference,
  sortQuads,
} from './document-writer.js';
export { writeTurtleSync } from './write-turtle-sync.js';
// SHACL validator moved to glossarist/rdf/shacl subpath — it depends on
// node:fs/promises, node:path, node:url at module top-level, which would
// break browser bundles. Importing 'glossarist/rdf' alone is browser-safe.
export { quadSectionsToClassInstances } from './sections-builder.js';
export { provenanceToQuads } from './provenance-emitter.js';
// Units/quantities wire-node layer (ROADMAP 2.4 P3): the deployed tenant
// JSON-LD shape → quads, for the output-set units projection.
export {
  QUDT_SCHEMA_NS,
  UNITS_PREFIXES,
  UNITS_ITEM_TYPES,
  isUnitsEntry,
  unitsNodeToQuads,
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
  type UnitsEntry,
} from './units-node.js';
