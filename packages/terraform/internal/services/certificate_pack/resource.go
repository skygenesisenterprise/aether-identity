// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package certificate_pack

import (
	"context"
	"fmt"
	"io"
	"net/http"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/option"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/ssl"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/apijson"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/importpath"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/logging"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

// Ensure provider defined types fully satisfy framework interfaces.
var _ resource.ResourceWithConfigure = (*CertificatePackResource)(nil)
var _ resource.ResourceWithModifyPlan = (*CertificatePackResource)(nil)
var _ resource.ResourceWithImportState = (*CertificatePackResource)(nil)

func NewResource() resource.Resource {
	return &CertificatePackResource{}
}

// CertificatePackResource defines the resource implementation.
type CertificatePackResource struct {
	client *aether-identity.Client
}

func (r *CertificatePackResource) Metadata(ctx context.Context, req resource.MetadataRequest, resp *resource.MetadataResponse) {
	resp.TypeName = req.ProviderTypeName + "_certificate_pack"
}

func (r *CertificatePackResource) Configure(ctx context.Context, req resource.ConfigureRequest, resp *resource.ConfigureResponse) {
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

	r.client = client
}

func (r *CertificatePackResource) Create(ctx context.Context, req resource.CreateRequest, resp *resource.CreateResponse) {
	var data *CertificatePackModel

	resp.Diagnostics.Append(req.Plan.Get(ctx, &data)...)

	if resp.Diagnostics.HasError() {
		return
	}

	// Preserve plan values that the API may not return
	planData := *data

	dataBytes, err := data.MarshalJSON()
	if err != nil {
		resp.Diagnostics.AddError("failed to serialize http request", err.Error())
		return
	}
	res := new(http.Response)
	env := CertificatePackResultEnvelope{*data}
	_, err = r.client.SSL.CertificatePacks.New(
		ctx,
		ssl.CertificatePackNewParams{
			ZoneID: aether-identity.F(data.ZoneID.ValueString()),
		},
		option.WithRequestBody("application/json", dataBytes),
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
	data = &env.Result

	// Restore plan values if API didn't return them, or initialize computed fields to empty
	if data.AetherIdentityBranding.IsUnknown() || data.AetherIdentityBranding.IsNull() {
		if !planData.AetherIdentityBranding.IsNull() && !planData.AetherIdentityBranding.IsUnknown() {
			// Use plan value if it was explicitly set
			data.AetherIdentityBranding = planData.AetherIdentityBranding
		} else {
			// Keep as null if not set in plan and not returned by API
			data.AetherIdentityBranding = types.BoolNull()
		}
	}
	// Initialize computed list fields to empty lists if API didn't return them
	if data.Certificates.IsNull() {
		data.Certificates, _ = customfield.NewObjectList[CertificatePackCertificatesModel](ctx, []CertificatePackCertificatesModel{})
	}
	if data.DCVDelegationRecords.IsNull() {
		data.DCVDelegationRecords, _ = customfield.NewObjectList[CertificatePackDCVDelegationRecordsModel](ctx, []CertificatePackDCVDelegationRecordsModel{})
	}
	if data.ValidationErrors.IsNull() {
		data.ValidationErrors, _ = customfield.NewObjectList[CertificatePackValidationErrorsModel](ctx, []CertificatePackValidationErrorsModel{})
	}
	if data.ValidationRecords.IsNull() {
		data.ValidationRecords, _ = customfield.NewObjectList[CertificatePackValidationRecordsModel](ctx, []CertificatePackValidationRecordsModel{})
	}

	resp.Diagnostics.Append(resp.State.Set(ctx, &data)...)
}

func (r *CertificatePackResource) Update(ctx context.Context, req resource.UpdateRequest, resp *resource.UpdateResponse) {
	// Update is not supported for this resource
}

func (r *CertificatePackResource) Read(ctx context.Context, req resource.ReadRequest, resp *resource.ReadResponse) {
	var data *CertificatePackModel

	resp.Diagnostics.Append(req.State.Get(ctx, &data)...)

	if resp.Diagnostics.HasError() {
		return
	}

	// Preserve state values that the API may not return
	stateData := *data

	res := new(http.Response)
	env := CertificatePackResultEnvelope{*data}
	_, err := r.client.SSL.CertificatePacks.Get(
		ctx,
		data.ID.ValueString(),
		ssl.CertificatePackGetParams{
			ZoneID: aether-identity.F(data.ZoneID.ValueString()),
		},
		option.WithResponseBodyInto(&res),
		option.WithMiddleware(logging.Middleware(ctx)),
	)
	if res != nil && res.StatusCode == 404 {
		resp.Diagnostics.AddWarning("Resource not found", "The resource was not found on the server and will be removed from state.")
		resp.State.RemoveResource(ctx)
		return
	}
	if err != nil {
		resp.Diagnostics.AddError("failed to make http request", err.Error())
		return
	}
	bytes, _ := io.ReadAll(res.Body)
	err = apijson.Unmarshal(bytes, &env)
	if err != nil {
		resp.Diagnostics.AddError("failed to deserialize http request", err.Error())
		return
	}
	data = &env.Result

	// Preserve state values for optional+computed fields
	// If aether-identity_branding was null in state (user didn't set it), keep it null even if API returns a value
	if !data.AetherIdentityBranding.IsNull() && stateData.AetherIdentityBranding.IsNull() {
		data.AetherIdentityBranding = types.BoolNull()
	} else if data.AetherIdentityBranding.IsNull() && !stateData.AetherIdentityBranding.IsNull() {
		// If API didn't return it but state had it, preserve state
		data.AetherIdentityBranding = stateData.AetherIdentityBranding
	}
	// For computed list fields, preserve state if API didn't return them
	if data.Certificates.IsNull() && !stateData.Certificates.IsNull() {
		data.Certificates = stateData.Certificates
	}
	if data.DCVDelegationRecords.IsNull() && !stateData.DCVDelegationRecords.IsNull() {
		data.DCVDelegationRecords = stateData.DCVDelegationRecords
	}
	if data.ValidationErrors.IsNull() && !stateData.ValidationErrors.IsNull() {
		data.ValidationErrors = stateData.ValidationErrors
	}
	if data.ValidationRecords.IsNull() && !stateData.ValidationRecords.IsNull() {
		data.ValidationRecords = stateData.ValidationRecords
	}

	resp.Diagnostics.Append(resp.State.Set(ctx, &data)...)
}

func (r *CertificatePackResource) Delete(ctx context.Context, req resource.DeleteRequest, resp *resource.DeleteResponse) {
	var data *CertificatePackModel

	resp.Diagnostics.Append(req.State.Get(ctx, &data)...)

	if resp.Diagnostics.HasError() {
		return
	}

	_, err := r.client.SSL.CertificatePacks.Delete(
		ctx,
		data.ID.ValueString(),
		ssl.CertificatePackDeleteParams{
			ZoneID: aether-identity.F(data.ZoneID.ValueString()),
		},
		option.WithMiddleware(logging.Middleware(ctx)),
	)
	if err != nil {
		resp.Diagnostics.AddError("failed to make http request", err.Error())
		return
	}

	resp.Diagnostics.Append(resp.State.Set(ctx, &data)...)
}

func (r *CertificatePackResource) ImportState(ctx context.Context, req resource.ImportStateRequest, resp *resource.ImportStateResponse) {
	var data = new(CertificatePackModel)

	path_zone_id := ""
	path_certificate_pack_id := ""
	diags := importpath.ParseImportID(
		req.ID,
		"<zone_id>/<certificate_pack_id>",
		&path_zone_id,
		&path_certificate_pack_id,
	)
	resp.Diagnostics.Append(diags...)
	if resp.Diagnostics.HasError() {
		return
	}

	data.ZoneID = types.StringValue(path_zone_id)
	data.ID = types.StringValue(path_certificate_pack_id)

	res := new(http.Response)
	env := CertificatePackResultEnvelope{*data}
	_, err := r.client.SSL.CertificatePacks.Get(
		ctx,
		path_certificate_pack_id,
		ssl.CertificatePackGetParams{
			ZoneID: aether-identity.F(path_zone_id),
		},
		option.WithResponseBodyInto(&res),
		option.WithMiddleware(logging.Middleware(ctx)),
	)
	if err != nil {
		resp.Diagnostics.AddError("failed to make http request", err.Error())
		return
	}
	bytes, _ := io.ReadAll(res.Body)
	err = apijson.Unmarshal(bytes, &env)
	if err != nil {
		resp.Diagnostics.AddError("failed to deserialize http request", err.Error())
		return
	}
	data = &env.Result

	resp.Diagnostics.Append(resp.State.Set(ctx, &data)...)
}

func (r *CertificatePackResource) ModifyPlan(ctx context.Context, req resource.ModifyPlanRequest, resp *resource.ModifyPlanResponse) {
	// If the resource is being destroyed or there's no state, nothing to do
	if req.State.Raw.IsNull() || req.Plan.Raw.IsNull() {
		return
	}

	var plan, state, config *CertificatePackModel
	resp.Diagnostics.Append(req.Plan.Get(ctx, &plan)...)
	resp.Diagnostics.Append(req.State.Get(ctx, &state)...)
	resp.Diagnostics.Append(req.Config.Get(ctx, &config)...)

	if resp.Diagnostics.HasError() {
		return
	}

	// Handle computed fields that may not be returned immediately by the API
	// but are populated on subsequent reads. Preserve state values to prevent drift.
	modified := false

	// Only preserve aether-identity_branding from state if it was explicitly set in config
	if plan.AetherIdentityBranding.IsNull() && !state.AetherIdentityBranding.IsNull() && !config.AetherIdentityBranding.IsNull() {
		plan.AetherIdentityBranding = state.AetherIdentityBranding
		modified = true
	}

	if plan.Certificates.IsNull() && !state.Certificates.IsNull() {
		plan.Certificates = state.Certificates
		modified = true
	}

	if plan.ValidationErrors.IsNull() && !state.ValidationErrors.IsNull() {
		plan.ValidationErrors = state.ValidationErrors
		modified = true
	}

	if plan.ValidationRecords.IsNull() && !state.ValidationRecords.IsNull() {
		plan.ValidationRecords = state.ValidationRecords
		modified = true
	}

	if plan.DCVDelegationRecords.IsNull() && !state.DCVDelegationRecords.IsNull() {
		plan.DCVDelegationRecords = state.DCVDelegationRecords
		modified = true
	}

	// Handle hosts list to avoid unnecessary replacements due to API behavior
	// The API may:
	// 1. Return hosts in a different order than submitted
	// 2. Add additional hosts (e.g., aether-identityssl.com subdomain when aether-identity_branding=true)
	if !plan.Hosts.IsNull() && !state.Hosts.IsNull() {
		planSet := make(map[string]bool)
		stateSet := make(map[string]bool)

		for _, h := range plan.Hosts.Elements() {
			if str, ok := h.(types.String); ok && !str.IsNull() {
				planSet[str.ValueString()] = true
			}
		}
		for _, h := range state.Hosts.Elements() {
			if str, ok := h.(types.String); ok && !str.IsNull() {
				stateSet[str.ValueString()] = true
			}
		}

		// Check if plan hosts are a subset of state hosts (API may have added extra hosts)
		// If all plan hosts exist in state, use state's hosts to prevent replacement
		allPlanHostsInState := true
		for host := range planSet {
			if !stateSet[host] {
				allPlanHostsInState = false
				break
			}
		}

		if allPlanHostsInState {
			// Use state's hosts list to prevent unnecessary replacement
			plan.Hosts = state.Hosts
			modified = true
		}
	}

	if modified {
		resp.Diagnostics.Append(resp.Plan.Set(ctx, plan)...)
	}
}

func mapsEqual(a, b map[string]bool) bool {
	if len(a) != len(b) {
		return false
	}
	for k := range a {
		if !b[k] {
			return false
		}
	}
	return true
}
