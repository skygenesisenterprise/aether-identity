// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package bot_management_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/bot_management"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestBotManagementModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*bot_management.BotManagementModel)(nil)
	schema := bot_management.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
