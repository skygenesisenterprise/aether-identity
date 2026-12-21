package schema_validation_settings_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_schema_validation_settings", &resource.Sweeper{
		Name: "aether-identity_schema_validation_settings",
		F:    testSweepAetherIdentitySchemaValidationSettings,
	})
}

func testSweepAetherIdentitySchemaValidationSettings(r string) error {
	ctx := context.Background()
	// Schema Validation Settings is a zone-level configuration setting.
	// It's a singleton setting per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Schema Validation Settings doesn't require sweeping (zone setting)")
	return nil
}

func TestAccAetherIdentitySchemaValidationZoneSettings(t *testing.T) {
	rndResourceName := utils.GenerateRandomResourceName()

	// resourceID is resourceIdentifier . resourceName
	resourceID := "aether-identity_schema_validation_settings." + rndResourceName
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		IsUnitTest:               false,
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			// this sets up a schema and a zone-level block mitigation action
			{
				Config: testAccAetherIdentitySchemaValidationSettings(rndResourceName, zoneID, "block", nil),

				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceID, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceID, "validation_default_mitigation_action", "block"),
					resource.TestCheckNoResourceAttr(resourceID, "validation_override_mitigation_action"),
				),
			},
			// change the default
			{
				Config: testAccAetherIdentitySchemaValidationSettings(rndResourceName, zoneID, "none", nil),

				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceID, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceID, "validation_default_mitigation_action", "none"),
					resource.TestCheckNoResourceAttr(resourceID, "validation_override_mitigation_action"),
				),
			},
			// add an override and change back default to block
			{
				Config: testAccAetherIdentitySchemaValidationSettings(rndResourceName, zoneID, "block", acctest.PtrTo("none")),

				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceID, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceID, "validation_default_mitigation_action", "block"),
					resource.TestCheckResourceAttr(resourceID, "validation_override_mitigation_action", "none"),
				),
			},
			// clear the override
			{
				Config: testAccAetherIdentitySchemaValidationSettings(rndResourceName, zoneID, "block", acctest.PtrTo("null")),

				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceID, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceID, "validation_default_mitigation_action", "block"),
					resource.TestCheckNoResourceAttr(resourceID, "validation_override_mitigation_action"),
				),
			},
		},
	})
}

func testAccAetherIdentitySchemaValidationSettings(resourceName string, zone string, validation_default_mitigation_action string, validation_override_mitigation_action *string) string {
	block := fmt.Sprintf(`  validation_default_mitigation_action = "%s"`, validation_default_mitigation_action)
	if validation_override_mitigation_action != nil {
		override := *validation_override_mitigation_action
		if override != "null" {
			override = fmt.Sprintf(`"%s"`, override)
		}
		block += fmt.Sprintf("\n  validation_override_mitigation_action = %s", override)
	}
	return acctest.LoadTestCase("schema.tf", resourceName, zone, block)
}
