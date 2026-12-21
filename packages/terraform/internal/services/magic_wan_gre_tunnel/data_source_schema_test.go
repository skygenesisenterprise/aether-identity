// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package magic_wan_gre_tunnel_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/magic_wan_gre_tunnel"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestMagicWangreTunnelDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*magic_wan_gre_tunnel.MagicWANGRETunnelDataSourceModel)(nil)
	schema := magic_wan_gre_tunnel.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
