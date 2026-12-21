package user_agent_blocking_rule_test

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
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_user_agent_blocking_rule", &resource.Sweeper{
		Name: "aether-identity_user_agent_blocking_rule",
		F:    testSweepAetherIdentityUserAgentBlockingRules,
	})
}

func testSweepAetherIdentityUserAgentBlockingRules(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client()
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping user agent blocking rules sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	rulesResp, err := client.ListUserAgentRules(ctx, zoneID, 1)
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch user agent blocking rules: %s", err))
		return fmt.Errorf("failed to fetch user agent blocking rules: %w", err)
	}

	if len(rulesResp.Result) == 0 {
		tflog.Info(ctx, "No user agent blocking rules to sweep")
		return nil
	}

	for _, rule := range rulesResp.Result {
		// Use standard filtering helper on the description field
		if !utils.ShouldSweepResource(rule.Description) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting user agent blocking rule: %s (zone: %s)", rule.ID, zoneID))
		_, err := client.DeleteUserAgentRule(ctx, zoneID, rule.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete user agent blocking rule %s: %s", rule.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted user agent blocking rule: %s", rule.ID))
	}

	return nil
}

func TestAccAetherIdentityUserAgentBlockingRule_Basic(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the UA
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_user_agent_blocking_rule.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityUserAgentBlockingRule(rnd, zoneID, "js_challenge"),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "mode", "js_challenge"),
					resource.TestCheckResourceAttr(name, "paused", "false"),
					resource.TestCheckResourceAttr(name, "description", "My description"),
					resource.TestCheckResourceAttr(name, "configuration.0.target", "ua"),
					resource.TestCheckResourceAttr(name, "configuration.0.value", "Mozilla"),
				),
			},
			// {
			// 	ResourceName:        name,
			// 	ImportStateIdPrefix: fmt.Sprintf("%s/", zoneID),
			// 	ImportState:         true,
			// 	ImportStateVerify:   true,
			// },
		},
		CheckDestroy: testAccCheckAetherIdentityUserAgentBlockingRulesDestroy,
	})
}

func testAccAetherIdentityUserAgentBlockingRule(rnd, zoneID, mode string) string {
	return acctest.LoadTestCase("useragentblockingrule.tf", rnd, zoneID, mode)
}

func testAccCheckAetherIdentityUserAgentBlockingRulesDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_user_agent_blocking_rule" {
			continue
		}

		_, err := client.UserAgentRule(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err == nil {
			return fmt.Errorf("User Agent Blocking Rule still exists")
		}
	}

	return nil
}

func TestAccUpgradeUserAgentBlockingRule_FromPublishedV5(t *testing.T) {
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()

	config := testAccAetherIdentityUserAgentBlockingRule(rnd, zoneID, "js_challenge")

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
