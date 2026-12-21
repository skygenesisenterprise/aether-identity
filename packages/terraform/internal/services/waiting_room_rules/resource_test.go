package waiting_room_rules_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	aether-identity "github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_waiting_room_rules", &resource.Sweeper{
		Name: "aether-identity_waiting_room_rules",
		F:    testSweepAetherIdentityWaitingRoomRules,
	})
}

func testSweepAetherIdentityWaitingRoomRules(r string) error {
	ctx := context.Background()
	// Waiting Room Rules is a waiting room-level configuration.
	// Rules are tied to waiting rooms, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Waiting Room Rules doesn't require sweeping (waiting room configuration)")
	return nil
}

func TestAccAetherIdentityWaitingRoomRules_Basic(t *testing.T) {
	t.Parallel()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	rnd := utils.GenerateRandomResourceName()
	waitingRoomName := fmt.Sprintf("waiting_room_%s", rnd)
	name := fmt.Sprintf("aether-identity_waiting_room_rules.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityWaitingRoomRulesDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityWaitingRoomRules(rnd, zoneID, domain, waitingRoomName),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttrSet(name, "waiting_room_id"),

					resource.TestCheckResourceAttr(name, "rules.0.description", "ip bypass"),
					resource.TestCheckResourceAttr(name, "rules.0.expression", "ip.src in {192.0.2.1}"),
					resource.TestCheckResourceAttr(name, "rules.0.action", "bypass_waiting_room"),
					resource.TestCheckResourceAttr(name, "rules.0.enabled", "true"),

					resource.TestCheckResourceAttr(name, "rules.1.description", "query string bypass"),
					resource.TestCheckResourceAttr(name, "rules.1.expression", "http.request.uri.query contains \"bypass=true\""),
					resource.TestCheckResourceAttr(name, "rules.1.action", "bypass_waiting_room"),
					resource.TestCheckResourceAttr(name, "rules.1.enabled", "false"),
				),
			},
		},
	})
}

func testAccCheckAetherIdentityWaitingRoomRulesDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_waiting_room_rules" {
			continue
		}

		waitingRoomRules, err := client.ListWaitingRoomRules(context.Background(), aether-identity.ZoneIdentifier(rs.Primary.Attributes[consts.ZoneIDSchemaKey]), aether-identity.ListWaitingRoomRuleParams{
			WaitingRoomID: rs.Primary.Attributes["waiting_room_id"],
		})
		if err == nil {
			return fmt.Errorf("error reading waiting room rules")
		}
		// when no rules exist, an empty list is returned
		if len(waitingRoomRules) != 0 {
			return fmt.Errorf("waiting room rules still exists")
		}
	}

	return nil
}

func testAccAetherIdentityWaitingRoomRules(resourceName, zoneID, domain, waitingRoomName string) string {
	return acctest.LoadTestCase("waitingroomrules.tf", resourceName, zoneID, domain, waitingRoomName)
}

func TestAccUpgradeWaitingRoomRules_FromPublishedV5(t *testing.T) {
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	rnd := utils.GenerateRandomResourceName()
	waitingRoomName := fmt.Sprintf("waiting_room_%s", rnd)

	config := testAccAetherIdentityWaitingRoomRules(rnd, zoneID, domain, waitingRoomName)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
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
