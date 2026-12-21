// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package r2_bucket_lifecycle_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/r2_bucket_lifecycle"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestR2BucketLifecycleModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*r2_bucket_lifecycle.R2BucketLifecycleModel)(nil)
	schema := r2_bucket_lifecycle.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
