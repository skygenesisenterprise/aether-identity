// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package magic_wan_bgp_filter_profile_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/magic_wan_bgp_filter_profile"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestMagicWanbgpFilterProfileDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*magic_wan_bgp_filter_profile.MagicWANBGPFilterProfileDataSourceModel)(nil)
	schema := magic_wan_bgp_filter_profile.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
