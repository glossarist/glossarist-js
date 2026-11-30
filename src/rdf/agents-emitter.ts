// Agents emitter — emits foaf:Person / prov:Organization from
// contributor declarations. Mirrors concept-browser's agents-emitter.ts.
//
// Each contributor becomes a foaf:Person + prov:Person + prov:Agent
// with foaf:name, optional foaf:mbox (mailto link), rdfs:seeAlso (url).
// Their organization (when provided) becomes a foaf:Organization +
// prov:Organization, and the person is linked via prov:actedOnBehalfOf.
//
// Role handling: Contributor#role is free text in site-config. When it
// names a member of the closed agent-role taxonomy (concept-model#105,
// ontologies/taxonomies/agent-role.ttl — contributor / maintainer /
// publisher), the role is ALSO emitted as a gloss:agentRole IRI — the
// owl:ObjectProperty the concept-model shapes bind sh:valuesFrom to.
// The dcterms:description literal stays in every case so existing
// consumers keep working; unmatched free text degrades honestly to
// description only — no roles are invented.

import { namedNode, literal, quad } from './terms.js';
import { PREFIXES } from './prefixes.js';
import { RDF_TYPE, RDFS_LABEL } from './curie.js';

const PROV_NS    = PREFIXES.prov;
const FOAF_NS    = PREFIXES.foaf ?? 'http://xmlns.com/foaf/0.1/';
const DCTERMS_NS = PREFIXES.dcterms;
const RDFS_NS    = PREFIXES.rdfs;
const SKOS_NS    = PREFIXES.skos;

const PROV = {
  Person: `${PROV_NS}Person`,
  Organization: `${PROV_NS}Organization`,
  Agent: `${PROV_NS}Agent`,
  actedOnBehalfOf: `${PROV_NS}actedOnBehalfOf`,
} as const;
const FOAF = {
  Person: `${FOAF_NS}Person`,
  Organization: `${FOAF_NS}Organization`,
  name: `${FOAF_NS}name`,
  mbox: `${FOAF_NS}mbox`,
} as const;
const DCTERMS = {
  description: `${DCTERMS_NS}description`,
} as const;
const RDFS = {
  seeAlso: `${RDFS_NS}seeAlso`,
} as const;

// No hardcoded default agent/org base URIs. Callers MUST pass agentBase
// explicitly so agent IRIs reflect the consumer's domain.

// ── Agent-role taxonomy (canonical ontology identity, not deployment
// config — see concept-model ontologies/taxonomies/agent-role.ttl,
// landed in concept-model#105). Three-member closed SKOS ConceptScheme:
// contributor (supplied content), maintainer (governs the register),
// publisher (issues the register). IRIs mirror the .ttl exactly.
//
// gloss:agentRole (the object property linking an Agent to a scheme
// member, sh:valuesFrom-bound in glossarist.shacl.ttl) shares its IRI
// with the scheme itself — concept-model's name-as-scheme convention
// (gloss:completeness precedent). The vendored context predates #105,
// so the constant is declared here rather than read from the generated
// PRED; same forward-compatible pattern as PRESENCE_NS/COUNT_NS.
export const AGENT_ROLE_SCHEME = 'https://www.glossarist.org/ontologies/agentRole';
export const AGENT_ROLE_PREDICATE = AGENT_ROLE_SCHEME;
export const AGENT_ROLE_IRIS = {
  contributor: `${AGENT_ROLE_SCHEME}/contributor`,
  maintainer: `${AGENT_ROLE_SCHEME}/maintainer`,
  publisher: `${AGENT_ROLE_SCHEME}/publisher`,
} as const;
export type AgentRoleName = keyof typeof AGENT_ROLE_IRIS;

const AGENT_ROLE_BY_TOKEN: ReadonlyMap<string, string> = new Map(
  (Object.entries(AGENT_ROLE_IRIS) as ReadonlyArray<[AgentRoleName, string]>)
    .map(([name, iri]) => [name, iri]),
);

/**
 * Resolve a free-text contributor role to its agent-role taxonomy IRI.
 * Matching is trimmed and case-insensitive against the three scheme
 * members (contributor, maintainer, publisher). Anything else —
 * "Senior Editor", "Reviewer" — returns undefined: callers keep the
 * value as dcterms:description free text. No roles are invented.
 */
export function agentRoleIri(role: string | null | undefined): string | undefined {
  if (role == null) return undefined;
  return AGENT_ROLE_BY_TOKEN.get(String(role).trim().toLowerCase());
}

export interface Contributor {
  name: string;
  role?: string;
  organization?: string;
  url?: string;
  email?: string;
}
export interface AgentInput {
  slug: string;
  name: string;
  role?: string;
  organization?: string;
  url?: string;
  email?: string;
  agentIri: string;
}

/**
 * Slugify a name for IRIs. Lowercase, ASCII, hyphenated.
 */
export function slugify(input: unknown): string {
  return String(input)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function agentsFromContributors(contributors: ReadonlyArray<Contributor> | null | undefined, agentBase: string): AgentInput[] {
  if (!agentBase) throw new Error('agentsFromContributors requires agentBase — the deployment canonical URI root for agents (e.g. https://www.example.org/agent). glossarist-js does NOT default to glossarist.org.');
  return (contributors ?? []).map(c => {
    const slug = slugify(c.name);
    return {
      slug,
      name: c.name,
      role: c.role,
      organization: c.organization,
      url: c.url,
      email: c.email,
      agentIri: `${agentBase}/${slug}`,
    };
  });
}

/**
 * Emits foaf:Person + prov:Organization quads for a list of agents.
 *
 * Returns a generator of quads AND the set of unique person and
 * organization IRIs emitted. Organizations are deduplicated — the
 * same org across multiple contributors is emitted once.
 *
 * @param {readonly AgentInput[]} agents
 * @param {Object} [options]
 * @param {string} [options.orgBase] — default https://glossarist.org/org
 * @returns {Generator<Quad, void, unknown>}
 */
export function* agentsToQuads(agents: readonly AgentInput[], options: { orgBase: string }) {
  const orgBase = options.orgBase;
  if (!orgBase) throw new Error('agentsToQuads requires options.orgBase — the deployment canonical URI root for organizations.');
  const emittedOrgs = new Set<string>();

  for (const a of agents ?? []) {
    const person = namedNode(a.agentIri);
    yield quad(person, namedNode(RDF_TYPE), namedNode(FOAF.Person));
    yield quad(person, namedNode(RDF_TYPE), namedNode(PROV.Person));
    yield quad(person, namedNode(RDF_TYPE), namedNode(PROV.Agent));
    yield quad(person, namedNode(FOAF.name), literal(a.name));

    if (a.email) {
      yield quad(person, namedNode(FOAF.mbox), namedNode(`mailto:${a.email}`));
    }
    if (a.url) {
      yield quad(person, namedNode(RDFS.seeAlso), namedNode(a.url));
    }
    if (a.role) {
      yield quad(person, namedNode(DCTERMS.description), literal(a.role));
      // Typed role alongside the literal (backward compat): when the
      // free text names an agent-role taxonomy member, emit the
      // gloss:agentRole IRI the concept-model shapes expect.
      const roleIri = agentRoleIri(a.role);
      if (roleIri) {
        yield quad(person, namedNode(AGENT_ROLE_PREDICATE), namedNode(roleIri));
      }
    }

    if (a.organization) {
      const orgSlug = slugify(a.organization);
      const orgIri = `${orgBase}/${orgSlug}`;
      yield quad(person, namedNode(PROV.actedOnBehalfOf), namedNode(orgIri));

      if (!emittedOrgs.has(orgIri)) {
        emittedOrgs.add(orgIri);
        const org = namedNode(orgIri);
        yield quad(org, namedNode(RDF_TYPE), namedNode(FOAF.Organization));
        yield quad(org, namedNode(RDF_TYPE), namedNode(PROV.Organization));
        yield quad(org, namedNode(RDF_TYPE), namedNode(PROV.Agent));
        yield quad(org, namedNode(FOAF.name), literal(a.organization));
      }
    }
  }
}

// Canonical labels for the scheme and its members, mirroring
// ontologies/taxonomies/agent-role.ttl's skos:prefLabel values. Like the
// member IRIs above, these are canonical ontology identity, not
// deployment configuration (CLAUDE.md rule 4).
const AGENT_ROLE_SCHEME_LABEL = 'Agent Role';
const AGENT_ROLE_MEMBER_LABELS: Readonly<Record<AgentRoleName, string>> = {
  contributor: 'contributor',
  maintainer: 'maintainer',
  publisher: 'publisher',
};

/**
 * Emits the closed agent-role SKOS ConceptScheme itself (concept-model
 * ontologies/taxonomies/agent-role.ttl, concept-model#105): the scheme
 * node, the three member concepts, skos:inScheme back-links on members
 * and skos:hasTopConcept links from the scheme. Same scheme shape as
 * vocabularySchemeToQuads emits for the enumeration vocabularies.
 *
 * Gap 6 of #159: agentsToQuads references the member IRIs via
 * gloss:agentRole, but the scheme itself was left as a caller concern
 * ("constructible from the exported constants"). Call this alongside
 * agentsToQuads and agents.ttl is self-contained — no hand-building.
 *
 * Takes no input and touches no deployment configuration: everything
 * derives from the exported AGENT_ROLE_* constants plus the canonical
 * labels, so output is deterministic across calls and across callers.
 * The emitted quads are disjoint from agentsToQuads' instance data (the
 * gloss:agentRole link uses the scheme IRI as predicate, the scheme
 * emission uses it only as subject/object), so merging both into one
 * graph duplicates nothing.
 */
export function* agentsSchemeToQuads() {
  const schemeSubject = namedNode(AGENT_ROLE_SCHEME);

  yield quad(schemeSubject, namedNode(RDF_TYPE), namedNode(`${SKOS_NS}ConceptScheme`));
  yield quad(schemeSubject, namedNode(RDFS_LABEL), literal(AGENT_ROLE_SCHEME_LABEL, 'en'));

  for (const [name, iri] of Object.entries(AGENT_ROLE_IRIS) as ReadonlyArray<[AgentRoleName, string]>) {
    const memberSubject = namedNode(iri);

    yield quad(memberSubject, namedNode(RDF_TYPE), namedNode(`${SKOS_NS}Concept`));
    yield quad(memberSubject, namedNode(RDFS_LABEL), literal(AGENT_ROLE_MEMBER_LABELS[name], 'en'));
    yield quad(memberSubject, namedNode(`${SKOS_NS}inScheme`), schemeSubject);
    yield quad(schemeSubject, namedNode(`${SKOS_NS}hasTopConcept`), memberSubject);
  }
}
