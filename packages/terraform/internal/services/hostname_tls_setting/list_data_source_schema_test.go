// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package hostname_tls_setting_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/hostname_tls_setting"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestHostnameTLSSettingsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*hostname_tls_setting.HostnameTLSSettingsDataSourceModel)(nil)
	schema := hostname_tls_setting.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
