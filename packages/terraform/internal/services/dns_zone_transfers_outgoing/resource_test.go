package dns_zone_transfers_outgoing_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/dns"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_dns_zone_transfers_outgoing", &resource.Sweeper{
		Name: "aether-identity_dns_zone_transfers_outgoing",
		F:    testSweepAetherIdentitySecondaryDNSOutgoing,
	})
}

func testSweepAetherIdentitySecondaryDNSOutgoing(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()

	// Clean up the connections between peers and zones
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping DNS zone transfers outgoing sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	outgoingZone, err := client.DNS.ZoneTransfers.Outgoing.Get(ctx, dns.ZoneTransferOutgoingGetParams{ZoneID: aether-identity.F(zoneID)})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity outgoing secondary zones: %s", err))
		return fmt.Errorf("failed to fetch AetherIdentity outgoing secondary zones: %w", err)
	}

	if len(outgoingZone.Peers) == 0 {
		tflog.Info(ctx, "No AetherIdentity peers connected to zones records to sweep")
		return nil
	}

	tflog.Info(ctx, fmt.Sprintf("Clearing %d peers from outgoing zone transfers (zone: %s)", len(outgoingZone.Peers), zoneID))
	_, err = client.DNS.ZoneTransfers.Outgoing.Update(ctx, dns.ZoneTransferOutgoingUpdateParams{ZoneID: aether-identity.F(zoneID), Peers: aether-identity.F([]string{})})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to clear peers on outgoing zone: %s", err))
		return fmt.Errorf("failed to clear peers on outgoing zone: %w", err)
	}

	tflog.Info(ctx, "Cleared peers from outgoing zone transfers")
	return nil
}

func TestAccAetherIdentitySecondaryDNSOutgoing_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneName := os.Getenv("AETHERIDENTITY_DOMAIN")
	name := "aether-identity_dns_zone_transfers_outgoing." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testSecondaryDNSOutgoingConfig(rnd, zoneName, zoneID, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "name", zoneName),
				),
			},
		},
	})
}

func TestAccAetherIdentitySecondaryDNSOutgoing_Update(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneName := os.Getenv("AETHERIDENTITY_DOMAIN")
	name := "aether-identity_dns_zone_transfers_outgoing." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testSecondaryDNSOutgoingConfig(rnd, zoneName, zoneID, accountID),
			},
			{
				Config: testSecondaryDNSOutgoingConfig(rnd, zoneName, zoneID, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "name", zoneName),
				),
			},
		},
	})
}

func testSecondaryDNSOutgoingConfig(resourceID, zoneName, zoneID string, accountID string) string {
	return acctest.LoadTestCase("outgoing.tf", resourceID, zoneID, zoneName, accountID)
}
