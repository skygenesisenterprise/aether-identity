// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package token_validation_config_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/token_validation_config"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestTokenValidationConfigsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*token_validation_config.TokenValidationConfigsDataSourceModel)(nil)
	schema := token_validation_config.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
