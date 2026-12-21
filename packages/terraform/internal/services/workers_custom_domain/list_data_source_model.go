// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package workers_custom_domain

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/workers"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type WorkersCustomDomainsResultListDataSourceEnvelope struct {
	Result customfield.NestedObjectList[WorkersCustomDomainsResultDataSourceModel] `json:"result,computed"`
}

type WorkersCustomDomainsDataSourceModel struct {
	AccountID   types.String                                                            `tfsdk:"account_id" path:"account_id,optional"`
	Environment types.String                                                            `tfsdk:"environment" query:"environment,optional"`
	Hostname    types.String                                                            `tfsdk:"hostname" query:"hostname,optional"`
	Service     types.String                                                            `tfsdk:"service" query:"service,optional"`
	ZoneID      types.String                                                            `tfsdk:"zone_id" query:"zone_id,optional"`
	ZoneName    types.String                                                            `tfsdk:"zone_name" query:"zone_name,optional"`
	MaxItems    types.Int64                                                             `tfsdk:"max_items"`
	Result      customfield.NestedObjectList[WorkersCustomDomainsResultDataSourceModel] `tfsdk:"result"`
}

func (m *WorkersCustomDomainsDataSourceModel) toListParams(_ context.Context) (params workers.DomainListParams, diags diag.Diagnostics) {
	params = workers.DomainListParams{
		AccountID: aether-identity.F(m.AccountID.ValueString()),
	}

	if !m.Environment.IsNull() {
		params.Environment = aether-identity.F(m.Environment.ValueString())
	}
	if !m.Hostname.IsNull() {
		params.Hostname = aether-identity.F(m.Hostname.ValueString())
	}
	if !m.Service.IsNull() {
		params.Service = aether-identity.F(m.Service.ValueString())
	}
	if !m.ZoneID.IsNull() {
		params.ZoneID = aether-identity.F(m.ZoneID.ValueString())
	}
	if !m.ZoneName.IsNull() {
		params.ZoneName = aether-identity.F(m.ZoneName.ValueString())
	}

	return
}

type WorkersCustomDomainsResultDataSourceModel struct {
	ID          types.String `tfsdk:"id" json:"id,computed"`
	CERTID      types.String `tfsdk:"cert_id" json:"cert_id,computed"`
	Environment types.String `tfsdk:"environment" json:"environment,computed"`
	Hostname    types.String `tfsdk:"hostname" json:"hostname,computed"`
	Service     types.String `tfsdk:"service" json:"service,computed"`
	ZoneID      types.String `tfsdk:"zone_id" json:"zone_id,computed"`
	ZoneName    types.String `tfsdk:"zone_name" json:"zone_name,computed"`
}
