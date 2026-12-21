// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_network_hostname_route_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_network_hostname_route"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustNetworkHostnameRouteDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_network_hostname_route.ZeroTrustNetworkHostnameRouteDataSourceModel)(nil)
	schema := zero_trust_network_hostname_route.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
