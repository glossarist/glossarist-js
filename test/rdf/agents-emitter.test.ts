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
