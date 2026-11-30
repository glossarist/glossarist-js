// Semantic search client (ROADMAP 2.4 P1) for the glossarist-server
// GET /v1/search endpoint (glossarist/glossarist-server#32).
//
// Wire contract (glossarist-server src/semantic.ts `semanticSearch` +
// src/routes.ts `search`, verified against the live deployment on
// 2026-11-30 — see test/fixtures/search/PROVENANCE.md):
//
//   semantic mode  (?semantic=true)
//     { query, semantic: true, lang: "<lang>" | "all",
//       hits: [{ register, uuid, lang, designation, identifier, score }] }
//
//   keyword mode   (semantic param omitted)
//     { query, hits: [{ register, uuid, lang, designation,
//                       normative_status }] }
//
// Score and provenance semantics (glossarist-server docs/EVIDENCE.md #36
// and src/semantic.ts — stated honestly, not aspirationally):
//
// - Hits are DESIGNATION-level, not concept-level: the Vectorize index is
//   seeded with one vector per (register, uuid, lang) designation (vector
//   id `<register>:<uuid>:<lang>`), so one concept surfaces once per
//   designation per language. Dedupe by `(register, uuid)` for
//   concept-level result lists.
// - One Vectorize namespace per language; a query without `lang` searches
//   every namespace and the response reports `lang: "all"`. The embedding
//   model is multilingual (Workers AI bge-m3 on current deployments), so
//   cross-lingual queries work (e.g. English query → French designations).
// - `score` is the Vectorize similarity value rounded to 4 decimals
//   server-side. Higher is more similar. It is not a probability, a
//   percentage, or a rank, and there is no documented cutoff at which a
//   hit stops being "relevant".
// - The embedding model and dimensions are server deployment details
//   (currently bge-m3, 1024-dim) and are deliberately not encoded here.
//
// Transport is the global fetch — no runtime dependencies. Tests (and
// non-default transports) inject a stub via `SearchOptions.fetch`.

import { GlossaristError, InvalidInputError } from '../errors.js';

const SEARCH_PATH = '/v1/search';

/**
 * Where a semantic hit came from. Derived client-side from the wire
 * fields — the server does not send an explicit provenance object; the
 * derivation follows the documented seeding scheme (one designation
 * vector per language namespace, server EVIDENCE #36).
 */
export interface SearchHitProvenance {
  /**
   * Always `'designation'`: matches come from designation-level vectors,
   * never concept-level ones. Definition-level embeddings are future
   * work on the server, not a mode this client can request.
   */
  level: 'designation';
  /**
   * Vectorize namespace the match lives in — one namespace per language.
   * Equal to the hit's `lang`.
   */
  namespace: string;
}

/** One result row. Semantic and keyword modes share this shape; the
 * mode-specific fields are optional and documented per field. */
export interface SearchHit {
  /** Register (dataset) identifier, e.g. `"vim-1993"`. */
  register: string;
  /** Concept UUID within the register. */
  uuid: string;
  /** Language of the matched designation (the Vectorize namespace). */
  lang: string;
  /** The matched designation text itself. */
  designation: string;
  /**
   * Concept identifier carried in the vector metadata. May be null: the
   * server normalizes empty strings to null, and keyword mode does not
   * return identifiers at all (normalized to null here).
   */
  identifier: string | null;
  /**
   * Vectorize similarity rounded to 4 decimals server-side; higher is
   * more similar (semantic mode only — undefined in keyword mode).
   */
  score?: number;
  /** Normative status of the designation row (keyword mode only). */
  normativeStatus?: string | null;
  /** Semantic mode only. See {@link SearchHitProvenance}. */
  provenance?: SearchHitProvenance;
}

/** Parsed response of a `?semantic=true` search. */
export interface SemanticSearchResult {
  query: string;
  semantic: true;
  /** Requested language, or `"all"` when every namespace was searched. */
  lang: string;
  hits: SearchHit[];
}

/** Parsed response of a keyword (LIKE) search — semantic omitted. */
export interface KeywordSearchResult {
  query: string;
  hits: SearchHit[];
}

export type SearchResult = SemanticSearchResult | KeywordSearchResult;

export interface SearchOptions {
  /**
   * Vector search over designation embeddings. Omit (or pass false) for
   * keyword LIKE search over the same endpoint.
   */
  semantic?: boolean;
  /** Restrict the search to one language namespace. */
  lang?: string;
  /** Maximum hits. The server clamps: 25 in semantic mode, 100 in keyword. */
  limit?: number;
  /**
   * Transport override (tests, proxies). Defaults to the global fetch.
   * Must return a Response with a JSON body on success.
   */
  fetch?: typeof fetch;
}

function requireQuery(query: string): string {
  if (typeof query !== 'string' || query.trim() === '') {
    throw new InvalidInputError('query must be a non-empty string');
  }
  return query.trim();
}

/** Linear-time trailing-slash trim. A regex (`/\/+$/`) on uncontrolled
 * endpoint input is polynomial on strings of repeated slashes
 * (CodeQL js/polynomial-redos), so this is done by hand. */
function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

/**
 * Builds the request URL against a glossarist-server deployment. The
 * endpoint may be the deployment base (`https://host`) or already point
 * at the search route (`https://host/v1/search`); any pre-existing query
 * string or fragment is dropped — the search parameters are owned here.
 */
export function buildSearchUrl(endpoint: string, query: string, opts: SearchOptions = {}): string {
  if (typeof endpoint !== 'string' || endpoint.trim() === '') {
    throw new InvalidInputError('endpoint must be a non-empty base URL string');
  }
  const q = requireQuery(query);
  let url: URL;
  try {
    url = new URL(stripTrailingSlashes(endpoint));
  } catch {
    throw new InvalidInputError(`endpoint is not a valid absolute URL: ${endpoint}`);
  }
  const path = stripTrailingSlashes(url.pathname);
  if (!path.endsWith(SEARCH_PATH)) {
    url.pathname = `${path}${SEARCH_PATH}`;
  }
  url.hash = '';
  // Assembled with encodeURIComponent (not URLSearchParams) so spaces
  // serialize as %20 — matching the documented request format.
  const params: string[] = [`q=${encodeURIComponent(q)}`];
  if (opts.semantic) params.push('semantic=true');
  if (opts.lang !== undefined) {
    if (typeof opts.lang !== 'string' || opts.lang.trim() === '') {
      throw new InvalidInputError('opts.lang must be a non-empty string');
    }
    params.push(`lang=${encodeURIComponent(opts.lang.trim())}`);
  }
  if (opts.limit !== undefined) {
    if (!Number.isInteger(opts.limit) || opts.limit <= 0) {
      throw new InvalidInputError('opts.limit must be a positive integer');
    }
    params.push(`limit=${String(opts.limit)}`);
  }
  url.search = params.join('&');
  return url.toString();
}

function requiredString(hit: Record<string, unknown>, key: string, index: number): string {
  const value = hit[key];
  if (typeof value !== 'string' || value === '') {
    throw new InvalidInputError(`hits[${index}].${key} must be a non-empty string`);
  }
  return value;
}

function optionalNumber(value: unknown, key: string, index: number): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number') {
    throw new InvalidInputError(`hits[${index}].${key} must be a number`);
  }
  return value;
}

function optionalStringOrNull(value: unknown, key: string, index: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new InvalidInputError(`hits[${index}].${key} must be a string or null`);
  }
  return value;
}

/** Server sends `metadata.identifier || null`; keyword mode omits the key
 * entirely — both normalize to null. */
function normalizedIdentifier(value: unknown): string | null {
  if (typeof value === 'string' && value !== '') return value;
  return null;
}

function parseHit(raw: unknown, index: number, semanticBody: boolean): SearchHit {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new InvalidInputError(`hits[${index}] must be a JSON object`);
  }
  const hit = raw as Record<string, unknown>;
  const parsed: SearchHit = {
    register: requiredString(hit, 'register', index),
    uuid: requiredString(hit, 'uuid', index),
    lang: requiredString(hit, 'lang', index),
    designation: requiredString(hit, 'designation', index),
    identifier: normalizedIdentifier(hit.identifier),
  };
  const score = optionalNumber(hit.score, 'score', index);
  if (score !== undefined) parsed.score = score;
  const normativeStatus = optionalStringOrNull(hit.normative_status, 'normative_status', index);
  if (normativeStatus !== undefined) parsed.normativeStatus = normativeStatus;
  if (semanticBody) {
    parsed.provenance = { level: 'designation', namespace: parsed.lang };
  }
  return parsed;
}

/**
 * Normalizes a `/v1/search` response payload (parsed JSON) into typed
 * results. Pure — no network. Mode is detected from the wire: a body
 * carrying `semantic: true` yields {@link SemanticSearchResult} (with
 * per-hit provenance), anything else yields {@link KeywordSearchResult}.
 * Throws {@link InvalidInputError} on any shape deviation so callers
 * never receive partially-validated data.
 */
export function parseSearchResponse(payload: unknown): SearchResult {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new InvalidInputError('search response must be a JSON object');
  }
  const body = payload as Record<string, unknown>;
  if (typeof body.query !== 'string') {
    throw new InvalidInputError('search response is missing the "query" string field');
  }
  if (!Array.isArray(body.hits)) {
    throw new InvalidInputError('search response is missing the "hits" array');
  }
  const semanticBody = body.semantic === true;
  const query: string = body.query;
  const hits = body.hits.map((hit, index) => parseHit(hit, index, semanticBody));
  if (semanticBody) {
    return {
      query,
      semantic: true,
      lang: typeof body.lang === 'string' ? body.lang : 'all',
      hits,
    };
  }
  return { query, hits };
}

async function problemDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof body.title === 'string') parts.push(body.title);
    if (typeof body.detail === 'string') parts.push(body.detail);
    return parts.length > 0 ? `: ${parts.join(' — ')}` : '';
  } catch {
    return '';
  }
}

/**
 * Queries a glossarist-server deployment's `/v1/search` endpoint.
 *
 * With `opts.semantic: true` this is vector search over designation
 * embeddings (per-language namespaces; cross-lingual; see the module
 * header for score/provenance semantics). Without it, the same endpoint
 * does a keyword LIKE search; the response is parsed with the same
 * result typing where the shapes coincide (no score, no provenance;
 * `normativeStatus` instead).
 *
 * Throws {@link InvalidInputError} for bad input or malformed responses
 * and {@link GlossaristError} for transport and HTTP failures (the
 * message carries the status plus the problem `title`/`detail` when the
 * server sends a problem+json body).
 */
export async function requestSearch(
  endpoint: string,
  query: string,
  opts: SearchOptions = {},
): Promise<SearchResult> {
  const url = buildSearchUrl(endpoint, query, opts);
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  let res: Response;
  try {
    res = await doFetch(url, { method: 'GET', headers: { accept: 'application/json' } });
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    throw new GlossaristError(`search request failed: ${url}`, { cause: error });
  }
  if (!res.ok) {
    throw new GlossaristError(`search request failed: HTTP ${res.status} from ${url}${await problemDetail(res)}`);
  }
  let payload: unknown;
  try {
    payload = await res.json();
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    throw new GlossaristError(`search response from ${url} is not valid JSON`, { cause: error });
  }
  return parseSearchResponse(payload);
}
