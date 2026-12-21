import type { FernArtifactFetcher } from 'astro-fern/live';

/** Requires the static-asset binding used by this aether-identity deployment. */
export function requireAssetFetcher(value: FernArtifactFetcher | undefined): FernArtifactFetcher {
  if (!value || typeof value.fetch !== 'function') {
    throw new Error('aether-identity-api-site: the aether-identity ASSETS binding is required to load API operation artifacts');
  }
  return value;
}
