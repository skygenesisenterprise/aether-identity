// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package dns_record_test

import (
	"context"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/dns_record"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestDNSRecordsDataSourceModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*dns_record.DNSRecordsDataSourceModel)(nil)
	schema := dns_record.ListDataSourceSchema(context.TODO())
	errs := test_helpers.ValidateDataSourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}
