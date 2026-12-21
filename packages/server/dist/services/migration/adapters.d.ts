import type { CapabilityMatrix, CompatibilityReport, DetectedInstallation, MigrationDestinationAdapter, MigrationInventory, MigrationPlan, MigrationSourceAdapter } from "./types.js";
export interface DockerMetadataInput {
    name: string;
    networks: string;
    labels: string;
    image?: string;
    running?: boolean;
}
export declare function buildInventoryFromDockerMetadata(args: {
    direction: MigrationInventory["direction"];
    source: DetectedInstallation;
    containers: DockerMetadataInput[];
    networks: string[];
    volumes: string[];
    stoppedNames?: string[];
}): MigrationInventory;
export declare class DokploySourceAdapter implements MigrationSourceAdapter {
    private input?;
    readonly product: "dokploy";
    readonly direction: "dokploy-to-aether-identity";
    constructor(input?: {
        containers?: DockerMetadataInput[];
        networks?: string[];
        volumes?: string[];
    } | undefined);
    capabilities(): CapabilityMatrix;
    detect(): Promise<DetectedInstallation>;
    inventory(detected: DetectedInstallation): Promise<MigrationInventory>;
}
export declare class AetherIdentityDestinationAdapter implements MigrationDestinationAdapter {
    readonly product: "aether-identity";
    readonly direction: "dokploy-to-aether-identity";
    capabilities(): CapabilityMatrix;
    verifyDestination(): Promise<{
        ok: boolean;
        errors: string[];
    }>;
    preview(inventory: MigrationInventory, compatibility: CompatibilityReport): Promise<MigrationPlan>;
    compatibility(inventory: MigrationInventory): CompatibilityReport;
}
export declare class AetherIdentitySourceAdapter implements MigrationSourceAdapter {
    readonly product: "aether-identity";
    readonly direction: "aether-identity-to-dokploy";
    capabilities(): CapabilityMatrix;
    detect(): Promise<DetectedInstallation>;
    inventory(detected: DetectedInstallation): Promise<MigrationInventory>;
}
export declare class DokployDestinationAdapter implements MigrationDestinationAdapter {
    private targetVersion?;
    readonly product: "dokploy";
    readonly direction: "aether-identity-to-dokploy";
    constructor(targetVersion?: string | undefined);
    capabilities(): CapabilityMatrix;
    verifyDestination(): Promise<{
        ok: boolean;
        errors: string[];
    }>;
    preview(inventory: MigrationInventory, compatibility: CompatibilityReport): Promise<MigrationPlan>;
    compatibility(inventory: MigrationInventory): CompatibilityReport;
}
