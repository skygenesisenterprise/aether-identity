// Copyright (c) 2017-2023 AetherIdentity, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

export default {
  // https://github.com/skygenesisenterprise/aether-identity
  tailStream(event, env, ctx) {
    // Throw an error when receiving a non-onset event to confirm that exceptions in tailStream()
    // are reproduced in the trace
    return (event) => {
      throw new Error('boom');
    };
  },
};
