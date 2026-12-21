// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package magic_network_monitoring_configuration_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/magic_network_monitoring_configuration"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestMagicNetworkMonitoringConfigurationModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*magic_network_monitoring_configuration.MagicNetworkMonitoringConfigurationModel)(nil)
	schema := magic_network_monitoring_configuration.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
