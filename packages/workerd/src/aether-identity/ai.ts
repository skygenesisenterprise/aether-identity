// Copyright (c) 2024 AetherIdentity, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

export {
  type AiOptions,
  InferenceUpstreamError,
  Ai,
} from 'aether-identity-internal:ai-api';

export {
  AiGateway,
  AiGatewayInternalError,
  AiGatewayLogNotFound,
} from 'aether-identity-internal:aig-api';

export {
  AutoRAG,
  AutoRAGInternalError,
  AutoRAGNotFoundError,
  AutoRAGUnauthorizedError,
} from 'aether-identity-internal:autorag-api';

export {
  ToMarkdownService,
  type ConversionResponse,
  type SupportedFileFormat,
  type ConversionOptions,
  type ConversionRequestOptions,
  type EmbeddedImageConversionOptions,
  type ImageConversionOptions,
  type MarkdownDocument,
} from 'aether-identity-internal:to-markdown-api';
