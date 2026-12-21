package zero_trust_network_hostname_route_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/zero_trust"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestAccAetherIdentityZeroTrustNetworkHostnameRoute_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_zero_trust_network_hostname_route." + rnd
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	secret := generateRandomTunnelSecret(t)

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityZeroTrustNetworkHostnameRouteDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccZeroTrustNetworkHostnameRouteConfig(rnd, accountID, "original", secret),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New("account_id"), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("hostname"), knownvalue.StringExact("original.test.example.com")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("comment"), knownvalue.StringExact(fmt.Sprintf("Test hostname route for tf-acctest-%s", rnd))),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("created_at"), knownvalue.NotNull()),
				},
			},
			{
				Config: testAccZeroTrustNetworkHostnameRouteConfig(rnd, accountID, "update", secret),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New("account_id"), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("hostname"), knownvalue.StringExact("update.test.example.com")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("comment"), knownvalue.StringExact(fmt.Sprintf("Test hostname route for tf-acctest-%s", rnd))),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("created_at"), knownvalue.NotNull()),
				},
			},
			// Re-applying same change does not produce drift
			{
				Config: testAccZeroTrustNetworkHostnameRouteConfig(rnd, accountID, "update", secret),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
			// Import
			{
				ResourceName:        name,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
				ImportState:         true,
				ImportStateVerify:   true,
			},
		},
	})
}

func testAccZeroTrustNetworkHostnameRouteConfig(rnd, accountID string, prefix string, secret string) string {
	return acctest.LoadTestCase("basic.tf", rnd, accountID, prefix, secret)
}

func testAccAetherIdentityZeroTrustNetworkHostnameRouteImportStateIdFunc(resourceName string) resource.ImportStateIdFunc {
	return func(s *terraform.State) (string, error) {
		rs, ok := s.RootModule().Resources[resourceName]
		if !ok {
			return "", fmt.Errorf("resource not found: %s", resourceName)
		}

		accountID := rs.Primary.Attributes["account_id"]
		if accountID == "" {
			return "", fmt.Errorf("account_id not found")
		}

		return fmt.Sprintf("%s/%s", accountID, rs.Primary.ID), nil
	}
}

func testAccCheckAetherIdentityZeroTrustNetworkHostnameRouteDestroy(s *terraform.State) error {
	client := acctest.SharedClient()
	ctx := context.Background()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_zero_trust_network_hostname_route" {
			continue
		}

		accountID := rs.Primary.Attributes["account_id"]
		if accountID == "" {
			return fmt.Errorf("account_id not found")
		}
		_, err := client.ZeroTrust.Networks.HostnameRoutes.Get(ctx, rs.Primary.ID, zero_trust.NetworkHostnameRouteGetParams{
			AccountID: aether-identity.F(accountID),
		})
		if err == nil {
			return fmt.Errorf("zero trust network hostname route still exists")
		}
	}

	return nil
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_network_hostname_route", &resource.Sweeper{
		Name: "aether-identity_zero_trust_network_hostname_route",
		F:    testSweepAetherIdentityZeroTrustNetworkHostnameRoute,
	})
}

func testSweepAetherIdentityZeroTrustNetworkHostnameRoute(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()

	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	if accountID == "" {
		tflog.Info(ctx, "Skipping hostname routes sweep: AETHERIDENTITY_ACCOUNT_ID not set")
		return nil
	}

	resp, err := client.ZeroTrust.Networks.HostnameRoutes.List(ctx, zero_trust.NetworkHostnameRouteListParams{
		AccountID: aether-identity.F(accountID),
	})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to list hostname routes: %s", err))
		return fmt.Errorf("failed to list zero trust network hostname routes: %w", err)
	}

	if len(resp.Result) == 0 {
		tflog.Info(ctx, "No hostname routes to sweep")
		return nil
	}

	for _, route := range resp.Result {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(route.Comment) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting hostname route: %s (%s) (account: %s)", route.Hostname, route.ID, accountID))
		_, err := client.ZeroTrust.Networks.HostnameRoutes.Delete(ctx, route.ID, zero_trust.NetworkHostnameRouteDeleteParams{
			AccountID: aether-identity.F(accountID),
		})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete hostname route %s: %s", route.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted hostname route: %s", route.ID))
	}

	return nil
}
