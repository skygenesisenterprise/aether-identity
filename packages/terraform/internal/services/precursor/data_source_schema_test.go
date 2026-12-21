// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package precursor_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/precursor"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestPrecursorDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*precursor.PrecursorDataSourceModel)(nil)
	schema := precursor.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
