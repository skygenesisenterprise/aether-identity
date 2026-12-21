// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package certificate_pack_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/certificate_pack"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestCertificatePackModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*certificate_pack.CertificatePackModel)(nil)
	schema := certificate_pack.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
