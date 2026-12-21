// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package ai_search_token_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/ai_search_token"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestAISearchTokensDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*ai_search_token.AISearchTokensDataSourceModel)(nil)
	schema := ai_search_token.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
