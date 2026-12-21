//#region src/server/artifact-compatibility.d.ts
export declare const ARTIFACT_COMPATIBILITY_SCHEMA_VERSION = 1;
export declare const APP_ELEMENTS_SCHEMA_VERSION = 1;
export declare const RSC_PAYLOAD_SCHEMA_VERSION = 1;
export type ArtifactCompatibilityEnvelope = Readonly<{
  schemaVersion: typeof ARTIFACT_COMPATIBILITY_SCHEMA_VERSION;
  graphVersion: string | null;
  deploymentVersion: string | null;
  appElementsSchemaVersion: typeof APP_ELEMENTS_SCHEMA_VERSION;
  rscPayloadSchemaVersion: typeof RSC_PAYLOAD_SCHEMA_VERSION;
  rootBoundaryId: string | null;
  renderEpoch: string | null;
}>;
type ArtifactCompatibilityEnvelopeInput = Readonly<{
  graphVersion?: string | null;
  deploymentVersion?: string | null;
  rootBoundaryId?: string | null;
  renderEpoch?: string | null;
}>;
type ArtifactCompatibilitySet = readonly [string, string, ...string[]];
type ArtifactCompatibilityMap = Readonly<{
  graphVersions?: readonly ArtifactCompatibilitySet[];
  deploymentVersions?: readonly ArtifactCompatibilitySet[];
  rootBoundaryIds?: readonly ArtifactCompatibilitySet[];
  renderEpochs?: readonly ArtifactCompatibilitySet[];
}>;
export type ArtifactCompatibilityEvaluationOptions = Readonly<{
  compatibilityMap?: ArtifactCompatibilityMap;
}>;
type ArtifactCompatibilityFallback = "renderFresh";
type ArtifactCompatibilityUnknownReason = "graphVersionUnknown" | "deploymentVersionUnknown" | "rootBoundaryIdUnknown" | "renderEpochUnknown";
type ArtifactCompatibilityIncompatibleReason = "appElementsSchemaVersionMismatch" | "deploymentVersionNotDeclaredCompatible" | "deploymentVersionMismatch" | "graphVersionNotDeclaredCompatible" | "graphVersionMismatch" | "renderEpochNotDeclaredCompatible" | "renderEpochMismatch" | "rootBoundaryIdNotDeclaredCompatible" | "rootBoundaryIdMismatch" | "rscPayloadSchemaVersionMismatch" | "schemaVersionMismatch";
type ArtifactCompatibilityDecision = Readonly<{
  kind: "compatible";
} | {
  kind: "unknown";
  fallback: ArtifactCompatibilityFallback;
  reason: ArtifactCompatibilityUnknownReason;
} | {
  kind: "incompatible";
  fallback: ArtifactCompatibilityFallback;
  reason: ArtifactCompatibilityIncompatibleReason;
}>;
type ArtifactCompatibilityGraphVersionInput = Readonly<{
  routePattern: string;
  rootBoundaryId: string | null;
}>;
export declare function createArtifactCompatibilityEnvelope(input?: ArtifactCompatibilityEnvelopeInput): ArtifactCompatibilityEnvelope;
export declare function createArtifactCompatibilityGraphVersion(input: ArtifactCompatibilityGraphVersionInput): string;
export declare function parseArtifactCompatibilityEnvelope(value: unknown): ArtifactCompatibilityEnvelope | null;
export declare function evaluateArtifactCompatibility(current: ArtifactCompatibilityEnvelope, candidate: ArtifactCompatibilityEnvelope, options?: ArtifactCompatibilityEvaluationOptions): ArtifactCompatibilityDecision;
//#endregion