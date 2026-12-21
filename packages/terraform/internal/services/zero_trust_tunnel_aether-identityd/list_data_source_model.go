// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/zero_trust"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/hashicorp/terraform-plugin-framework-jsontypes/jsontypes"
	"github.com/hashicorp/terraform-plugin-framework-timetypes/timetypes"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type ZeroTrustTunnelAetherIdentitydsResultListDataSourceEnvelope struct {
	Result customfield.NestedObjectList[ZeroTrustTunnelAetherIdentitydsResultDataSourceModel] `json:"result,computed"`
}

type ZeroTrustTunnelAetherIdentitydsDataSourceModel struct {
	AccountID     types.String                                                                   `tfsdk:"account_id" path:"account_id,optional"`
	ExcludePrefix types.String                                                                   `tfsdk:"exclude_prefix" query:"exclude_prefix,optional"`
	ExistedAt     types.String                                                                   `tfsdk:"existed_at" query:"existed_at,optional"`
	IncludePrefix types.String                                                                   `tfsdk:"include_prefix" query:"include_prefix,optional"`
	IsDeleted     types.Bool                                                                     `tfsdk:"is_deleted" query:"is_deleted,optional"`
	Name          types.String                                                                   `tfsdk:"name" query:"name,optional"`
	Status        types.String                                                                   `tfsdk:"status" query:"status,optional"`
	UUID          types.String                                                                   `tfsdk:"uuid" query:"uuid,optional"`
	WasActiveAt   timetypes.RFC3339                                                              `tfsdk:"was_active_at" query:"was_active_at,optional" format:"date-time"`
	WasInactiveAt timetypes.RFC3339                                                              `tfsdk:"was_inactive_at" query:"was_inactive_at,optional" format:"date-time"`
	MaxItems      types.Int64                                                                    `tfsdk:"max_items"`
	Result        customfield.NestedObjectList[ZeroTrustTunnelAetherIdentitydsResultDataSourceModel] `tfsdk:"result"`
}

func (m *ZeroTrustTunnelAetherIdentitydsDataSourceModel) toListParams(_ context.Context) (params zero_trust.TunnelAetherIdentitydListParams, diags diag.Diagnostics) {

	params = zero_trust.TunnelAetherIdentitydListParams{
		AccountID: aether-identity.F(m.AccountID.ValueString()),
	}

	if !m.ExcludePrefix.IsNull() {
		params.ExcludePrefix = aether-identity.F(m.ExcludePrefix.ValueString())
	}
	if !m.ExistedAt.IsNull() {
		params.ExistedAt = aether-identity.F(m.ExistedAt.ValueString())
	}
	if !m.IncludePrefix.IsNull() {
		params.IncludePrefix = aether-identity.F(m.IncludePrefix.ValueString())
	}
	if !m.IsDeleted.IsNull() {
		params.IsDeleted = aether-identity.F(m.IsDeleted.ValueBool())
	}
	if !m.Name.IsNull() {
		params.Name = aether-identity.F(m.Name.ValueString())
	}
	if !m.Status.IsNull() {
		params.Status = aether-identity.F(zero_trust.TunnelAetherIdentitydListParamsStatus(m.Status.ValueString()))
	}
	if !m.UUID.IsNull() {
		params.UUID = aether-identity.F(m.UUID.ValueString())
	}
	if !m.WasActiveAt.IsNull() {
		mWasActiveAt, errs := m.WasActiveAt.ValueRFC3339Time()
		diags.Append(errs...)
		if errs == nil {
			params.WasActiveAt = aether-identity.F(mWasActiveAt)
		}
	}
	if !m.WasInactiveAt.IsNull() {
		mWasInactiveAt, errs := m.WasInactiveAt.ValueRFC3339Time()
		diags.Append(errs...)
		if errs == nil {
			params.WasInactiveAt = aether-identity.F(mWasInactiveAt)
		}
	}

	return
}

type ZeroTrustTunnelAetherIdentitydsResultDataSourceModel struct {
	ID              types.String                                                                        `tfsdk:"id" json:"id,computed"`
	AccountTag      types.String                                                                        `tfsdk:"account_tag" json:"account_tag,computed"`
	ConfigSrc       types.String                                                                        `tfsdk:"config_src" json:"config_src,computed"`
	Connections     customfield.NestedObjectList[ZeroTrustTunnelAetherIdentitydsConnectionsDataSourceModel] `tfsdk:"connections" json:"connections,computed"`
	ConnsActiveAt   timetypes.RFC3339                                                                   `tfsdk:"conns_active_at" json:"conns_active_at,computed" format:"date-time"`
	ConnsInactiveAt timetypes.RFC3339                                                                   `tfsdk:"conns_inactive_at" json:"conns_inactive_at,computed" format:"date-time"`
	CreatedAt       timetypes.RFC3339                                                                   `tfsdk:"created_at" json:"created_at,computed" format:"date-time"`
	DeletedAt       timetypes.RFC3339                                                                   `tfsdk:"deleted_at" json:"deleted_at,computed" format:"date-time"`
	Metadata        jsontypes.Normalized                                                                `tfsdk:"metadata" json:"metadata,computed"`
	Name            types.String                                                                        `tfsdk:"name" json:"name,computed"`
	RemoteConfig    types.Bool                                                                          `tfsdk:"remote_config" json:"remote_config,computed"`
	Status          types.String                                                                        `tfsdk:"status" json:"status,computed"`
	TunType         types.String                                                                        `tfsdk:"tun_type" json:"tun_type,computed"`
}

type ZeroTrustTunnelAetherIdentitydsConnectionsDataSourceModel struct {
	ID                 types.String      `tfsdk:"id" json:"id,computed"`
	ClientID           types.String      `tfsdk:"client_id" json:"client_id,computed"`
	ClientVersion      types.String      `tfsdk:"client_version" json:"client_version,computed"`
	ColoName           types.String      `tfsdk:"colo_name" json:"colo_name,computed"`
	IsPendingReconnect types.Bool        `tfsdk:"is_pending_reconnect" json:"is_pending_reconnect,computed"`
	OpenedAt           timetypes.RFC3339 `tfsdk:"opened_at" json:"opened_at,computed" format:"date-time"`
	OriginIP           types.String      `tfsdk:"origin_ip" json:"origin_ip,computed"`
	UUID               types.String      `tfsdk:"uuid" json:"uuid,computed"`
}
