// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd_virtual_network_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_tunnel_aether-identityd_virtual_network"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustTunnelAetherIdentitydVirtualNetworkModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_tunnel_aether-identityd_virtual_network.ZeroTrustTunnelAetherIdentitydVirtualNetworkModel)(nil)
	schema := zero_trust_tunnel_aether-identityd_virtual_network.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
