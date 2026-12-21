// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package regional_hostname_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/regional_hostname"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestRegionalHostnameModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*regional_hostname.RegionalHostnameModel)(nil)
	schema := regional_hostname.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
