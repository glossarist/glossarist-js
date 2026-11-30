// Tests for the agents emitter's agent-role taxonomy handling: the
// closed three-member SKOS scheme from concept-model
// (ontologies/taxonomies/agent-role.ttl, concept-model#105) is emitted
// as typed gloss:agentRole IRIs alongside the free-text
// dcterms:description literal, which stays for backward compat.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  agentsFromContributors,
  agentsToQuads,
  agentsSchemeToQuads,
  agentRoleIri,
  AGENT_ROLE_SCHEME,
  AGENT_ROLE_PREDICATE,
  AGENT_ROLE_IRIS,
  collectQuads,
  writeTurtleSync,
} from '../../src/rdf/index.js';

const AGENT_BASE = 'https://example.org/agent';
const ORG_BASE = 'https://example.org/org';
const DCTERMS_DESCRIPTION = 'http://purl.org/dc/terms/description';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const SKOS_CONCEPT_SCHEME = 'http://www.w3.org/2004/02/skos/core#ConceptScheme';
const SKOS_CONCEPT = 'http://www.w3.org/2004/02/skos/core#Concept';
const SKOS_IN_SCHEME = 'http://www.w3.org/2004/02/skos/core#inScheme';
const SKOS_HAS_TOP_CONCEPT = 'http://www.w3.org/2004/02/skos/core#hasTopConcept';

interface ContributorLike { name: string; role?: string }

function quadsFor(contributors: ReadonlyArray<ContributorLike>) {
  const agents = agentsFromContributors(contributors, AGENT_BASE);
  return collectQuads(agentsToQuads(agents, { orgBase: ORG_BASE }));
}

describe('agent-role taxonomy constants', () => {
  it('mirror concept-model ontologies/taxonomies/agent-role.ttl exactly', () => {
    assert.equal(AGENT_ROLE_SCHEME, 'https://www.glossarist.org/ontologies/agentRole');
    assert.deepEqual(AGENT_ROLE_IRIS, {
      contributor: 'https://www.glossarist.org/ontologies/agentRole/contributor',
      maintainer: 'https://www.glossarist.org/ontologies/agentRole/maintainer',
      publisher: 'https://www.glossarist.org/ontologies/agentRole/publisher',
    });
    // Name-as-scheme convention: the gloss:agentRole object property
    // shares its IRI with the scheme (gloss:completeness precedent).
    assert.equal(AGENT_ROLE_PREDICATE, AGENT_ROLE_SCHEME);
  });
});

describe('agentRoleIri', () => {
  it('matches scheme members case-insensitively and trims whitespace', () => {
    assert.equal(agentRoleIri('contributor'), AGENT_ROLE_IRIS.contributor);
    assert.equal(agentRoleIri('maintainer'), AGENT_ROLE_IRIS.maintainer);
    assert.equal(agentRoleIri('Maintainer'), AGENT_ROLE_IRIS.maintainer);
    assert.equal(agentRoleIri('MAINTAINER'), AGENT_ROLE_IRIS.maintainer);
    assert.equal(agentRoleIri('  Contributor  '), AGENT_ROLE_IRIS.contributor);
    assert.equal(agentRoleIri('Publisher'), AGENT_ROLE_IRIS.publisher);
  });

  it('returns undefined for free text, blank, and missing roles', () => {
    assert.equal(agentRoleIri('Senior Editor'), undefined);
    assert.equal(agentRoleIri('editor'), undefined);
    assert.equal(agentRoleIri(''), undefined);
    assert.equal(agentRoleIri('   '), undefined);
    assert.equal(agentRoleIri(null), undefined);
    assert.equal(agentRoleIri(undefined), undefined);
  });
});

describe('agentsToQuads role emission', () => {
  it('emits the taxonomy IRI for a matched role alongside the description literal', () => {
    const quads = quadsFor([{ name: 'Ronald Tse', role: 'maintainer' }]);
    const person = `${AGENT_BASE}/ronald-tse`;
    const typed = quads.filter(q => q.subject.value === person && q.predicate.value === AGENT_ROLE_PREDICATE);
    assert.equal(typed.length, 1);
    assert.equal(typed[0].object.termType, 'NamedNode');
    assert.equal(typed[0].object.value, AGENT_ROLE_IRIS.maintainer);
    // Backward compat: existing dcterms:description readers keep working.
    assert.ok(quads.some(q =>
      q.subject.value === person
      && q.predicate.value === DCTERMS_DESCRIPTION
      && q.object.value === 'maintainer'));
  });

  it('keeps unmatched free text as dcterms:description only — no invented roles', () => {
    const quads = quadsFor([{ name: 'Jane Doe', role: 'Senior Editor' }]);
    const person = `${AGENT_BASE}/jane-doe`;
    assert.ok(quads.some(q =>
      q.subject.value === person
      && q.predicate.value === DCTERMS_DESCRIPTION
      && q.object.value === 'Senior Editor'));
    assert.ok(!quads.some(q => q.predicate.value === AGENT_ROLE_PREDICATE));
  });

  it('matches roles case-insensitively in emitted quads', () => {
    const cases = [
      ['Contributor', AGENT_ROLE_IRIS.contributor],
      ['PUBLISHER', AGENT_ROLE_IRIS.publisher],
    ] as const;
    for (const [text, iri] of cases) {
      const quads = quadsFor([{ name: 'X Y', role: text }]);
      const typed = quads.find(q => q.predicate.value === AGENT_ROLE_PREDICATE);
      assert.ok(typed, `expected a typed role quad for role "${text}"`);
      assert.equal(typed.object.value, iri);
    }
  });

  it('emits no role quads when role is absent', () => {
    const quads = quadsFor([{ name: 'No Role' }]);
    assert.ok(!quads.some(q => q.predicate.value === AGENT_ROLE_PREDICATE));
    assert.ok(!quads.some(q => q.predicate.value === DCTERMS_DESCRIPTION));
  });

  it('renders the typed IRI in Turtle output for a matched role', () => {
    const turtle = writeTurtleSync(quadsFor([{ name: 'Ronald Tse', role: 'maintainer' }]));
    assert.ok(turtle.includes(
      '<https://www.glossarist.org/ontologies/agentRole> <https://www.glossarist.org/ontologies/agentRole/maintainer>',
    ), `expected the gloss:agentRole triple in Turtle:\n${turtle}`);
    assert.ok(turtle.includes('<http://purl.org/dc/terms/description> "maintainer"'));
  });

  it('renders unmatched roles as description-only Turtle', () => {
    const turtle = writeTurtleSync(quadsFor([{ name: 'Jane Doe', role: 'Senior Editor' }]));
    assert.ok(turtle.includes('<http://purl.org/dc/terms/description> "Senior Editor"'));
    assert.ok(!turtle.includes('<https://www.glossarist.org/ontologies/agentRole>'));
  });
});

// Triple-level key for dedup/ordering checks (all objects here are
// named nodes or plain literals, so .value is unambiguous for this file).
function quadKey(q: { subject: { value: string }; predicate: { value: string }; object: { value: string } }) {
  return `${q.subject.value}|${q.predicate.value}|${q.object.value}`;
}

describe('agentsSchemeToQuads', () => {
  it('emits the skos:ConceptScheme node with its canonical label', () => {
    const quads = collectQuads(agentsSchemeToQuads());
    assert.ok(quads.some(q =>
      q.subject.value === AGENT_ROLE_SCHEME
      && q.predicate.value === RDF_TYPE
      && q.object.value === SKOS_CONCEPT_SCHEME));
    assert.ok(quads.some(q =>
      q.subject.value === AGENT_ROLE_SCHEME
      && q.predicate.value === RDFS_LABEL
      && q.object.value === 'Agent Role'));
    // Name-as-scheme convention: the scheme node is never the predicate
    // of its own scheme quads (the gloss:agentRole link role belongs to
    // instance data from agentsToQuads).
    assert.ok(!quads.some(q => q.predicate.value === AGENT_ROLE_PREDICATE));
  });

  it('emits all three members: skos:Concept + label + inScheme + hasTopConcept', () => {
    const quads = collectQuads(agentsSchemeToQuads());
    for (const [name, iri] of Object.entries(AGENT_ROLE_IRIS)) {
      assert.ok(quads.some(q =>
        q.subject.value === iri && q.predicate.value === RDF_TYPE && q.object.value === SKOS_CONCEPT),
        `expected ${name} typed skos:Concept`);
      assert.ok(quads.some(q =>
        q.subject.value === iri && q.predicate.value === RDFS_LABEL && q.object.value === name),
        `expected rdfs:label "${name}"`);
      assert.ok(quads.some(q =>
        q.subject.value === iri && q.predicate.value === SKOS_IN_SCHEME && q.object.value === AGENT_ROLE_SCHEME),
        `expected ${name} skos:inScheme the scheme`);
      assert.ok(quads.some(q =>
        q.subject.value === AGENT_ROLE_SCHEME && q.predicate.value === SKOS_HAS_TOP_CONCEPT && q.object.value === iri),
        `expected skos:hasTopConcept pointing at ${name}`);
    }
    // 2 scheme quads + 3 members × 4 quads — no extras.
    assert.equal(quads.length, 14);
  });

  it('coexists with agentsToQuads instance data without duplicate triples', () => {
    const agents = agentsFromContributors([
      { name: 'Ronald Tse', role: 'maintainer' },
      { name: 'Jane Doe', role: 'Senior Editor' },
    ], AGENT_BASE);
    const instanceQuads = collectQuads(agentsToQuads(agents, { orgBase: ORG_BASE }));
    const schemeQuads = collectQuads(agentsSchemeToQuads());
    const merged = [...instanceQuads, ...schemeQuads];
    // Disjoint populations: merging emits no triple twice.
    assert.equal(new Set(merged.map(quadKey)).size, merged.length);
    // The typed role link from #159 still resolves into the same graph…
    assert.ok(merged.some(q =>
      q.subject.value === `${AGENT_BASE}/ronald-tse`
      && q.predicate.value === AGENT_ROLE_PREDICATE
      && q.object.value === AGENT_ROLE_IRIS.maintainer));
    // …and the scheme the link points into is now present alongside it.
    assert.ok(merged.some(q =>
      q.subject.value === AGENT_ROLE_SCHEME
      && q.predicate.value === RDF_TYPE
      && q.object.value === SKOS_CONCEPT_SCHEME));
  });

  it('is deterministic across repeated calls with no internal duplication', () => {
    const first = collectQuads(agentsSchemeToQuads());
    const second = collectQuads(agentsSchemeToQuads());
    assert.deepEqual(first.map(quadKey), second.map(quadKey));
    assert.equal(new Set(first.map(quadKey)).size, first.length);
  });

  it('renders a self-contained scheme in Turtle', () => {
    const turtle = writeTurtleSync(collectQuads(agentsSchemeToQuads()));
    assert.ok(turtle.includes(
      `<${AGENT_ROLE_SCHEME}> a <${SKOS_CONCEPT_SCHEME}>`,
    ), `expected the ConceptScheme type triple in Turtle:\n${turtle}`);
    assert.ok(turtle.includes(`<${SKOS_HAS_TOP_CONCEPT}> <${AGENT_ROLE_IRIS.contributor}>`));
    assert.ok(turtle.includes(`"Agent Role"@en`));
    // One Turtle block per member: typed, labelled, inScheme'd back.
    const blocks = turtle.split('\n\n').map(b => b.trim()).filter(Boolean);
    for (const [name, iri] of Object.entries(AGENT_ROLE_IRIS)) {
      const block = blocks.find(b => b.startsWith(`<${iri}> `));
      assert.ok(block, `expected a Turtle block for ${name}:\n${turtle}`);
      assert.ok(block.includes(`<${SKOS_IN_SCHEME}> <${AGENT_ROLE_SCHEME}>`),
        `expected ${iri} skos:inScheme in Turtle:\n${turtle}`);
      assert.ok(block.includes(`"${name}"@en`), `expected label "${name}" in Turtle:\n${turtle}`);
    }
  });
});
