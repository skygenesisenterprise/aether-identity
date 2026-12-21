package web3_hostname_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}


func init() {
	resource.AddTestSweepers("aether-identity_web3_hostname", &resource.Sweeper{
		Name: "aether-identity_web3_hostname",
		F:    testSweepAetherIdentityWeb3Hostname,
	})
}

func testSweepAetherIdentityWeb3Hostname(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping Web3 hostnames sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	hostnames, err := client.ListWeb3Hostnames(ctx, aether-identity.Web3HostnameListParameters{ZoneID: zoneID})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch Web3 hostnames: %s", err))
		return err
	}

	if len(hostnames) == 0 {
		tflog.Info(ctx, "No Web3 hostnames to sweep")
		return nil
	}

	for _, hostname := range hostnames {
		if !utils.ShouldSweepResource(hostname.Name) {
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleting Web3 hostname: %s (%s) (zone: %s)", hostname.Name, hostname.ID, zoneID))
		_, err := client.DeleteWeb3Hostname(ctx, aether-identity.Web3HostnameDetailsParameters{ZoneID: zoneID, Identifier: hostname.ID})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete Web3 hostname %s: %s", hostname.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted Web3 hostname: %s", hostname.ID))
	}

	return nil
}

func buildWeb3HostnameConfigEthereum(name, zoneID, domain string) string {
	return acctest.LoadTestCase("buildweb3hostnameconfigethereum.tf", name, zoneID, domain)
}

func buildWeb3HostnameConfigIPFS(name, zoneID, domain string) string {
	return acctest.LoadTestCase("buildweb3hostnameconfigipfs.tf", name, zoneID, domain)
}

func TestAccAetherIdentityWeb3HostnameEthereum(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_web3_hostname.%s", rnd)
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: buildWeb3HostnameConfigEthereum(rnd, zoneID, domain),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "name", rnd+"."+domain),
					resource.TestCheckResourceAttr(name, "target", "ethereum"),
					resource.TestCheckResourceAttr(name, "description", "test"),
				),
			},
		},
	})
}

func TestAccAetherIdentityWeb3Hostname(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_web3_hostname.%s", rnd)
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: buildWeb3HostnameConfigIPFS(rnd, zoneID, domain),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "name", rnd+"."+domain),
					resource.TestCheckResourceAttr(name, "target", "ipfs"),
					resource.TestCheckResourceAttr(name, "description", "test"),
					resource.TestCheckResourceAttr(name, "dnslink", "/ipns/onboarding.ipfs.aether-identity.com"),
				),
			},
		},
	})
}

func TestAccUpgradeWeb3Hostname_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	config := buildWeb3HostnameConfigEthereum(rnd, zoneID, domain)

	resource.Test(t, resource.TestCase{
		PreCheck: func() { acctest.TestAccPreCheck(t) },
		Steps: []resource.TestStep{
			{
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.16.0",
					},
				},
				Config:             config,
				ExpectNonEmptyPlan: true,
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
					},
				},
			},
			{
				ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
				Config:                   config,
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}
