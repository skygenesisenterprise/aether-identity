// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package account_role_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/account_role"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestAccountRolesDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*account_role.AccountRolesDataSourceModel)(nil)
	schema := account_role.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
