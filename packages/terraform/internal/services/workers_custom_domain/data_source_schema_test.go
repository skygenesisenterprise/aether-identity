// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package workers_custom_domain_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/workers_custom_domain"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestWorkersCustomDomainDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*workers_custom_domain.WorkersCustomDomainDataSourceModel)(nil)
	schema := workers_custom_domain.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
