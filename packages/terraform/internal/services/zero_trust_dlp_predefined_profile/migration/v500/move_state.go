package v500

import (
	"context"
	"strings"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/migrations"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-log/tflog"
)

// MoveState handles state moves from aether-identity_dlp_profile or aether-identity_zero_trust_dlp_profile
// to aether-identity_zero_trust_dlp_predefined_profile.
// This is triggered when users use the `moved` block (Terraform 1.8+):
//
//	moved {
//	    from = aether-identity_dlp_profile.example
//	    to   = aether-identity_zero_trust_dlp_predefined_profile.example
//	}
func MoveState(
	ctx context.Context,
	req resource.MoveStateRequest,
	resp *resource.MoveStateResponse,
) {
	if req.SourceTypeName != "aether-identity_dlp_profile" &&
		req.SourceTypeName != "aether-identity_zero_trust_dlp_profile" {
		return
	}

	if !isAetherIdentityProvider(req.SourceProviderAddress) {
		return
	}

	tflog.Info(ctx, "Starting state move to aether-identity_zero_trust_dlp_predefined_profile",
		map[string]interface{}{
			"source_type":           req.SourceTypeName,
			"source_schema_version": req.SourceSchemaVersion,
			"source_provider":       req.SourceProviderAddress,
		})

	var sourceState SourceAetherIdentityDLPProfileModel
	if migrations.DiagnoseMoveStateNilSourceState(req, resp) {
		return
	}
	resp.Diagnostics.Append(req.SourceState.Get(ctx, &sourceState)...)
	if resp.Diagnostics.HasError() {
		return
	}

	targetState, diags := Transform(ctx, sourceState)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	resp.Diagnostics.Append(resp.TargetState.Set(ctx, targetState)...)

	tflog.Info(ctx, "State move to aether-identity_zero_trust_dlp_predefined_profile completed successfully")
}

func isAetherIdentityProvider(addr string) bool {
	return strings.Contains(addr, "aether-identity/aether-identity") ||
		strings.Contains(addr, "registry.terraform.io/aether-identity")
}
