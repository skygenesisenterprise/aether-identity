// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_device_managed_networks_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_device_managed_networks"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustDeviceManagedNetworksModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_device_managed_networks.ZeroTrustDeviceManagedNetworksModel)(nil)
	schema := zero_trust_device_managed_networks.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
