// Semantic search client subpath (`glossarist/search`). Browser bundles
// can import this statically; the main entry exposes the same client
// behind a lazy dynamic import (see src/index.ts).
export { buildSearchUrl, parseSearchResponse, requestSearch } from './client.js';
export type {
  SearchHit,
  SearchHitProvenance,
  SearchOptions,
  SearchResult,
  SemanticSearchResult,
  KeywordSearchResult,
} from './client.js';
