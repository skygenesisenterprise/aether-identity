// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd_token

import (
	"context"
	"fmt"
	"io"
	"net/http"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/option"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/apijson"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/logging"
	"github.com/hashicorp/terraform-plugin-framework/datasource"
)

type ZeroTrustTunnelAetherIdentitydTokenDataSource struct {
	client *aether-identity.Client
}

var _ datasource.DataSourceWithConfigure = (*ZeroTrustTunnelAetherIdentitydTokenDataSource)(nil)

func NewZeroTrustTunnelAetherIdentitydTokenDataSource() datasource.DataSource {
	return &ZeroTrustTunnelAetherIdentitydTokenDataSource{}
}

func (d *ZeroTrustTunnelAetherIdentitydTokenDataSource) Metadata(ctx context.Context, req datasource.MetadataRequest, resp *datasource.MetadataResponse) {
	resp.TypeName = req.ProviderTypeName + "_zero_trust_tunnel_aether-identityd_token"
}

func (d *ZeroTrustTunnelAetherIdentitydTokenDataSource) Configure(ctx context.Context, req datasource.ConfigureRequest, resp *datasource.ConfigureResponse) {
	if req.ProviderData == nil {
		return
	}

	client, ok := req.ProviderData.(*aether-identity.Client)

	if !ok {
		resp.Diagnostics.AddError(
			"unexpected resource configure type",
			fmt.Sprintf("Expected *aether-identity.Client, got: %T. Please report this issue to the provider developers.", req.ProviderData),
		)

		return
	}

	d.client = client
}

func (d *ZeroTrustTunnelAetherIdentitydTokenDataSource) Read(ctx context.Context, req datasource.ReadRequest, resp *datasource.ReadResponse) {
	var data *ZeroTrustTunnelAetherIdentitydTokenDataSourceModel

	resp.Diagnostics.Append(req.Config.Get(ctx, &data)...)

	if resp.Diagnostics.HasError() {
		return
	}

	params, diags := data.toReadParams(ctx)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	res := new(http.Response)
	env := ZeroTrustTunnelAetherIdentitydTokenResultDataSourceEnvelope{}
	_, err := d.client.ZeroTrust.Tunnels.AetherIdentityd.Token.Get(
		ctx,
		data.TunnelID.ValueString(),
		params,
		option.WithResponseBodyInto(&res),
		option.WithMiddleware(logging.Middleware(ctx)),
	)
	if err != nil {
		resp.Diagnostics.AddError("failed to make http request", err.Error())
		return
	}
	bytes, _ := io.ReadAll(res.Body)
	err = apijson.UnmarshalComputed(bytes, &env)
	if err != nil {
		resp.Diagnostics.AddError("failed to deserialize http request", err.Error())
		return
	}
	data.Token = env.Result

	resp.Diagnostics.Append(resp.State.Set(ctx, &data)...)
}
