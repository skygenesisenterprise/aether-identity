// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package turnstile_widget_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/turnstile_widget"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestTurnstileWidgetsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*turnstile_widget.TurnstileWidgetsDataSourceModel)(nil)
	schema := turnstile_widget.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
