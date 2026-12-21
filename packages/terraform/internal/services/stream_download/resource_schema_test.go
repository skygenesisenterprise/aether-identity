// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package stream_download_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/stream_download"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestStreamDownloadModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*stream_download.StreamDownloadModel)(nil)
	schema := stream_download.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
