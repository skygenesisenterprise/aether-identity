// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package page_shield_cookies_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/page_shield_cookies"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestPageShieldCookiesListDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*page_shield_cookies.PageShieldCookiesListDataSourceModel)(nil)
	schema := page_shield_cookies.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
