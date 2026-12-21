// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package user_group_members_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/user_group_members"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestUserGroupMembersDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*user_group_members.UserGroupMembersDataSourceModel)(nil)
	schema := user_group_members.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
