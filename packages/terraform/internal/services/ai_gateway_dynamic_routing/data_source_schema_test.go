// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package ai_gateway_dynamic_routing_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/ai_gateway_dynamic_routing"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestAIGatewayDynamicRoutingDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*ai_gateway_dynamic_routing.AIGatewayDynamicRoutingDataSourceModel)(nil)
	schema := ai_gateway_dynamic_routing.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
