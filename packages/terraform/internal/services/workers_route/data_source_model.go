// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package workers_route

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/workers"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type WorkersRouteResultDataSourceEnvelope struct {
	Result WorkersRouteDataSourceModel `json:"result,computed"`
}

type WorkersRouteDataSourceModel struct {
	ID      types.String `tfsdk:"id" path:"route_id,computed"`
	RouteID types.String `tfsdk:"route_id" path:"route_id,required"`
	ZoneID  types.String `tfsdk:"zone_id" path:"zone_id,optional"`
	Pattern types.String `tfsdk:"pattern" json:"pattern,computed"`
	Script  types.String `tfsdk:"script" json:"script,computed"`
}

func (m *WorkersRouteDataSourceModel) toReadParams(_ context.Context) (params workers.RouteGetParams, diags diag.Diagnostics) {
	params = workers.RouteGetParams{
		ZoneID: aether-identity.F(m.ZoneID.ValueString()),
	}

	return
}
