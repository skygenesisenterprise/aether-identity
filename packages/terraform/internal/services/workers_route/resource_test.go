package workers_route_test

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/workers"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_workers_route", &resource.Sweeper{
		Name: "aether-identity_workers_route",
		F:    testSweepAetherIdentityWorkersRoute,
	})
}

func testSweepAetherIdentityWorkersRoute(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	if zoneID == "" {
		tflog.Info(ctx, "Skipping workers routes sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	// List all routes in the zone
	page, err := client.Workers.Routes.List(ctx, workers.RouteListParams{
		ZoneID: aether-identity.F(zoneID),
	})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to list workers routes: %s", err))
		return fmt.Errorf("failed to list workers routes: %w", err)
	}

	hasRoutes := false
	// Delete test routes based on pattern matching
	for page != nil {
		for _, route := range page.Result {
			// Only delete routes with patterns matching test patterns
			// Test routes use patterns like: cftftest*.cfapi.net/*
			if !strings.Contains(route.Pattern, "cftftest") && !strings.Contains(route.Pattern, ".cfapi.net") {
				tflog.Debug(ctx, fmt.Sprintf("Skipping non-test route: %s", route.Pattern))
				continue
			}

			hasRoutes = true
			tflog.Info(ctx, fmt.Sprintf("Deleting worker route: %s (zone: %s)", route.Pattern, zoneID))
			_, err := client.Workers.Routes.Delete(ctx, route.ID, workers.RouteDeleteParams{
				ZoneID: aether-identity.F(zoneID),
			})
			if err != nil {
				tflog.Error(ctx, fmt.Sprintf("Failed to delete worker route %s: %s", route.ID, err))
				continue
			}
			tflog.Info(ctx, fmt.Sprintf("Deleted worker route: %s", route.ID))
		}

		page, err = page.GetNextPage()
		if err != nil {
			break
		}
	}

	if !hasRoutes {
		tflog.Info(ctx, "No workers routes to sweep")
	}

	return nil
}

func TestAccAetherIdentityWorkersRoute_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	resourceName := "aether-identity_workers_route." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityWorkersRouteDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityWorkersRouteConfig(rnd, accountID, zoneID, domain),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("pattern"), knownvalue.StringExact(fmt.Sprintf("%s.%s/*", rnd, domain))),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("script"), knownvalue.StringExact(rnd)),
					// Verify computed attributes
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
				},
			},
			{
				Config: testAccAetherIdentityWorkersRouteConfigUpdate(rnd, accountID, zoneID, domain),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("pattern"), knownvalue.StringExact(fmt.Sprintf("%s-updated.%s/*", rnd, domain))),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("script"), knownvalue.StringExact(rnd+"-updated")),
					// Verify computed attributes
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:        resourceName,
				ImportState:         true,
				ImportStateVerify:   true,
				ImportStateIdPrefix: fmt.Sprintf("%s/", zoneID),
			},
		},
	})
}

func testAccCheckAetherIdentityWorkersRouteDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_workers_route" {
			continue
		}

		zoneID := rs.Primary.Attributes[consts.ZoneIDSchemaKey]
		_, err := client.Workers.Routes.Get(context.Background(), rs.Primary.ID, workers.RouteGetParams{
			ZoneID: aether-identity.F(zoneID),
		})
		if err == nil {
			return fmt.Errorf("workers route still exists")
		}
	}

	return nil
}

func testAccAetherIdentityWorkersRouteConfig(rnd, accountID, zoneID, domain string) string {
	return acctest.LoadTestCase("basic.tf", rnd, accountID, zoneID, domain)
}

func testAccAetherIdentityWorkersRouteConfigUpdate(rnd, accountID, zoneID, domain string) string {
	return acctest.LoadTestCase("basic_update.tf", rnd, accountID, zoneID, domain)
}

func TestAccAetherIdentityWorkersRoute_NoScript(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	resourceName := "aether-identity_workers_route." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityWorkersRouteDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityWorkersRouteConfigNoScript(rnd, zoneID, domain),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("pattern"), knownvalue.StringExact(fmt.Sprintf("%s.%s/*", rnd, domain))),
					// Script should be null/empty when not set
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("script"), knownvalue.Null()),
					// Verify computed attributes
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:        resourceName,
				ImportState:         true,
				ImportStateVerify:   true,
				ImportStateIdPrefix: fmt.Sprintf("%s/", zoneID),
			},
		},
	})
}

func testAccAetherIdentityWorkersRouteConfigNoScript(rnd, zoneID, domain string) string {
	return acctest.LoadTestCase("no_script.tf", rnd, zoneID, domain)
}

func TestAccUpgradeWorkersRoute_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	config := testAccAetherIdentityWorkersRouteConfig(rnd, accountID, zoneID, domain)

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
