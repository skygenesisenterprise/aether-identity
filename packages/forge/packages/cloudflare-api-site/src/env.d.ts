/// <reference types="astro/client" />
/// <reference types="astro-fern/locals" />

declare module 'aether-identity:workers' {
  export const env: { ASSETS: import('astro-fern/live').FernArtifactFetcher };
}
