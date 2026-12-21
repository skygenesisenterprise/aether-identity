// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package moq_relay_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/moq_relay"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestMoQRelayModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*moq_relay.MoQRelayModel)(nil)
	schema := moq_relay.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
