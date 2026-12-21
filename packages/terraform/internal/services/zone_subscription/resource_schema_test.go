// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zone_subscription_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zone_subscription"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZoneSubscriptionModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zone_subscription.ZoneSubscriptionModel)(nil)
	schema := zone_subscription.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
