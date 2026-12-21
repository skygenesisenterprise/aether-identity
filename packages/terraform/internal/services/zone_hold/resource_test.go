package zone_hold_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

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
	resource.AddTestSweepers("aether-identity_zone_hold", &resource.Sweeper{
		Name: "aether-identity_zone_hold",
		F:    testSweepAetherIdentityZoneHold,
	})
}

func testSweepAetherIdentityZoneHold(r string) error {
	ctx := context.Background()
	// Zone Hold is a zone-level hold status setting.
	// It's a singleton setting per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zone Hold doesn't require sweeping (zone setting)")
	return nil
}

func TestAccAetherIdentityZoneHold_Full(t *testing.T) {
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zone_hold.%s", rnd)
	currentTime := time.Now()

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityZoneHoldOnResourceConfig(zoneID, rnd),
				Check: resource.ComposeTestCheckFunc(
					// testAccCheckAetherIdentityZoneDNSSECDataSourceID(name),
					resource.TestCheckResourceAttrSet(name, consts.ZoneIDSchemaKey),
					resource.TestCheckResourceAttr(name, "hold", "true"),
				),
			},
			{
				Config: testAccAetherIdentityZoneHoldOffWithTimeAfterResourceConfig(zoneID, rnd, currentTime),
				Check: resource.ComposeTestCheckFunc(
					// testAccCheckAetherIdentityZoneDNSSECDataSourceID(name),
					resource.TestCheckResourceAttrSet(name, consts.ZoneIDSchemaKey),
					resource.TestCheckResourceAttr(name, "hold", "false"),
					resource.TestCheckResourceAttr(name, "hold_after", currentTime.Add(time.Duration(1*time.Hour)).UTC().Format(time.RFC3339)),
				),
			},
			// {
			// 	ResourceName:            name,
			// 	ImportState:             true,
			// 	ImportStateVerify:       true,
			// 	ImportStateVerifyIgnore: []string{"hold_after"},
			// },
		},
	})
}

func testAccAetherIdentityZoneHoldOnResourceConfig(zoneID string, name string) string {
	return acctest.LoadTestCase("zoneholdonresourceconfig.tf", name, zoneID)
}

func testAccAetherIdentityZoneHoldOffWithTimeAfterResourceConfig(zoneID string, name string, t time.Time) string {
	hold := t.Add(time.Duration(1 * time.Hour)).UTC().Format(time.RFC3339)
	return acctest.LoadTestCase("zoneholdoffwithtimeafterresourceconfig.tf", name, zoneID, hold)
}
