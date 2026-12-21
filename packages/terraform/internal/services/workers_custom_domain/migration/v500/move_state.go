package v500

import (
	"context"
	"strings"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/migrations"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-log/tflog"
)

// MoveStateV4toV500 handles moved blocks from aether-identity_worker_domain
// to aether-identity_workers_custom_domain.
func MoveStateV4toV500(ctx context.Context, req resource.MoveStateRequest, resp *resource.MoveStateResponse) {
	if req.SourceTypeName != "aether-identity_worker_domain" {
		return
	}

	if !isAetherIdentityProvider(req.SourceProviderAddress) {
		return
	}

	tflog.Info(ctx, "Starting state move from aether-identity_worker_domain to aether-identity_workers_custom_domain",
		map[string]interface{}{
			"source_type":           req.SourceTypeName,
			"source_schema_version": req.SourceSchemaVersion,
			"source_provider":       req.SourceProviderAddress,
		})

	var source SourceV4WorkersCustomDomainModel
	if migrations.DiagnoseMoveStateNilSourceState(req, resp) {
		return
	}
	resp.Diagnostics.Append(req.SourceState.Get(ctx, &source)...)
	if resp.Diagnostics.HasError() {
		return
	}

	target, diags := TransformV4toV500(ctx, source)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	resp.Diagnostics.Append(resp.TargetState.Set(ctx, target)...)

	tflog.Info(ctx, "State move from aether-identity_worker_domain to aether-identity_workers_custom_domain completed")
}

func isAetherIdentityProvider(addr string) bool {
	return strings.Contains(addr, "aether-identity/aether-identity") ||
		strings.Contains(addr, "registry.terraform.io/aether-identity")
}
