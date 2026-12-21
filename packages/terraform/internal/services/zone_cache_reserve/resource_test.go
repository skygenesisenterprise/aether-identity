package zone_cache_reserve_test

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
	resource.AddTestSweepers("aether-identity_zone_cache_reserve", &resource.Sweeper{
		Name: "aether-identity_zone_cache_reserve",
		F:    testSweepAetherIdentityZoneCacheReserve,
	})
}

func testSweepAetherIdentityZoneCacheReserve(r string) error {
	ctx := context.Background()
	// Zone Cache Reserve is a zone-level caching configuration setting.
	// It's a singleton setting per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zone Cache Reserve doesn't require sweeping (zone setting)")
	return nil
}

func TestAccAetherIdentityZoneCacheReserve_Basic(t *testing.T) {
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zone_cache_reserve.%s", rnd)

	resource.ParallelTest(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityZoneCacheReserveConfig(zoneID, rnd, "on"),
				Check: resource.ComposeTestCheckFunc(
					// testAccCheckAetherIdentityZoneCacheReserveValuesUpdated(zoneID, true),
					resource.TestCheckResourceAttrSet(name, consts.ZoneIDSchemaKey),
					resource.TestCheckResourceAttr(name, "value", "on"),
				),
			},
			{
				Config: testAccAetherIdentityZoneCacheReserveConfig(zoneID, rnd, "off"),
				Check: resource.ComposeTestCheckFunc(
					// testAccCheckAetherIdentityZoneCacheReserveValuesUpdated(zoneID, false),
					resource.TestCheckResourceAttrSet(name, consts.ZoneIDSchemaKey),
					resource.TestCheckResourceAttr(name, "value", "off"),
				),
			},
		},
		// CheckDestroy: testAccCheckAetherIdentityZoneCacheReserveDestroy(zoneID),
	})
}

// func testAccCheckAetherIdentityZoneCacheReserveValuesUpdated(zoneID string, enable bool) resource.TestCheckFunc {
// 	return func(s *terraform.State) error {
// 		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
// 		if clientErr != nil {
// 			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
// 		}

// 		params := aether-identity.GetCacheReserveParams{}
// 		output, err := client.GetCacheReserve(context.Background(), aether-identity.ZoneIdentifier(zoneID), params)
// 		if err != nil {
// 			return fmt.Errorf("unable to read Cache Reserve for zone %q: %w", zoneID, err)
// 		}

// 		// Default state for the Cache Reserve for any zone.
// 		var status, value = "disabled", cacheReserveDisabled

// 		if enable {
// 			status, value = "enabled", cacheReserveEnabled
// 		}
// 		if output.Value != value {
// 			return fmt.Errorf("expected Cache Reserve to be %q for zone: %s", status, zoneID)
// 		}

// 		return nil
// 	}
// }

// func testAccCheckAetherIdentityZoneCacheReserveDestroy(zoneID string) resource.TestCheckFunc {
// 	return func(s *terraform.State) error {
// 		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
// 		if clientErr != nil {
// 			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
// 		}

// 		params := aether-identity.GetCacheReserveParams{}
// 		output, err := client.GetCacheReserve(context.Background(), aether-identity.ZoneIdentifier(zoneID), params)
// 		if err != nil {
// 			return fmt.Errorf("unable to read Cache Reserve for zone %q: %w", zoneID, err)
// 		}

// 		// Ensure that the Cache Reserve support has been correctly
// 		// disabled for a given zone, which is also the default.
// 		if output.Value == cacheReserveEnabled {
// 			return fmt.Errorf("unable to disable Cache Reserve for zone: %s", zoneID)
// 		}

// 		return nil
// 	}
// }

// func testAccAetherIdentityZoneCacheReserveUpdate(t *testing.T, zoneID string, enable bool) {
// 	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
// 	if clientErr != nil {
// 		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
// 	}

// 	params := aether-identity.UpdateCacheReserveParams{
// 		Value: cacheReserveDisabled,
// 	}
// 	if enable {
// 		params.Value = cacheReserveEnabled
// 	}

// 	_, err := client.UpdateCacheReserve(context.Background(), aether-identity.ZoneIdentifier(zoneID), params)
// 	if err != nil {
// 		t.Errorf("unable to set Cache Reserve for zone %q: %s", zoneID, err)
// 	}
// }

func testAccAetherIdentityZoneCacheReserveConfig(zoneID, name, enable string) string {
	return acctest.LoadTestCase("zonecachereserveconfig.tf", zoneID, name, enable)
}
