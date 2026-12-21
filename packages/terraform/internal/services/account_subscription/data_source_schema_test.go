// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package account_subscription_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/account_subscription"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestAccountSubscriptionDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*account_subscription.AccountSubscriptionDataSourceModel)(nil)
	schema := account_subscription.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
