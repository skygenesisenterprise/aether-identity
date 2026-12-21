package dns_zone_transfers_tsig_test

import (
	"context"
	"errors"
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
	resource.AddTestSweepers("aether-identity_dns_zone_transfers_tsig", &resource.Sweeper{
		Name: "aether-identity_dns_zone_transfers_tsig",
		F:    testSweepAetherIdentitySecondaryDNSTSIG,
	})
}

func testSweepAetherIdentitySecondaryDNSTSIG(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()

	// Clean up the account level tsigs
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	if accountID == "" {
		return errors.New("AETHERIDENTITY_ACCOUNT_ID must be set")
	}

	tsigs, err := client.DNS.ZoneTransfers.TSIGs.List(context.Background(), dns.ZoneTransferTSIGListParams{AccountID: aether-identity.F(accountID)})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity tsigs: %s", err))
	}

	if len(tsigs.Result) == 0 {
		tflog.Info(ctx, "No AetherIdentity tsigs records to sweep")
		return nil
	}

	for _, tsig := range tsigs.Result {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(tsig.Name) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting AetherIdentity TSIG: %s (%s)", tsig.Name, tsig.ID))
		_, err := client.DNS.ZoneTransfers.TSIGs.Delete(context.TODO(), tsig.ID, dns.ZoneTransferTSIGDeleteParams{AccountID: aether-identity.F(accountID)})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete DNS zone transfer TSIG %s (%s): %s", tsig.Name, tsig.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted DNS zone transfer TSIG: %s (%s)", tsig.Name, tsig.ID))
	}

	return nil
}

func TestAccAetherIdentitySecondaryDNSTSIG_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_dns_zone_transfers_tsig." + rnd
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testSecondaryDNSTSIGConfig(rnd, accountID, rnd, "hmac-sha512.", "caf79a7804b04337c9c66ccd7bef9190a1e1679b5dd03d8aa10f7ad45e1a9dab92b417896c15d4d007c7c14194538d2a5d0feffdecc5a7f0e1c570cfa700837c"),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "name", rnd+"."),
					resource.TestCheckResourceAttr(name, "algo", "hmac-sha512."),
					resource.TestCheckResourceAttr(name, "secret", "caf79a7804b04337c9c66ccd7bef9190a1e1679b5dd03d8aa10f7ad45e1a9dab92b417896c15d4d007c7c14194538d2a5d0feffdecc5a7f0e1c570cfa700837c"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySecondaryDNSTSIG_Update(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_dns_zone_transfers_tsig." + rnd
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testSecondaryDNSTSIGConfig(rnd, accountID, rnd, "hmac-sha512.", "baf79a7804b04337c9c66ccd7bef9190a1e1679b5dd03d8aa10f7ad45e1a9dab92b417896c15d4d007c7c14194538d2a5d0feffdecc5a7f0e1c570cfa700837c"),
			},
			{
				Config: testSecondaryDNSTSIGConfig(rnd, accountID, rnd, "hmac-sha512.", "caf79a7804b04337c9c66ccd7bef9190a1e1679b5dd03d8aa10f7ad45e1a9dab92b417896c15d4d007c7c14194538d2a5d0feffdecc5a7f0e1c570cfa700837c"),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "name", rnd+"."),
					resource.TestCheckResourceAttr(name, "algo", "hmac-sha512."),
					resource.TestCheckResourceAttr(name, "secret", "caf79a7804b04337c9c66ccd7bef9190a1e1679b5dd03d8aa10f7ad45e1a9dab92b417896c15d4d007c7c14194538d2a5d0feffdecc5a7f0e1c570cfa700837c"),
				),
			},
		},
	})
}

func testSecondaryDNSTSIGConfig(resourceID, accountID, name, algo, secret string) string {
	return acctest.LoadTestCase("tsig.tf", resourceID, accountID, name+".", algo, secret)
}
