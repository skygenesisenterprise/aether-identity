// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package logpush_job_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/logpush_job"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestLogpushJobDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*logpush_job.LogpushJobDataSourceModel)(nil)
	schema := logpush_job.DataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
