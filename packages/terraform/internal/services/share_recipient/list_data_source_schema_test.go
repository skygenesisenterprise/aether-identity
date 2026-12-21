// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package share_recipient_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/share_recipient"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestShareRecipientsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*share_recipient.ShareRecipientsDataSourceModel)(nil)
	schema := share_recipient.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
