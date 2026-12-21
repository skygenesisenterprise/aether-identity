// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd_config_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_tunnel_aether-identityd_config"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustTunnelAetherIdentitydConfigModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_tunnel_aether-identityd_config.ZeroTrustTunnelAetherIdentitydConfigModel)(nil)
	schema := zero_trust_tunnel_aether-identityd_config.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
