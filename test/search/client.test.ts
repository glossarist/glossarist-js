// Tests for the semantic-search client (ROADMAP 2.4 P1,
// glossarist/glossarist-server#32).
//
// The fixtures under test/fixtures/search/ are REAL response bodies
// captured from the production deployment (vocab.oimlsmart.org) — see
// test/fixtures/search/PROVENANCE.md. There is no network in this suite:
// fetch is stubbed at the SearchOptions boundary (and once at
// globalThis.fetch to prove the default transport resolves).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GlossaristError, InvalidInputError } from '../../src/errors.js';
import {
  buildSearchUrl,
  parseSearchResponse,
  requestSearch,
} from '../../src/search/client.js';
import type { KeywordSearchResult, SearchHit, SemanticSearchResult } from '../../src/search/client.js';
import { search as searchFacade } from '../../src/index.js';

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../fixtures/search/${name}`, import.meta.url), 'utf8'));
}

function stubFetch(payload: unknown, status = 200, contentType = 'application/json'): {
  fetch: typeof fetch;
  calls: { url: string; init: RequestInit | undefined }[];
} {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const stub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': contentType } });
  }) as typeof fetch;
  return { fetch: stub as typeof fetch, calls };
}

describe('buildSearchUrl', () => {
  it('appends /v1/search to a deployment base', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org', 'measuring'),
      'https://vocab.example.org/v1/search?q=measuring',
    );
  });

  it('tolerates a trailing slash on the endpoint', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org/', 'measuring'),
      'https://vocab.example.org/v1/search?q=measuring',
    );
  });

  it('strips runs of trailing slashes in linear time (js/polynomial-redos regression)', () => {
    const slashes = '/'.repeat(200_000);
    assert.equal(
      buildSearchUrl(`https://vocab.example.org${slashes}`, 'q'),
      'https://vocab.example.org/v1/search?q=q',
    );
    assert.equal(
      buildSearchUrl(`https://vocab.example.org/v1/search${slashes}`, 'q'),
      'https://vocab.example.org/v1/search?q=q',
    );
  });

  it('accepts an endpoint that already points at the search route', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org/v1/search', 'measuring'),
      'https://vocab.example.org/v1/search?q=measuring',
    );
  });

  it('drops any pre-existing query string and fragment on the endpoint', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org/v1/search?old=1#frag', 'measuring'),
      'https://vocab.example.org/v1/search?q=measuring',
    );
  });

  it('percent-encodes the query', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org', 'instrument for measuring'),
      'https://vocab.example.org/v1/search?q=instrument%20for%20measuring',
    );
  });

  it('sets semantic=true only when requested', () => {
    const plain = buildSearchUrl('https://vocab.example.org', 'q');
    assert.ok(!plain.includes('semantic'), `keyword URL must omit semantic: ${plain}`);
    const semantic = buildSearchUrl('https://vocab.example.org', 'q', { semantic: true });
    assert.equal(semantic, 'https://vocab.example.org/v1/search?q=q&semantic=true');
  });

  it('carries lang and limit options', () => {
    assert.equal(
      buildSearchUrl('https://vocab.example.org', 'q', { semantic: true, lang: ' fra ', limit: 3 }),
      'https://vocab.example.org/v1/search?q=q&semantic=true&lang=fra&limit=3',
    );
  });

  it('throws InvalidInputError for empty endpoint', () => {
    assert.throws(() => buildSearchUrl('', 'q'), InvalidInputError);
    assert.throws(() => buildSearchUrl('   ', 'q'), InvalidInputError);
  });

  it('throws InvalidInputError for a non-URL endpoint', () => {
    assert.throws(() => buildSearchUrl('not a url', 'q'), InvalidInputError);
  });

  it('throws InvalidInputError for an empty or whitespace query', () => {
    assert.throws(() => buildSearchUrl('https://vocab.example.org', ''), InvalidInputError);
    assert.throws(() => buildSearchUrl('https://vocab.example.org', '   '), InvalidInputError);
  });

  it('throws InvalidInputError for an empty lang or non-positive limit', () => {
    assert.throws(
      () => buildSearchUrl('https://vocab.example.org', 'q', { lang: '  ' }),
      InvalidInputError,
    );
    assert.throws(
      () => buildSearchUrl('https://vocab.example.org', 'q', { limit: 0 }),
      InvalidInputError,
    );
    assert.throws(
      () => buildSearchUrl('https://vocab.example.org', 'q', { limit: 2.5 }),
      InvalidInputError,
    );
  });
});

describe('parseSearchResponse — real semantic fixture', () => {
  const result = parseSearchResponse(fixture('semantic-instrument-for-measuring.json')) as SemanticSearchResult;

  it('detects semantic mode from the wire', () => {
    assert.equal(result.semantic, true);
    assert.equal(result.query, 'instrument for measuring');
    assert.equal(result.lang, 'all');
  });

  it('parses every hit with the full typed shape', () => {
    assert.equal(result.hits.length, 10);
    for (const hit of result.hits) {
      assert.equal(typeof hit.register, 'string');
      assert.equal(typeof hit.uuid, 'string');
      assert.equal(typeof hit.lang, 'string');
      assert.equal(typeof hit.designation, 'string');
      assert.equal(typeof hit.score, 'number');
      assert.ok(hit.score > 0 && hit.score < 1, `score out of expected range: ${hit.score}`);
    }
  });

  it('derives designation-level provenance from the hit language', () => {
    for (const hit of result.hits) {
      assert.deepEqual(hit.provenance, { level: 'designation', namespace: hit.lang });
    }
  });

  it('preserves the top hit verbatim', () => {
    assert.deepEqual(result.hits[0], {
      register: 'viml-2013',
      uuid: '0.10',
      lang: 'eng',
      designation: 'measuring instrument',
      identifier: 'measuring instrument',
      score: 0.6394,
      provenance: { level: 'designation', namespace: 'eng' },
    } satisfies SearchHit);
  });

  it('keeps the server ranking order (scores non-increasing)', () => {
    const scores = result.hits.map((h) => h.score as number);
    for (let i = 1; i < scores.length; i++) {
      assert.ok(scores[i - 1] >= scores[i], `scores must not increase at index ${i}`);
    }
  });
});

describe('parseSearchResponse — cross-lingual semantic fixture', () => {
  const result = parseSearchResponse(fixture('semantic-cross-lingual-fra.json')) as SemanticSearchResult;

  it('reports the filtered namespace and French-language hits', () => {
    assert.equal(result.semantic, true);
    assert.equal(result.lang, 'fra');
    assert.equal(result.hits.length, 3);
    for (const hit of result.hits) {
      assert.equal(hit.lang, 'fra');
      assert.equal(hit.provenance?.namespace, 'fra');
    }
  });

  it('shows the cross-lingual case honestly: French designations, English identifiers', () => {
    const hit = result.hits[0];
    assert.match(hit.designation, /instrument de mesure/);
    assert.equal(hit.identifier, 'measuring instrument acceptable for verification');
    assert.equal(hit.score, 0.5125);
  });
});

describe('parseSearchResponse — real keyword fixture', () => {
  const result = parseSearchResponse(fixture('keyword-measuring-instrument.json')) as KeywordSearchResult;

  it('does not claim semantic mode', () => {
    assert.ok(!('semantic' in result), 'keyword result must not carry a semantic flag');
    assert.equal(result.query, 'measuring instrument');
  });

  it('normalizes keyword hits into the shared hit type', () => {
    assert.equal(result.hits.length, 5);
    for (const hit of result.hits) {
      assert.equal(hit.identifier, null, 'keyword wire hits carry no identifier');
      assert.equal(hit.score, undefined);
      assert.equal(hit.provenance, undefined);
      assert.equal(hit.normativeStatus, null);
    }
  });

  it('preserves a non-null normative_status', () => {
    const payload = {
      query: 'q',
      hits: [{ register: 'r', uuid: 'u', lang: 'eng', designation: 'd', normative_status: 'accepted' }],
    };
    const parsed = parseSearchResponse(payload) as KeywordSearchResult;
    assert.equal(parsed.hits[0].normativeStatus, 'accepted');
  });
});

describe('parseSearchResponse — validation', () => {
  it('rejects non-object payloads', () => {
    assert.throws(() => parseSearchResponse(null), InvalidInputError);
    assert.throws(() => parseSearchResponse([1, 2]), InvalidInputError);
    assert.throws(() => parseSearchResponse('nope'), InvalidInputError);
  });

  it('rejects bodies without query or hits', () => {
    assert.throws(() => parseSearchResponse({}), InvalidInputError);
    assert.throws(() => parseSearchResponse({ query: 'q' }), InvalidInputError);
    assert.throws(() => parseSearchResponse({ query: 'q', hits: 'nope' }), InvalidInputError);
  });

  it('rejects malformed hits', () => {
    const base = { register: 'r', uuid: 'u', lang: 'eng', designation: 'd' };
    assert.throws(
      () => parseSearchResponse({ query: 'q', hits: ['not-an-object'] }),
      InvalidInputError,
    );
    for (const key of ['register', 'uuid', 'lang', 'designation'] as const) {
      const broken = { ...base, [key]: undefined };
      assert.throws(
        () => parseSearchResponse({ query: 'q', hits: [broken] }),
        InvalidInputError,
        `expected rejection for missing ${key}`,
      );
    }
    assert.throws(
      () => parseSearchResponse({ query: 'q', hits: [{ ...base, score: 'high' }] }),
      InvalidInputError,
    );
    assert.throws(
      () => parseSearchResponse({ query: 'q', hits: [{ ...base, normative_status: 5 }] }),
      InvalidInputError,
    );
  });

  it('tolerates an empty hits array and a missing lang on a semantic body', () => {
    const parsed = parseSearchResponse({ query: 'q', semantic: true, hits: [] });
    const semantic = parsed as SemanticSearchResult;
    assert.equal(semantic.semantic, true);
    assert.equal(semantic.lang, 'all');
    assert.deepEqual(semantic.hits, []);
  });
});

describe('requestSearch', () => {
  it('requests the semantic endpoint and parses the real fixture', async () => {
    const payload = fixture('semantic-instrument-for-measuring.json');
    const { fetch: stub, calls } = stubFetch(payload);
    const result = await requestSearch('https://vocab.example.org', 'instrument for measuring', {
      semantic: true,
      fetch: stub,
    });
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      'https://vocab.example.org/v1/search?q=instrument%20for%20measuring&semantic=true',
    );
    assert.equal(calls[0].init?.method, 'GET');
    assert.deepEqual(calls[0].init?.headers, { accept: 'application/json' });
    assert.equal((result as SemanticSearchResult).semantic, true);
    assert.equal(result.hits.length, 10);
  });

  it('does a keyword passthrough when semantic is omitted', async () => {
    const payload = fixture('keyword-measuring-instrument.json');
    const { fetch: stub, calls } = stubFetch(payload);
    const result = await requestSearch('https://vocab.example.org', 'measuring instrument', {
      limit: 5,
      fetch: stub,
    });
    assert.equal(calls[0].url, 'https://vocab.example.org/v1/search?q=measuring%20instrument&limit=5');
    assert.ok(!calls[0].url.includes('semantic=true'));
    assert.ok(!('semantic' in result));
    assert.equal(result.hits.length, 5);
  });

  it('defaults to the global fetch when no transport is injected', async () => {
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response(JSON.stringify(fixture('semantic-cross-lingual-fra.json')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    try {
      const result = await requestSearch('https://vocab.example.org', 'quantity intended to be measured', {
        semantic: true,
        lang: 'fra',
      });
      assert.ok(called, 'global fetch must be used when opts.fetch is absent');
      assert.equal((result as SemanticSearchResult).lang, 'fra');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('surfaces HTTP problem payloads as GlossaristError', async () => {
    const problem = {
      type: 'https://glossarist.org/problems/query_required',
      title: 'query_required',
      detail: 'The q query parameter is required',
      status: 400,
    };
    const { fetch: stub } = stubFetch(problem, 400, 'application/problem+json');
    await assert.rejects(
      requestSearch('https://vocab.example.org', 'x', { fetch: stub }),
      (err: unknown) => {
        assert.ok(err instanceof GlossaristError);
        assert.ok(err instanceof InvalidInputError === false);
        assert.match(err.message, /HTTP 400/);
        assert.match(err.message, /query_required/);
        return true;
      },
    );
  });

  it('reports non-JSON HTTP failures without a body detail', async () => {
    const { fetch: stub } = stubFetch('gateway timeout text', 504, 'text/plain');
    await assert.rejects(
      requestSearch('https://vocab.example.org', 'x', { fetch: stub }),
      (err: unknown) => {
        assert.ok(err instanceof GlossaristError);
        assert.match(err.message, /HTTP 504/);
        return true;
      },
    );
  });

  it('wraps transport failures with the cause', async () => {
    const stub = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await assert.rejects(
      requestSearch('https://vocab.example.org', 'x', { fetch: stub }),
      (err: unknown) => {
        assert.ok(err instanceof GlossaristError);
        assert.match(err.message, /search request failed/);
        assert.equal((err.cause as Error).message, 'fetch failed');
        return true;
      },
    );
  });

  it('rejects non-JSON success bodies', async () => {
    const broken = (async () =>
      new Response('<html>not json</html>', { status: 200 })) as typeof fetch;
    await assert.rejects(
      requestSearch('https://vocab.example.org', 'x', { fetch: broken }),
      (err: unknown) => {
        assert.ok(err instanceof GlossaristError);
        assert.match(err.message, /not valid JSON/);
        return true;
      },
    );
  });

  it('propagates InvalidInputError for shape-violating success bodies', async () => {
    const { fetch: stub } = stubFetch({ query: 'q' });
    await assert.rejects(
      requestSearch('https://vocab.example.org', 'x', { fetch: stub }),
      InvalidInputError,
    );
  });
});

describe('index facade search() (lazy dynamic import)', () => {
  it('resolves the client lazily and honors injected options', async () => {
    const payload = fixture('semantic-instrument-for-measuring.json');
    const { fetch: stub, calls } = stubFetch(payload);
    const result = await searchFacade('https://vocab.example.org', 'instrument for measuring', {
      semantic: true,
      fetch: stub,
    });
    assert.equal(calls.length, 1);
    assert.equal((result as SemanticSearchResult).semantic, true);
    assert.equal(result.hits[0].register, 'viml-2013');
  });
});
