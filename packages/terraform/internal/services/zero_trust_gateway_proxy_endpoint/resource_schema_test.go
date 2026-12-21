// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_gateway_proxy_endpoint_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_gateway_proxy_endpoint"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustGatewayProxyEndpointModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_gateway_proxy_endpoint.ZeroTrustGatewayProxyEndpointModel)(nil)
	schema := zero_trust_gateway_proxy_endpoint.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
