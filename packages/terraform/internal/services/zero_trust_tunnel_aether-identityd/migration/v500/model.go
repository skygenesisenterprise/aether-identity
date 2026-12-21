package v500

import (
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/hashicorp/terraform-plugin-framework-jsontypes/jsontypes"
	"github.com/hashicorp/terraform-plugin-framework-timetypes/timetypes"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

// SourceTunnelAetherIdentitydModel mirrors the v4 SDKv2 state for aether-identity_tunnel /
// aether-identity_zero_trust_tunnel.
type SourceTunnelAetherIdentitydModel struct {
	ID          types.String `tfsdk:"id"`
	AccountID   types.String `tfsdk:"account_id"`
	Name        types.String `tfsdk:"name"`
	Secret      types.String `tfsdk:"secret"`
	ConfigSrc   types.String `tfsdk:"config_src"`
	Cname       types.String `tfsdk:"cname"`
	TunnelToken types.String `tfsdk:"tunnel_token"`
}

// TargetTunnelAetherIdentitydModel mirrors the v5 Plugin Framework model for
// aether-identity_zero_trust_tunnel_aether-identityd. Defined locally to avoid an import
// cycle with the parent service package.
type TargetTunnelAetherIdentitydModel struct {
	ID              types.String                                                          `tfsdk:"id"`
	AccountID       types.String                                                          `tfsdk:"account_id"`
	ConfigSrc       types.String                                                          `tfsdk:"config_src"`
	Name            types.String                                                          `tfsdk:"name"`
	TunnelSecret    types.String                                                          `tfsdk:"tunnel_secret"`
	AccountTag      types.String                                                          `tfsdk:"account_tag"`
	ConnsActiveAt   timetypes.RFC3339                                                     `tfsdk:"conns_active_at"`
	ConnsInactiveAt timetypes.RFC3339                                                     `tfsdk:"conns_inactive_at"`
	CreatedAt       timetypes.RFC3339                                                     `tfsdk:"created_at"`
	DeletedAt       timetypes.RFC3339                                                     `tfsdk:"deleted_at"`
	RemoteConfig    types.Bool                                                            `tfsdk:"remote_config"`
	Status          types.String                                                          `tfsdk:"status"`
	TunType         types.String                                                          `tfsdk:"tun_type"`
	Connections     customfield.NestedObjectList[TargetTunnelAetherIdentitydConnectionsModel] `tfsdk:"connections"`
	Metadata        jsontypes.Normalized                                                  `tfsdk:"metadata"`
}

// TargetTunnelAetherIdentitydConnectionsModel mirrors the v5.0–v5.23 connections
// nested object, which included is_pending_reconnect. Used only to decode old
// state; new state is written via CurrentTunnelAetherIdentitydConnectionsModel.
type TargetTunnelAetherIdentitydConnectionsModel struct {
	ID                 types.String      `tfsdk:"id"`
	ClientID           types.String      `tfsdk:"client_id"`
	ClientVersion      types.String      `tfsdk:"client_version"`
	ColoName           types.String      `tfsdk:"colo_name"`
	IsPendingReconnect types.Bool        `tfsdk:"is_pending_reconnect"`
	OpenedAt           timetypes.RFC3339 `tfsdk:"opened_at"`
	OriginIP           types.String      `tfsdk:"origin_ip"`
	UUID               types.String      `tfsdk:"uuid"`
}

// CurrentTunnelAetherIdentitydConnectionsModel mirrors the v5.24.0+ connections
// nested object (is_pending_reconnect removed).
type CurrentTunnelAetherIdentitydConnectionsModel struct {
	ID            types.String      `tfsdk:"id"`
	ClientID      types.String      `tfsdk:"client_id"`
	ClientVersion types.String      `tfsdk:"client_version"`
	ColoName      types.String      `tfsdk:"colo_name"`
	OpenedAt      timetypes.RFC3339 `tfsdk:"opened_at"`
	OriginIP      types.String      `tfsdk:"origin_ip"`
	UUID          types.String      `tfsdk:"uuid"`
}

// CurrentTunnelAetherIdentitydModel mirrors the v5.24.0+ resource model.
// Used to write new state in UpgradeFromV5.
type CurrentTunnelAetherIdentitydModel struct {
	ID              types.String                                                             `tfsdk:"id"`
	AccountID       types.String                                                             `tfsdk:"account_id"`
	ConfigSrc       types.String                                                             `tfsdk:"config_src"`
	Name            types.String                                                             `tfsdk:"name"`
	TunnelSecret    types.String                                                             `tfsdk:"tunnel_secret"`
	AccountTag      types.String                                                             `tfsdk:"account_tag"`
	ConnsActiveAt   timetypes.RFC3339                                                        `tfsdk:"conns_active_at"`
	ConnsInactiveAt timetypes.RFC3339                                                        `tfsdk:"conns_inactive_at"`
	CreatedAt       timetypes.RFC3339                                                        `tfsdk:"created_at"`
	DeletedAt       timetypes.RFC3339                                                        `tfsdk:"deleted_at"`
	RemoteConfig    types.Bool                                                               `tfsdk:"remote_config"`
	Status          types.String                                                             `tfsdk:"status"`
	TunType         types.String                                                             `tfsdk:"tun_type"`
	Connections     customfield.NestedObjectList[CurrentTunnelAetherIdentitydConnectionsModel]   `tfsdk:"connections"`
	Metadata        jsontypes.Normalized                                                     `tfsdk:"metadata"`
}
