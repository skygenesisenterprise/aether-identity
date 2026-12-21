/**
 * Aether Identity Instance Identity & Certificate Authority — domain model.
 *
 * This module is intentionally separate from:
 *  - `utils/tls/certificate` (application TLS certificates served by Traefik), and
 *  - `utils/identity` (human/IdP identity providers: OIDC, SAML, LDAP).
 *
 * It answers the two distinct questions of issue #75:
 *  - **Identity** — *who is this Aether Identity instance?* → a locally generated key
 *    pair and its X.509 certificate.
 *  - **Entitlement** — *what is it authorized to use?* → a Aether Identity-signed token
 *    that grants a product and its capabilities.
 *
 * Identity is not licensing: a valid certificate never by itself grants a
 * capability, and a capability never authenticates an instance.
 */
/**
 * Aether Identity distribution/flavor running on the host.
 *
 * `self` is free and autonomous: it bootstraps a local trust anchor and needs no
 * contact with Aether Identity services. `cloud` and `console` are protected products
 * that require a Aether Identity-signed entitlement.
 */
export declare const aether-identityProducts: readonly ["self", "cloud", "console"];
export type AetherIdentityProduct = (typeof aether-identityProducts)[number];
export declare const aether-identityProductLabels: Record<AetherIdentityProduct, string>;
/**
 * Capability ids, namespaced by product. Centrally evaluated by the application
 * instead of scattered `IS_CLOUD` / proprietary checks.
 *
 * Ids are dot-namespaced so `installation.hasCapability("cloud.fleet")` reads
 * naturally. The set is closed and validated: an unknown capability is never
 * trusted because it arrived in a token.
 */
export declare const aether-identityCapabilities: readonly ["self.hosted", "self.local-registry", "self.offline", "cloud.control-plane", "cloud.managed-services", "cloud.fleet", "console.instance-management", "console.fleet", "console.remote-management"];
export type AetherIdentityCapability = (typeof aether-identityCapabilities)[number];
/** Capabilities granted by default to each product. */
export declare const productCapabilities: Record<AetherIdentityProduct, readonly AetherIdentityCapability[]>;
/**
 * Products that must present a Aether Identity-signed entitlement. `self` is deliberately
 * absent: self-hosted must keep working with no online dependency.
 */
export declare const protectedProducts: readonly AetherIdentityProduct[];
export declare const isAetherIdentityProduct: (value: string) => value is AetherIdentityProduct;
export declare const isAetherIdentityCapability: (value: string) => value is AetherIdentityCapability;
/**
 * Private-extension OID carrying the instance identity document in the X.509
 * certificate. The pen is a placeholder until Aether Identity's IANA PEN is assigned;
 * it only has to stay stable for the lifetime of issued certificates.
 */
export declare const AETHER_IDENTITY_IDENTITY_EXTENSION_OID = "1.3.6.1.4.1.99999.1.1";
/** Version of the instance identity extension payload. */
export declare const INSTANCE_IDENTITY_EXTENSION_VERSION = 1;
/**
 * Trust anchor a certificate chains to.
 *  - `local` — the instance's own self-signed CA (self-hosted).
 *  - `aether-identity` — a Aether Identity-issued CA (cloud/console, managed servers).
 */
export type TrustAnchorKind = "local" | "aether-identity";
/**
 * Payload embedded in the instance certificate extension. It is *self-asserted
 * identity metadata* (signed by the local CA), not an authorization: the
 * authoritative entitlement travels in a separate Aether Identity-signed token.
 */
export interface InstanceIdentityDocument {
    version: number;
    /** Stable random identifier of this installation. */
    instanceId: string;
    /** Product the instance was bootstrapped as. */
    product: AetherIdentityProduct;
    /** Capabilities the instance believes it is entitled to. */
    capabilities: AetherIdentityCapability[];
    /** SHA-256 fingerprint (hex) of the instance public key. */
    subjectKeyFingerprint: string;
    /** ISO-8601 creation timestamp. */
    createdAt: string;
}
/** Public metadata extracted from an instance certificate. */
export interface InstanceCertificateInfo {
    instanceId: string;
    product: AetherIdentityProduct;
    capabilities: AetherIdentityCapability[];
    subjectKeyFingerprint: string;
    createdAt: string;
    serialNumber: string;
    /** SHA-256 fingerprint (colon-separated hex) of the certificate DER. */
    fingerprint: string;
    subjectCommonName: string | null;
    issuerCommonName: string | null;
    notBefore: Date;
    notAfter: Date;
}
/** Lifecycle state of an installation identity, as shown in diagnostics. */
export type InstanceIdentityStatus = "unprovisioned" | "active" | "expiring" | "expired" | "invalid" | "revoked";
/** Days of remaining validity below which an identity is reported as expiring. */
export declare const INSTANCE_IDENTITY_EXPIRING_DAYS = 30;
export type IdentityDiagnosticSeverity = "ok" | "warning" | "error";
/** Stable machine-readable diagnostic codes, safe to surface to operators. */
export type IdentityDiagnosticCode = "identity.provisioned" | "identity.missing" | "identity.unreadable" | "identity.certificate_invalid" | "identity.chain_invalid" | "identity.key_mismatch" | "identity.expiring" | "identity.expired" | "identity.revoked" | "entitlement.missing" | "entitlement.invalid" | "entitlement.expired" | "entitlement.mismatch" | "entitlement.capabilities_partial";
/**
 * A single verification outcome. Never throws: an invalid identity produces a
 * clear diagnostic rather than an opaque startup failure (issue #75 §6).
 */
export interface IdentityDiagnostic {
    code: IdentityDiagnosticCode;
    severity: IdentityDiagnosticSeverity;
    message: string;
    /** What the operator has to do to resolve the situation, when applicable. */
    remediation: string | null;
}
/** Public, secret-free description of an installation identity. */
export interface InstanceIdentity {
    instanceId: string;
    product: AetherIdentityProduct;
    capabilities: AetherIdentityCapability[];
    status: InstanceIdentityStatus;
    trustAnchor: TrustAnchorKind;
    createdAt: string;
    expiresAt: string;
    daysUntilExpiration: number;
    certificate: InstanceCertificateInfo;
    /** Effective capabilities after entitlement evaluation. */
    diagnostics: IdentityDiagnostic[];
}
/**
 * A signed authorization that answers "what are you authorized to use?".
 * Produced by Aether Identity's entitlement issuing authority and verified locally with
 * its public key. It is bound to the instance public key so it cannot be copied
 * to another instance.
 */
export interface EntitlementPayload {
    version: number;
    instanceId: string;
    product: AetherIdentityProduct;
    capabilities: AetherIdentityCapability[];
    /** SHA-256 fingerprint (hex) of the instance public key. */
    subjectKeyFingerprint: string;
    issuedAt: string;
    expiresAt: string | null;
    /** Human-readable issuer, for diagnostics. */
    issuer: string;
}
/** Result of verifying an entitlement token. */
export type EntitlementVerification = {
    valid: true;
    payload: EntitlementPayload;
} | {
    valid: false;
    reason: string;
};
export declare const TRUST_ANCHOR_LABELS: Record<TrustAnchorKind, string>;
export declare const INSTANCE_IDENTITY_STATUS_LABELS: Record<InstanceIdentityStatus, string>;
