// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package user_agent_blocking_rule_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/user_agent_blocking_rule"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestUserAgentBlockingRuleModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*user_agent_blocking_rule.UserAgentBlockingRuleModel)(nil)
	schema := user_agent_blocking_rule.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
