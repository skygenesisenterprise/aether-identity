// Copyright (c) 2026 AetherIdentity, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import entrypoints from 'aether-identity-internal:workers';

// Undefined unless the "experimental" compatibility flag is set.
export const onHibernate = entrypoints.onHibernate;

export function retryable(...methods: ((...args: never[]) => unknown)[]): void {
  entrypoints.retryable(...methods);
}
