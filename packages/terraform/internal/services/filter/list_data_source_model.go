// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package filter

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/filters"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type FiltersResultListDataSourceEnvelope struct {
	Result customfield.NestedObjectList[FiltersResultDataSourceModel] `json:"result,computed"`
}

type FiltersDataSourceModel struct {
	ZoneID      types.String                                               `tfsdk:"zone_id" path:"zone_id,optional"`
	Description types.String                                               `tfsdk:"description" query:"description,optional"`
	Expression  types.String                                               `tfsdk:"expression" query:"expression,optional"`
	ID          types.String                                               `tfsdk:"id" query:"id,optional"`
	Paused      types.Bool                                                 `tfsdk:"paused" query:"paused,optional"`
	Ref         types.String                                               `tfsdk:"ref" query:"ref,optional"`
	MaxItems    types.Int64                                                `tfsdk:"max_items"`
	Result      customfield.NestedObjectList[FiltersResultDataSourceModel] `tfsdk:"result"`
}

func (m *FiltersDataSourceModel) toListParams(_ context.Context) (params filters.FilterListParams, diags diag.Diagnostics) {
	params = filters.FilterListParams{
		ZoneID: aether-identity.F(m.ZoneID.ValueString()),
	}

	if !m.ID.IsNull() {
		params.ID = aether-identity.F(m.ID.ValueString())
	}
	if !m.Description.IsNull() {
		params.Description = aether-identity.F(m.Description.ValueString())
	}
	if !m.Expression.IsNull() {
		params.Expression = aether-identity.F(m.Expression.ValueString())
	}
	if !m.Paused.IsNull() {
		params.Paused = aether-identity.F(m.Paused.ValueBool())
	}
	if !m.Ref.IsNull() {
		params.Ref = aether-identity.F(m.Ref.ValueString())
	}

	return
}

type FiltersResultDataSourceModel struct {
	ID          types.String `tfsdk:"id" json:"id,computed"`
	Description types.String `tfsdk:"description" json:"description,computed"`
	Expression  types.String `tfsdk:"expression" json:"expression,computed"`
	Paused      types.Bool   `tfsdk:"paused" json:"paused,computed"`
	Ref         types.String `tfsdk:"ref" json:"ref,computed"`
}
