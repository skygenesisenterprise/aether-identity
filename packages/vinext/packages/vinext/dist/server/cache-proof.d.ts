import { ArtifactCompatibilityEnvelope } from "./artifact-compatibility.js";
//#region src/server/cache-proof.d.ts
export declare const CACHE_PROOF_MODEL_SCHEMA_VERSION = 1;
export type CacheProofModelSchemaVersion = 1;
export type CacheProofRejectionCode = "CP_CACHE_ENTRY_PROOF_MISSING" | "CP_MODEL_DISABLED" | "CP_ARTIFACT_COMPATIBILITY_INCOMPATIBLE" | "CP_ARTIFACT_COMPATIBILITY_UNKNOWN" | "CP_DIMENSION_COUNT_EXCEEDED" | "CP_DIMENSION_NAME_MISSING" | "CP_DIMENSION_NAME_TOO_LONG" | "CP_DIMENSION_VALUE_COUNT_EXCEEDED" | "CP_DIMENSION_VALUE_TOO_LONG" | "CP_DIMENSION_VALUES_MISSING" | "CP_ENCODED_VARIANT_TOO_LONG" | "CP_INVALID_VARIANT_BUDGET" | "CP_ROUTE_VARIANT_BUDGET_ROUTE_MISMATCH" | "CP_ROUTE_VARIANT_CEILING_EXCEEDED" | "CP_UNSAFE_PUBLIC_DIMENSION" | "CP_BOUNDARY_OUTCOME_MISMATCH" | "CP_BOUNDARY_OUTCOME_UNKNOWN" | "CP_PRIVATE_DYNAMIC_DOWNGRADE" | "CP_STATIC_LAYOUT_CANDIDATE_OUTPUT_KIND" | "CP_STATIC_LAYOUT_CURRENT_OUTPUT_KIND" | "CP_STATIC_LAYOUT_ID_MISMATCH" | "CP_STATIC_LAYOUT_OBSERVATION_OUTPUT_KIND" | "CP_STATIC_LAYOUT_OBSERVATION_OUTPUT_MISMATCH" | "CP_STATIC_LAYOUT_PRIVATE_DYNAMIC_DOWNGRADE" | "CP_STATIC_LAYOUT_REQUEST_API_OBSERVED" | "CP_STATIC_LAYOUT_REQUEST_API_UNKNOWN" | "CP_STATIC_LAYOUT_ROOT_BOUNDARY_MISMATCH" | "CP_STATIC_LAYOUT_ROOT_BOUNDARY_UNKNOWN" | "CP_STATIC_LAYOUT_VARIANT_DIMENSION_UNPROVEN";
export type CacheProofAcceptanceCode = "CP_STATIC_LAYOUT_REUSE_PROVEN";
export type CacheProofTraceCode = CacheProofAcceptanceCode | CacheProofRejectionCode;
export type CacheProofTraceFieldValue = string | number | boolean | null | readonly string[];
export type CacheProofTraceFields = Readonly<Record<string, CacheProofTraceFieldValue>>;
export type CacheProofBreakerFallbackMode = "renderFresh" | "privateUncacheable";
export type CacheProofFallbackScope = "affectedOutput" | "route";
export type CacheProofBreakerFallback = Readonly<{
  kind: "breakerFallback";
  code: CacheProofRejectionCode;
  mode: CacheProofBreakerFallbackMode;
  scope: CacheProofFallbackScope;
  fields: CacheProofTraceFields;
}>;
export type CacheVariantBudget = Readonly<{
  maxDimensionCount: number;
  maxDimensionNameLength: number;
  maxDimensionValueLength: number;
  maxEncodedLength: number;
  maxValuesPerDimension: number;
  maxVariantsPerRoute: number;
}>;
export type CacheVariantDimensionSource = "auth" | "cookie" | "custom" | "draft-mode" | "header" | "interception" | "mounted-slots" | "params" | "route" | "search" | "session";
export type CacheVariantDimensionPrivacy = "internal" | "private" | "public";
export type CacheVariantDimension = Readonly<{
  encoded: string;
  name: string;
  privacy: CacheVariantDimensionPrivacy;
  source: CacheVariantDimensionSource;
  valueCount: number;
  valueHashes: readonly string[];
}>;
export type CacheProofOutputScope = Readonly<{
  kind: "app-html";
  renderEpoch: string | null;
  rootBoundaryId: string | null;
  routeId: string;
}> | Readonly<{
  kind: "app-rsc";
  mountedSlotsFingerprint: string | null;
  renderEpoch: string | null;
  rootBoundaryId: string | null;
  routeId: string;
}> | Readonly<{
  kind: "layout";
  layoutId: string;
  rootBoundaryId: string | null;
  routeId: string;
}> | Readonly<{
  kind: "page";
  pageId: string;
  rootBoundaryId: string | null;
  routeId: string;
}> | Readonly<{
  kind: "route-handler";
  routeHandlerId: string;
  routeId: string;
}> | Readonly<{
  kind: "slot";
  rootBoundaryId: string | null;
  routeId: string;
  slotId: string;
}> | Readonly<{
  kind: "template";
  rootBoundaryId: string | null;
  routeId: string;
  templateId: string;
}>;
export type StaticLayoutCacheProofOutputScope = Extract<CacheProofOutputScope, {
  kind: "layout";
}>;
export type CacheVariant = Readonly<{
  budget: CacheVariantBudget;
  cacheKey: string;
  dimensions: readonly CacheVariantDimension[];
  encodedLength: number;
  output: CacheProofOutputScope;
  schemaVersion: CacheProofModelSchemaVersion;
}>;
export type BoundaryOutcome = Readonly<{
  kind: "error";
  digest?: string;
}> | Readonly<{
  kind: "forbidden";
}> | Readonly<{
  kind: "globalError";
  digest?: string;
}> | Readonly<{
  kind: "notFound";
}> | Readonly<{
  kind: "redirect";
  location: string;
  status: number;
}> | Readonly<{
  kind: "success";
}> | Readonly<{
  kind: "unauthorized";
}> | Readonly<{
  kind: "unknown";
}>;
export type RenderObservationCompleteness = "complete" | "partial" | "unknown";
export type RenderCacheability = "private" | "public" | "uncacheable" | "unknown";
export type RenderRequestApiKind = "connection" | "cookies" | "draftMode" | "headers" | "params" | "searchParams";
export type RenderRequestApiStatus = "notObserved" | "observed" | "unknown";
export declare const ALL_RENDER_REQUEST_API_KINDS: readonly RenderRequestApiKind[];
export type RenderRequestApiObservation = Readonly<{
  kind: RenderRequestApiKind;
  status: RenderRequestApiStatus;
}>;
export type CacheProofDowngradeTarget = "freshRender" | "private" | "privateUncacheable" | "public" | "publicVariant";
export type CacheProofDowngradeReason = Readonly<{
  code: "CP_DOWNGRADE_CACHEABILITY_PRIVATE";
  target: "private";
}> | Readonly<{
  code: "CP_DOWNGRADE_CACHEABILITY_UNCACHEABLE";
  target: "privateUncacheable";
}> | Readonly<{
  code: "CP_DOWNGRADE_CACHEABILITY_UNKNOWN";
  target: "freshRender";
}> | Readonly<{
  code: "CP_DOWNGRADE_DYNAMIC_FETCH";
  dynamicFetchCount: number;
  target: "freshRender";
}> | Readonly<{
  code: "CP_DOWNGRADE_DYNAMIC_REQUEST_API";
  requestApi: "connection";
  target: "freshRender";
}> | Readonly<{
  code: "CP_DOWNGRADE_DRAFT_MODE";
  requestApi: "draftMode";
  target: "privateUncacheable";
}> | Readonly<{
  code: "CP_DOWNGRADE_INCOMPLETE_OBSERVATION";
  completeness: Exclude<RenderObservationCompleteness, "complete">;
  target: "freshRender";
}> | Readonly<{
  code: "CP_DOWNGRADE_PRIVATE_DIMENSION";
  inputClass: "auth" | "draft" | "private" | "session";
  source: "auth" | "cookie" | "draft-mode" | "header" | "session";
  target: "private" | "privateUncacheable";
}> | Readonly<{
  code: "CP_DOWNGRADE_PRIVATE_REQUEST_API";
  requestApi: "cookies" | "headers";
  target: "private";
}> | Readonly<{
  code: "CP_DOWNGRADE_PUBLIC_REQUEST_API";
  requestApi: "params" | "searchParams";
  target: "publicVariant";
}> | Readonly<{
  code: "CP_DOWNGRADE_UNKNOWN_REQUEST_API";
  requestApi: RenderRequestApiKind;
  target: "freshRender";
}>;
export type CacheProofDowngradeClassification = Readonly<{
  fallback: CacheProofBreakerFallback | null;
  isPublicCacheCandidate: boolean;
  reasons: readonly CacheProofDowngradeReason[];
  target: CacheProofDowngradeTarget;
}>;
export type ClassifyRenderObservationDowngradeInput = Readonly<{
  cacheability: RenderCacheability;
  completeness: RenderObservationCompleteness;
  dynamicFetches: readonly string[];
  requestApis: readonly RenderRequestApiObservation[];
}>;
export type RenderObservation = Readonly<{
  boundaryOutcome: BoundaryOutcome;
  cacheTags: readonly string[];
  cacheability: RenderCacheability;
  completeness: RenderObservationCompleteness;
  downgrade: CacheProofDowngradeClassification;
  dynamicFetches: readonly string[];
  output: CacheProofOutputScope;
  pathTags: readonly string[];
  requestApis: readonly RenderRequestApiObservation[];
  schemaVersion: CacheProofModelSchemaVersion;
}>;
export type StaticLayoutReuseProof = Readonly<{
  authorizesRuntimeReuse: true;
  candidateOutput: StaticLayoutCacheProofOutputScope;
  code: "CP_STATIC_LAYOUT_REUSE_PROVEN";
  currentOutput: StaticLayoutCacheProofOutputScope;
  fields: CacheProofTraceFields;
  observation: RenderObservation;
  requiredNegativeRequestApis: readonly RenderRequestApiKind[];
  reuseClass: "static-layout";
  variant: CacheVariant;
}>;
export type StaticLayoutArtifactReuseProof = StaticLayoutReuseProof & Readonly<{
  candidateArtifactCompatibility: ArtifactCompatibilityEnvelope;
}>;
export type CacheProofHotPathMetric = Readonly<{
  code: CacheProofTraceCode;
  fields: CacheProofTraceFields;
  name: "vinext.cache.static_layout_artifact_reuse";
  outcome: "fallback" | "reuse";
}>;
export type StaticLayoutArtifactReuseDecision = Readonly<{
  canReuse: true;
  kind: "reuse";
  metric: CacheProofHotPathMetric;
  proof: StaticLayoutArtifactReuseProof;
}> | Readonly<{
  canReuse: false;
  fallback: CacheProofBreakerFallback;
  kind: "fallback";
  metric: CacheProofHotPathMetric;
}>;
export type CacheEntryReuseDecision = Readonly<{
  canReuse: true;
  code: CacheProofAcceptanceCode;
  kind: "reuse";
  reuseClass: StaticLayoutReuseProof["reuseClass"];
}> | Readonly<{
  canReuse: false;
  code: CacheProofRejectionCode;
  kind: "reject";
  mode: CacheProofBreakerFallbackMode;
  scope: CacheProofFallbackScope;
}>;
export type CacheEntryReuseProof = Readonly<{
  decision: CacheEntryReuseDecision | null;
  kind: "runtime-cache-entry";
}>;
export type BuildRenderObservationInput = Readonly<{
  boundaryOutcome: BoundaryOutcome;
  cacheTags: readonly string[];
  cacheability: RenderCacheability;
  completeness: RenderObservationCompleteness;
  dynamicFetches: readonly string[];
  output: CacheProofOutputScope;
  pathTags: readonly string[];
  requestApis: readonly RenderRequestApiObservation[];
}>;
export type BuildRenderRequestApiObservationsInput = Readonly<{
  completeness: RenderObservationCompleteness;
  observed: readonly RenderRequestApiKind[];
}>;
export declare function classifyRenderObservationDowngrade(input: ClassifyRenderObservationDowngradeInput): CacheProofDowngradeClassification;
export declare function buildRenderRequestApiObservations(input: BuildRenderRequestApiObservationsInput): RenderRequestApiObservation[];
export declare function buildRenderObservation(input: BuildRenderObservationInput): RenderObservation;
export declare function hasCompleteNegativeRequestApiProof(observation: RenderObservation, requiredApis: readonly RenderRequestApiKind[]): boolean;
/**
 * Whether a stored App page's render is proven not to have read the request's
 * query, so one entry may serve every query. Core only writes and reads
 * entries with this proof.
 */
export declare function hasQueryInvariantRenderProof(observation: RenderObservation | undefined): boolean;
export declare function createCacheEntryReuseProof(decision: StaticLayoutArtifactReuseDecision | null): CacheEntryReuseProof;
//#endregion