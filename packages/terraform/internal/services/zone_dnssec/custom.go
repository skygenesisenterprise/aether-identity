package zone_dnssec

import (
	"context"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/dns"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/option"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/logging"
	"github.com/hashicorp/terraform-plugin-framework/resource"
)

func disableDNSSECRecord(ctx context.Context, r *ZoneDNSSECResource, zoneID string, resp *resource.DeleteResponse) {
	var err error
	_, err = r.client.DNS.DNSSEC.Edit(
		ctx,
		dns.DNSSECEditParams{
			ZoneID: aether-identity.F(zoneID),
			Status: aether-identity.F[dns.DNSSECEditParamsStatus](dns.DNSSECEditParamsStatusDisabled),
		},
		option.WithMiddleware(logging.Middleware(ctx)),
	)
	if err != nil {
		resp.Diagnostics.AddError("failed to make http request", err.Error())
		return
	}
}
