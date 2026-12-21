// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package certificate_pack_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/certificate_pack"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestCertificatePacksDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*certificate_pack.CertificatePacksDataSourceModel)(nil)
	schema := certificate_pack.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
