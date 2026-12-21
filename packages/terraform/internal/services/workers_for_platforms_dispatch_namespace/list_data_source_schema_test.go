// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package workers_for_platforms_dispatch_namespace_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/workers_for_platforms_dispatch_namespace"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestWorkersForPlatformsDispatchNamespacesDataSourceModelSchemaParity(t *testing.T) {
	t.Skip("skip due to attribute intentionally ignored computed attribute")
	t.Parallel()
	model := (*workers_for_platforms_dispatch_namespace.WorkersForPlatformsDispatchNamespacesDataSourceModel)(nil)
	schema := workers_for_platforms_dispatch_namespace.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
