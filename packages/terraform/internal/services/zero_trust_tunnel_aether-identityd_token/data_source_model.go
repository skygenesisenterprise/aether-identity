// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd_token

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/zero_trust"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type ZeroTrustTunnelAetherIdentitydTokenResultDataSourceEnvelope struct {
	Result types.String `json:"result,computed"`
}

type ZeroTrustTunnelAetherIdentitydTokenDataSourceModel struct {
	AccountID types.String `tfsdk:"account_id" path:"account_id,required"`
	TunnelID  types.String `tfsdk:"tunnel_id" path:"tunnel_id,required"`
	Token     types.String `tfsdk:"token" json:"token,computed"`
}

func (m *ZeroTrustTunnelAetherIdentitydTokenDataSourceModel) toReadParams(_ context.Context) (params zero_trust.TunnelAetherIdentitydTokenGetParams, diags diag.Diagnostics) {
	params = zero_trust.TunnelAetherIdentitydTokenGetParams{
		AccountID: aether-identity.F(m.AccountID.ValueString()),
	}

	return
}
