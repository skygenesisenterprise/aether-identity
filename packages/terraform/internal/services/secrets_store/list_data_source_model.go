// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package secrets_store

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/secrets_store"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/customfield"
	"github.com/hashicorp/terraform-plugin-framework-timetypes/timetypes"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type SecretsStoresResultListDataSourceEnvelope struct {
	Result customfield.NestedObjectList[SecretsStoresResultDataSourceModel] `json:"result,computed"`
}

type SecretsStoresDataSourceModel struct {
	AccountID types.String                                                     `tfsdk:"account_id" path:"account_id,required"`
	Direction types.String                                                     `tfsdk:"direction" query:"direction,computed_optional"`
	Order     types.String                                                     `tfsdk:"order" query:"order,computed_optional"`
	MaxItems  types.Int64                                                      `tfsdk:"max_items"`
	Result    customfield.NestedObjectList[SecretsStoresResultDataSourceModel] `tfsdk:"result"`
}

func (m *SecretsStoresDataSourceModel) toListParams(_ context.Context) (params secrets_store.StoreListParams, diags diag.Diagnostics) {
	params = secrets_store.StoreListParams{
		AccountID: aether-identity.F(m.AccountID.ValueString()),
	}

	if !m.Direction.IsNull() {
		params.Direction = aether-identity.F(secrets_store.StoreListParamsDirection(m.Direction.ValueString()))
	}
	if !m.Order.IsNull() {
		params.Order = aether-identity.F(secrets_store.StoreListParamsOrder(m.Order.ValueString()))
	}

	return
}

type SecretsStoresResultDataSourceModel struct {
	ID        types.String      `tfsdk:"id" json:"id,computed"`
	Created   timetypes.RFC3339 `tfsdk:"created" json:"created,computed" format:"date-time"`
	Modified  timetypes.RFC3339 `tfsdk:"modified" json:"modified,computed" format:"date-time"`
	Name      types.String      `tfsdk:"name" json:"name,computed"`
	AccountID types.String      `tfsdk:"account_id" json:"account_id,computed"`
}
