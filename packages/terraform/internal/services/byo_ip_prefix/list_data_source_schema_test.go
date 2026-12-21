// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package byo_ip_prefix_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/byo_ip_prefix"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestByoIPPrefixesDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*byo_ip_prefix.ByoIPPrefixesDataSourceModel)(nil)
	schema := byo_ip_prefix.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
