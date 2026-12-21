// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package email_security_impersonation_registry_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/email_security_impersonation_registry"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestEmailSecurityImpersonationRegistriesDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*email_security_impersonation_registry.EmailSecurityImpersonationRegistriesDataSourceModel)(nil)
	schema := email_security_impersonation_registry.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
