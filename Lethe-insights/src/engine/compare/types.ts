// Compare Engine v1 — Foundational Types
// ========================================
// Product-agnostic comparison model. Captures the A/B pattern
// currently duplicated across Trends hooks so it can be reused
// in any analytics product (Lethe Trends, aquaculture, etc.).
//
// No React or runtime dependencies. Pure type definitions.

// ---------------------------------------------------------------------------
// SCOPE — a labelled, keyed wrapper around any domain-specific scope
// ---------------------------------------------------------------------------

/**
 * Generic comparison scope. Wraps a domain-specific payload (TrendScope,
 * FarmScope, CageScope, …) with the fields the compare engine needs.
 *
 * @template S  Domain scope type (e.g. TrendScope, FarmScope)
 */
export interface CompareScope<S = unknown> {
  /** Stable string for memoization, caching, and React keys. */
  key: string;
  /** Human-readable label for the UI (e.g. "Global", "Europe", "Farm 12"). */
  label: string;
  /** The domain-specific scope data passed to fetchers/RPCs. */
  payload: S;
}

// ---------------------------------------------------------------------------
// STATE — the comparison toggle + selected scopes
// ---------------------------------------------------------------------------

/**
 * Full comparison state owned by a page or context provider.
 *
 * @template S  Domain scope type
 */
export interface CompareState<S = unknown> {
  /** Whether A/B comparison is active. When false only `a` is used. */
  enabled: boolean;
  /** Primary scope (always present). */
  a: CompareScope<S>;
  /** Secondary scope (only meaningful when `enabled` is true). */
  b: CompareScope<S>;
}

// ---------------------------------------------------------------------------
// PAIR — the universal A/B result shape returned by every data hook
// ---------------------------------------------------------------------------

/**
 * A loaded A/B data pair. This is the shape every comparison-aware hook
 * should return, regardless of the underlying data type.
 *
 * @template D  The data type for a single scope (e.g. TrendScopeData,
 *              MoverRow[], ScopeSummary, FeedingMetrics)
 */
export interface ComparePair<D> {
  /** Data for scope A (always present, may be an empty/default value). */
  a: D;
  /** Data for scope B (null when comparison is off or not yet loaded). */
  b: D | null;
  /** True while either scope is being fetched. */
  loading: boolean;
  /** Error message if either fetch failed, null otherwise. */
  error: string | null;
}

// ---------------------------------------------------------------------------
// FETCHER — generic async scope→data function
// ---------------------------------------------------------------------------

/**
 * A pure async function that fetches data for a single scope.
 * Compare hooks will call this twice (once per scope) in parallel.
 *
 * @template S  Domain scope type
 * @template D  Returned data type
 */
export type ScopeFetcher<S, D> = (scope: S) => Promise<D>;
