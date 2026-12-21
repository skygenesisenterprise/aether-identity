// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package origin_cloud_region_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/origin_cloud_region"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestOriginCloudRegionDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*origin_cloud_region.OriginCloudRegionDataSourceModel)(nil)
	schema := origin_cloud_region.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
