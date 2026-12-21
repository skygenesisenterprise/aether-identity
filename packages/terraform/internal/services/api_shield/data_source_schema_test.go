// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package api_shield_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/api_shield"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestAPIShieldDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*api_shield.APIShieldDataSourceModel)(nil)
	schema := api_shield.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
