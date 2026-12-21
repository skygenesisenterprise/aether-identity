// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package d1_database_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/d1_database"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestD1DatabaseModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*d1_database.D1DatabaseModel)(nil)
	schema := d1_database.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
