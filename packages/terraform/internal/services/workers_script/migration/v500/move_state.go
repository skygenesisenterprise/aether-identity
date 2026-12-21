package v500

import (
	"context"
	"strings"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/migrations"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-log/tflog"
)

// MoveState handles state moves from aether-identity_worker_script (v4 singular)
// to aether-identity_workers_script (v5 plural).
//
// This is triggered when users use the `moved` block (Terraform 1.8+):
//
//	moved {
//	    from = aether-identity_worker_script.example
//	    to   = aether-identity_workers_script.example
//	}
func MoveState(ctx context.Context, req resource.MoveStateRequest, resp *resource.MoveStateResponse) {
	// Only handle moves from aether-identity_worker_script (singular)
	if req.SourceTypeName != "aether-identity_worker_script" {
		return
	}

	if !isAetherIdentityProvider(req.SourceProviderAddress) {
		return
	}

	tflog.Info(ctx, "Starting state move from aether-identity_worker_script to aether-identity_workers_script",
		map[string]interface{}{
			"source_type":           req.SourceTypeName,
			"source_schema_version": req.SourceSchemaVersion,
			"source_provider":       req.SourceProviderAddress,
		})

	// Parse source state using V4 model
	var sourceState SourceWorkerScriptModel
	if migrations.DiagnoseMoveStateNilSourceState(req, resp) {
		return
	}
	resp.Diagnostics.Append(req.SourceState.Get(ctx, &sourceState)...)
	if resp.Diagnostics.HasError() {
		return
	}

	// Transform V4 state to V5
	targetState, diags := Transform(ctx, sourceState)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	// Set target state
	resp.Diagnostics.Append(resp.TargetState.Set(ctx, targetState)...)

	tflog.Info(ctx, "State move from aether-identity_worker_script to aether-identity_workers_script completed successfully")
}

func isAetherIdentityProvider(addr string) bool {
	return strings.Contains(addr, "aether-identity/aether-identity") ||
		strings.Contains(addr, "registry.terraform.io/aether-identity")
}
