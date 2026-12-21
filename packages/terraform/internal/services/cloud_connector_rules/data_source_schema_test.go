// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package cloud_connector_rules_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/cloud_connector_rules"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestCloudConnectorRulesDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*cloud_connector_rules.CloudConnectorRulesDataSourceModel)(nil)
	schema := cloud_connector_rules.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
