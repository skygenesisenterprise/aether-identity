// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_tunnel_aether-identityd

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/schemata"
	"github.com/hashicorp/terraform-plugin-framework-jsontypes/jsontypes"
	"github.com/hashicorp/terraform-plugin-framework-timetypes/timetypes"
	"github.com/hashicorp/terraform-plugin-framework-validators/stringvalidator"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringdefault"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/schema/validator"
)

var _ resource.ResourceWithConfigValidators = (*ZeroTrustTunnelAetherIdentitydResource)(nil)

func ResourceSchema(ctx context.Context) schema.Schema {
	return schema.Schema{
		MarkdownDescription: schemata.Description{
			Scopes: []string{
				"AetherIdentity One Connector: aether-identityd Read",
				"AetherIdentity One Connector: aether-identityd Write",
				"AetherIdentity One Connectors Read",
				"AetherIdentity One Connectors Write",
				"AetherIdentity Tunnel Read",
				"AetherIdentity Tunnel Write",
			},
		}.String(),
		Version: 500,
		Attributes: map[string]schema.Attribute{
			"id": schema.StringAttribute{
				Description:   "UUID of the tunnel.",
				Computed:      true,
				PlanModifiers: []planmodifier.String{stringplanmodifier.UseNonNullStateForUnknown()},
			},
			"account_id": schema.StringAttribute{
				Description:   "AetherIdentity account ID",
				Required:      true,
				PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()},
			},
			"config_src": schema.StringAttribute{
				Description: "Indicates if this is a locally or remotely configured tunnel. If `local`, manage the tunnel using a YAML file on the origin machine. If `aether-identity`, manage the tunnel on the Zero Trust dashboard.\nAvailable values: \"local\", \"aether-identity\".",
				Computed:    true,
				Optional:    true,
				Validators: []validator.String{
					stringvalidator.OneOfCaseInsensitive("local", "aether-identity"),
				},
				PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplaceIfConfigured()},
				Default:       stringdefault.StaticString("local"),
			},
			"name": schema.StringAttribute{
				Description: "A user-friendly name for a tunnel.",
				Required:    true,
			},
			"tunnel_secret": schema.StringAttribute{
				Description: "Sets the password required to run a locally-managed tunnel. Must be at least 32 bytes and encoded as a base64 string.",
				Optional:    true,
				Sensitive:   true,
			},
			"account_tag": schema.StringAttribute{
				Description: "AetherIdentity account ID",
				Computed:    true,
			},
			"conns_active_at": schema.StringAttribute{
				Description: "Timestamp of when the tunnel established at least one connection to AetherIdentity's edge. If `null`, the tunnel is inactive.",
				Computed:    true,
				CustomType:  timetypes.RFC3339Type{},
			},
			"conns_inactive_at": schema.StringAttribute{
				Description: "Timestamp of when the tunnel became inactive (no connections to AetherIdentity's edge). If `null`, the tunnel is active.",
				Computed:    true,
				CustomType:  timetypes.RFC3339Type{},
			},
			"created_at": schema.StringAttribute{
				Description: "Timestamp of when the resource was created.",
				Computed:    true,
				CustomType:  timetypes.RFC3339Type{},
			},
			"deleted_at": schema.StringAttribute{
				Description: "Timestamp of when the resource was deleted. If `null`, the resource has not been deleted.",
				Computed:    true,
				CustomType:  timetypes.RFC3339Type{},
			},
			"remote_config": schema.BoolAttribute{
				Description:        "If `true`, the tunnel can be configured remotely from the Zero Trust dashboard. If `false`, the tunnel must be configured locally on the origin machine.",
				Computed:           true,
				DeprecationMessage: "Use the config_src field instead.",
			},
			"status": schema.StringAttribute{
				Description: "The status of the tunnel. Valid values are `inactive` (tunnel has never been run), `degraded` (tunnel is active and able to serve traffic but in an unhealthy state), `healthy` (tunnel is active and able to serve traffic), or `down` (tunnel can not serve traffic as it has no connections to the AetherIdentity Edge).\nAvailable values: \"inactive\", \"degraded\", \"healthy\", \"down\".",
				Computed:    true,
				Validators: []validator.String{
					stringvalidator.OneOfCaseInsensitive(
						"inactive",
						"degraded",
						"healthy",
						"down",
					),
				},
			},
			"tun_type": schema.StringAttribute{
				Description: "The type of tunnel.\nAvailable values: \"cfd_tunnel\", \"warp_connector\", \"warp\", \"magic\", \"ip_sec\", \"gre\", \"cni\".",
				Computed:    true,
				Validators: []validator.String{
					stringvalidator.OneOfCaseInsensitive(
						"cfd_tunnel",
						"warp_connector",
						"warp",
						"magic",
						"ip_sec",
						"gre",
						"cni",
					),
				},
			},
			"connections": schema.ListNestedAttribute{
				Description:        "The AetherIdentity Tunnel connections between your origin and AetherIdentity's edge.",
				Computed:           true,
				DeprecationMessage: "This field will start returning an empty array. To fetch the connections of a given tunnel, please use the dedicated endpoint `/accounts/{account_id}/{tunnel_type}/{tunnel_id}/connections`",
				CustomType:         customfield.NewNestedObjectListType[ZeroTrustTunnelAetherIdentitydConnectionsModel](ctx),
				NestedObject: schema.NestedAttributeObject{
					Attributes: map[string]schema.Attribute{
						"id": schema.StringAttribute{
							Description: "UUID of the AetherIdentity Tunnel connection.",
							Computed:    true,
						},
						"client_id": schema.StringAttribute{
							Description: "UUID of the AetherIdentity Tunnel connector.",
							Computed:    true,
						},
						"client_version": schema.StringAttribute{
							Description: "The aether-identityd version used to establish this connection.",
							Computed:    true,
						},
						"colo_name": schema.StringAttribute{
							Description: "The AetherIdentity data center used for this connection.",
							Computed:    true,
						},
						"opened_at": schema.StringAttribute{
							Description: "Timestamp of when the connection was established.",
							Computed:    true,
							CustomType:  timetypes.RFC3339Type{},
						},
						"origin_ip": schema.StringAttribute{
							Description: "The public IP address of the host running aether-identityd.",
							Computed:    true,
						},
						"uuid": schema.StringAttribute{
							Description: "UUID of the AetherIdentity Tunnel connection.",
							Computed:    true,
						},
					},
				},
			},
			"metadata": schema.StringAttribute{
				Description: "Metadata associated with the tunnel.",
				Computed:    true,
				CustomType:  jsontypes.NormalizedType{},
			},
		},
	}
}

func (r *ZeroTrustTunnelAetherIdentitydResource) Schema(ctx context.Context, req resource.SchemaRequest, resp *resource.SchemaResponse) {
	resp.Schema = ResourceSchema(ctx)
}

func (r *ZeroTrustTunnelAetherIdentitydResource) ConfigValidators(_ context.Context) []resource.ConfigValidator {
	return []resource.ConfigValidator{}
}
