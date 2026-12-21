package v500

import (
	"context"
	"strings"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/migrations"
	"github.com/hashicorp/terraform-plugin-framework/resource"
)

// MoveState handles state moves from both v4 source resource types:
//   - aether-identity_tunnel             (deprecated v4 name)
//   - aether-identity_zero_trust_tunnel  (preferred v4 name)
func MoveState(ctx context.Context, req resource.MoveStateRequest, resp *resource.MoveStateResponse) {
	if !strings.Contains(req.SourceProviderAddress, "aether-identity/aether-identity") {
		return
	}

	if req.SourceTypeName != "aether-identity_tunnel" && req.SourceTypeName != "aether-identity_zero_trust_tunnel" {
		return
	}

	var source SourceTunnelAetherIdentitydModel
	if migrations.DiagnoseMoveStateNilSourceState(req, resp) {
		return
	}
	resp.Diagnostics.Append(req.SourceState.Get(ctx, &source)...)
	if resp.Diagnostics.HasError() {
		return
	}

	target, diags := Transform(ctx, &source)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	resp.Diagnostics.Append(resp.TargetState.Set(ctx, target)...)
}
