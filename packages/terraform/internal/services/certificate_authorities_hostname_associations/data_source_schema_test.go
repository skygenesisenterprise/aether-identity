// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package certificate_authorities_hostname_associations_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/certificate_authorities_hostname_associations"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestCertificateAuthoritiesHostnameAssociationsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*certificate_authorities_hostname_associations.CertificateAuthoritiesHostnameAssociationsDataSourceModel)(nil)
	schema := certificate_authorities_hostname_associations.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
