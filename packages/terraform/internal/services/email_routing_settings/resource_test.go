package email_routing_settings_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/email_routing"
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
	resource.AddTestSweepers("aether-identity_email_routing_settings", &resource.Sweeper{
		Name: "aether-identity_email_routing_settings",
		F: func(region string) error {
			ctx := context.Background()
			client := acctest.SharedClient()
			zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

			if zoneID == "" {
				tflog.Info(ctx, "Skipping email routing settings sweep: AETHERIDENTITY_ZONE_ID not set")
				return nil
			}

			// Check if email routing is enabled first
			settings, err := client.EmailRouting.Get(ctx, email_routing.EmailRoutingGetParams{
				ZoneID: aether-identity.F(zoneID),
			})
			if err != nil {
				tflog.Error(ctx, fmt.Sprintf("Failed to get email routing settings: %s", err))
				return fmt.Errorf("failed to get email routing settings: %w", err)
			}

			// Delete email routing DNS configuration (removes all DNS records and subdomains)
			tflog.Info(ctx, fmt.Sprintf("Deleting email routing DNS configuration (zone: %s)", zoneID))
			deletedRecords, err := client.EmailRouting.DNS.Delete(ctx, email_routing.DNSDeleteParams{
				ZoneID: aether-identity.F(zoneID),
			})
			if err != nil {
				tflog.Info(ctx, fmt.Sprintf("Note: DNS delete returned error (might be expected): %v", err))
			} else if deletedRecords != nil {
				tflog.Info(ctx, fmt.Sprintf("Deleted email routing DNS records for zone: %s", deletedRecords.Name))
			}

			// Also disable email routing if it's still enabled
			if settings.Enabled == email_routing.SettingsEnabledTrue {
				tflog.Info(ctx, fmt.Sprintf("Disabling email routing settings (zone: %s)", zoneID))
				_, err = client.EmailRouting.Disable(ctx, email_routing.EmailRoutingDisableParams{
					ZoneID: aether-identity.F(zoneID),
				})
				if err != nil {
					tflog.Error(ctx, fmt.Sprintf("Failed to disable email routing settings: %s", err))
					return fmt.Errorf("failed to disable email routing settings: %w", err)
				}
				tflog.Info(ctx, "Disabled email routing settings")
			} else {
				tflog.Info(ctx, "Email routing settings are already disabled, DNS cleanup completed")
			}

			return nil
		},
	})
}

func testEmailRoutingSettingsConfig(resourceID, zoneID string, enabled bool) string {
	return acctest.LoadTestCase("emailroutingsettingsconfig.tf", resourceID, zoneID, enabled)
}

func TestAccTestEmailRoutingSettings(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_email_routing_settings." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testEmailRoutingSettingsConfig(rnd, zoneID, true),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "enabled", "true"),
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
				),
			},
		},
	})
}

func TestAccUpgradeEmailRoutingSettings_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	config := testEmailRoutingSettingsConfig(rnd, zoneID, true)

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
