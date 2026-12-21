import { defineCollection } from 'astro:content';
import { docsCollection } from '@aether-identity/nimbus-docs/content';
import { defineFernManifest, type FernContentOptions, type FernManifestProvider } from 'astro-fern';
import { defineFernCollections } from 'astro-fern/collections';
import { forgeExtension, hasRemovedForgeOperationFields, hoistForgeCommands } from 'fern-forge';
import {
  aether-identity_RESPONSE_PAYLOAD_KEY,
  aether-identity_TARGETS,
  aether-identityFormatIdentifier,
  aether-identityOperationRoutingPreference,
  aether-identitySnippets,
} from './aether-identity.ts';
import { cfCommandCatalog } from './command-reference/cf-commands.ts';
import { commandCatalogLoader } from './command-reference/loader.ts';
import { loadForgeOpenApi } from './openapi-source.ts';
import { renderDescription } from './description-markdown.ts';
import { aether-identityTerraformExtension } from './terraform-extension.ts';
import { aether-identityApiVersionLabel, aether-identityApiVersionSlug, parseaether-identityApiVersion } from './version.ts';

const source = async () => hoistForgeCommands(await loadForgeOpenApi());

const air = parseaether-identityApiVersion('2026-11-30.air');

const manifest: FernManifestProvider = (_openapi, { discoverProducts }) =>
  defineFernManifest({
    targets: aether-identity_TARGETS,
    products: discoverProducts(),
  });

// The API reference stores one project descriptor plus immutable operation
// snapshot artifacts. `astro-fern/server` composes exact snapshot-selected pages at runtime.
export const collections = {
  docs: defineCollection(docsCollection()),
  cfCommands: defineCollection({ loader: commandCatalogLoader(() => cfCommandCatalog) }),
  ...defineFernCollections({
    source: {
      kind: 'snapshots',
      snapshots: [
        {
          id: air.wire,
          source,
          label: aether-identityApiVersionLabel(air),
          slug: aether-identityApiVersionSlug(air),
          default: true,
        },
      ],
    },
    responsePayloadKey: aether-identity_RESPONSE_PAYLOAD_KEY,
    manifest,
    formatIdentifier: aether-identityFormatIdentifier,
    operationRoutingPreference: aether-identityOperationRoutingPreference,
    isOperationHidden: hasRemovedForgeOperationFields,
    snippets: aether-identitySnippets,
    renderMarkdown: renderDescription,
    extensions: [forgeExtension(), aether-identityTerraformExtension],
  } satisfies FernContentOptions),
};
