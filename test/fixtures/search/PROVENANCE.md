# Fixture provenance — /v1/search live captures

All three payloads are verbatim response bodies captured from the
production glossarist-server deployment (no editing, no re-serialization;
`curl -sS -H "Accept: application/json"`) on **2026-11-30**, and pinned to
the server contract in `glossarist-server/src/semantic.ts`
(`semanticSearch`) and `src/routes.ts` (`search`) as of that date. Master
tracker: glossarist/glossarist-server#32.

| File | Request | Shape exercised |
|---|---|---|
| `semantic-instrument-for-measuring.json` | `GET /v1/search?semantic=true&q=instrument%20for%20measuring` | default limit (10), `lang: "all"` namespace sweep, English hits with `identifier` + `score` |
| `semantic-cross-lingual-fra.json` | `GET /v1/search?semantic=true&q=quantity%20intended%20to%20be%20measured&lang=fra&limit=3` | `lang=fra` namespace filter, cross-lingual English→French hits, `limit` passthrough |
| `keyword-measuring-instrument.json` | `GET /v1/search?q=measuring%20instrument&limit=5` | keyword (LIKE) mode — no `semantic` key, `normative_status` instead of `score`/`identifier` |

These are snapshots: scores and hit lists will drift as the server
re-embeds or the datasets change. The tests assert on shape and
invariants (field presence, types, provenance derivation), and on exact
values only where the fixture is the input, so a re-capture only requires
replacing the JSON files, not the assertions.
