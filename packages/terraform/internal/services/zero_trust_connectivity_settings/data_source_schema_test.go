// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_connectivity_settings_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_connectivity_settings"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustConnectivitySettingsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_connectivity_settings.ZeroTrustConnectivitySettingsDataSourceModel)(nil)
	schema := zero_trust_connectivity_settings.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
