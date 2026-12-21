package total_tls_test

import (
	"context"
	"os"
	"testing"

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
	resource.AddTestSweepers("aether-identity_total_tls", &resource.Sweeper{
		Name: "aether-identity_total_tls",
		F:    testSweepAetherIdentityTotalTLS,
	})
}

func testSweepAetherIdentityTotalTLS(r string) error {
	ctx := context.Background()
	// Total TLS is a zone-level TLS/SSL configuration setting.
	// It's a singleton setting per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Total TLS doesn't require sweeping (zone setting)")
	return nil
}

func testTotalTLS_Enable(rnd, zoneID string) string {
	return acctest.LoadTestCase("totaltls.tf", rnd, zoneID)
}

func testTotalTLS_Disable(rnd, zoneID string) string {
	return acctest.LoadTestCase("totaltls_disable.tf", rnd, zoneID)
}

func TestAccAetherIdentityTotalTLS_Enable(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_total_tls." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testTotalTLS_Enable(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "enabled", "true"),
					resource.TestCheckResourceAttr(name, "certificate_authority", "google"),
				),
			},
			// {
			// 	ImportState:       true,
			// 	ImportStateVerify: true,
			// 	ResourceName:      name,
			// },
		},
	})
}

func TestAccAetherIdentityTotalTLS_Disable(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_total_tls." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testTotalTLS_Disable(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "enabled", "false"),
					resource.TestCheckResourceAttr(name, "certificate_authority", "google"),
				),
			},
			// {
			// 	ImportState:       true,
			// 	ImportStateVerify: true,
			// 	ResourceName:      name,
			// },
		},
	})
}

func TestAccUpgradeTotalTls_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	config := testTotalTLS_Enable(rnd, zoneID)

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
				Config: config,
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
