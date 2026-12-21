// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package flagship_app_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/flagship_app"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestFlagshipAppsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*flagship_app.FlagshipAppsDataSourceModel)(nil)
	schema := flagship_app.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
