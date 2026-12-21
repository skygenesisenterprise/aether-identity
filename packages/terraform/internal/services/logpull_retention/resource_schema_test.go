// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package logpull_retention_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/logpull_retention"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestLogpullRetentionModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*logpull_retention.LogpullRetentionModel)(nil)
	schema := logpull_retention.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
