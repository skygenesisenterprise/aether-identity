// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_casb_webhook_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_casb_webhook"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustCasbWebhookDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_casb_webhook.ZeroTrustCasbWebhookDataSourceModel)(nil)
	schema := zero_trust_casb_webhook.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
