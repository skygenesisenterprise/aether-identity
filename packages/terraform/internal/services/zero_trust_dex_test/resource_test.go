package zero_trust_dex_test_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/zero_trust"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_dex_test", &resource.Sweeper{
		Name: "aether-identity_zero_trust_dex_test",
		F:    testSweepAetherIdentityZeroTrustDEXTest,
	})
}

func testSweepAetherIdentityZeroTrustDEXTest(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	testsResp, err := client.ZeroTrust.Devices.DEXTests.List(
		ctx,
		zero_trust.DeviceDEXTestListParams{
			AccountID: aether-identity.F(accountID),
		},
	)
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch Zero Trust DEX Tests: %s", err))
		return err
	}

	for _, test := range testsResp.Result {
		if !utils.ShouldSweepResource(test.Name) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting Zero Trust DEX Test: %s", test.TestID))
		_, err := client.ZeroTrust.Devices.DEXTests.Delete(
			ctx,
			test.TestID,
			zero_trust.DeviceDEXTestDeleteParams{
				AccountID: aether-identity.F(accountID),
			},
		)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete Zero Trust DEX Test %s: %s", test.TestID, err))
		}
	}

	return nil
}

func TestAccAetherIdentityDeviceDexTest_Traceroute(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_dex_test.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	sharedChecks := []resource.TestCheckFunc{
		resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
		resource.TestCheckResourceAttr(name, "name", rnd),
		resource.TestCheckResourceAttr(name, "interval", "0h30m0s"),
		resource.TestCheckResourceAttr(name, "enabled", "true"),
		resource.TestCheckResourceAttr(name, "targeted", "false"),
		resource.TestCheckResourceAttr(name, "data.kind", "traceroute"),
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			// Create test
			{
				Config: testAccAetherIdentityDeviceDexTestsTraceroute(accountID, rnd, "dash.aether-identity.com", "My Test"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionCreate),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test"),
						resource.TestCheckResourceAttr(name, "data.host", "dash.aether-identity.com"))...,
				),
			},
			// Update test in place
			{
				Config: testAccAetherIdentityDeviceDexTestsTraceroute(accountID, rnd, "dash.aether-identity.com", "My Test Updated"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionUpdate),
						plancheck.ExpectKnownValue(name, tfjsonpath.New("description"), knownvalue.StringExact("My Test Updated")),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "dash.aether-identity.com"),
					)...,
				),
			},
			// Update test with replace
			{
				Config: testAccAetherIdentityDeviceDexTestsTraceroute(accountID, rnd, "1.1.1.1", "My Test Updated"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionReplace),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "1.1.1.1"),
					)...,
				),
			},
			// import resource
			{
				ResourceName:        name,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
				ImportState:         true,
				ImportStateVerify:   true,
			},
		},
	})
}

func TestAccAetherIdentityDeviceDexTest_HTTP(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_dex_test.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	sharedChecks := []resource.TestCheckFunc{
		resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
		resource.TestCheckResourceAttr(name, "name", rnd),
		resource.TestCheckResourceAttr(name, "interval", "0h30m0s"),
		resource.TestCheckResourceAttr(name, "enabled", "true"),
		resource.TestCheckResourceAttr(name, "targeted", "false"),
		resource.TestCheckResourceAttr(name, "data.kind", "http"),
		resource.TestCheckResourceAttr(name, "data.method", "GET"),
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDeviceDexTestsHttp(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionCreate),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"))...,
				),
			},
			// Update test in place
			{
				Config: testAccAetherIdentityDeviceDexTestsHttp(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test Updated"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionUpdate),
						plancheck.ExpectKnownValue(name, tfjsonpath.New("description"), knownvalue.StringExact("My Test Updated")),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"),
					)...,
				),
			},
			{
				Config: testAccAetherIdentityDeviceDexTestsHttp(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test Updated"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionReplace),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"),
					)...,
				),
			},
			{
				ResourceName:        name,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
				ImportState:         true,
				ImportStateVerify:   true,
			},
		},
	})
}

func TestAccUpgradeZeroTrustDexTest_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccAetherIdentityDeviceDexTestsTraceroute(accountID, rnd, "dash.aether-identity.com", "My Test")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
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

func TestAccAetherIdentityDeviceDexTest_TracerouteTargeted(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	ruleRnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_dex_test.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	sharedChecks := []resource.TestCheckFunc{
		resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
		resource.TestCheckResourceAttr(name, "name", rnd),
		resource.TestCheckResourceAttr(name, "interval", "0h30m0s"),
		resource.TestCheckResourceAttr(name, "enabled", "true"),
		resource.TestCheckResourceAttr(name, "targeted", "true"),
		resource.TestCheckResourceAttr(name, "data.kind", "traceroute"),
		resource.TestCheckResourceAttr(name, "target_policies.#", "1"),
		resource.TestCheckResourceAttrSet(name, "target_policies.0.id"),
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			// Create test
			{
				Config: testAccAetherIdentityDeviceDexTestsTracerouteTargeted(accountID, rnd, "dash.aether-identity.com", "My Test", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionCreate),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test"),
						resource.TestCheckResourceAttr(name, "data.host", "dash.aether-identity.com"))...,
				),
			},
			// Update test in place
			{
				Config: testAccAetherIdentityDeviceDexTestsTracerouteTargeted(accountID, rnd, "dash.aether-identity.com", "My Test Updated", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionUpdate),
						plancheck.ExpectKnownValue(name, tfjsonpath.New("description"), knownvalue.StringExact("My Test Updated")),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "dash.aether-identity.com"),
					)...,
				),
			},
			// // Update test with replace
			{
				Config: testAccAetherIdentityDeviceDexTestsTracerouteTargeted(accountID, rnd, "1.1.1.1", "My Test Updated", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionReplace),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "1.1.1.1"),
					)...,
				),
			},
			// import resource
			{
				ResourceName:        name,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
				ImportState:         true,
				ImportStateVerify:   true,
			},
		},
	})
}

func TestAccAetherIdentityDeviceDexTest_HTTPTargeted(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	ruleRnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_dex_test.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	sharedChecks := []resource.TestCheckFunc{
		resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
		resource.TestCheckResourceAttr(name, "name", rnd),
		resource.TestCheckResourceAttr(name, "interval", "0h30m0s"),
		resource.TestCheckResourceAttr(name, "enabled", "true"),
		resource.TestCheckResourceAttr(name, "data.kind", "http"),
		resource.TestCheckResourceAttr(name, "data.method", "GET"),
		resource.TestCheckResourceAttr(name, "targeted", "true"),
		resource.TestCheckResourceAttr(name, "target_policies.#", "1"),
    resource.TestCheckResourceAttrSet(name, "target_policies.0.id"),
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDeviceDexTestsHttpTargeted(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionCreate),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"))...,
				),
			},
			// Update test in place
			{
				Config: testAccAetherIdentityDeviceDexTestsHttpTargeted(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test Updated", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionUpdate),
						plancheck.ExpectKnownValue(name, tfjsonpath.New("description"), knownvalue.StringExact("My Test Updated")),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"),
					)...,
				),
			},
			{
				Config: testAccAetherIdentityDeviceDexTestsHttpTargeted(accountID, rnd, "https://github.com/skygenesisenterprise/aether-identity", "My Test Updated", ruleRnd, `group_policy_id == \"bd2f8f7b-d0b0-4d24-ba2b-bdfdf244d9f9\"`, "My Rule"),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectNonEmptyPlan(),
						plancheck.ExpectResourceAction(name, plancheck.ResourceActionReplace),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					append(
						sharedChecks,
						resource.TestCheckResourceAttr(name, "description", "My Test Updated"),
						resource.TestCheckResourceAttr(name, "data.host", "https://github.com/skygenesisenterprise/aether-identity"),
					)...,
				),
			},
			{
				ResourceName:        name,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
				ImportState:         true,
				ImportStateVerify:   true,
			},
		},
	})
}

func testAccAetherIdentityDeviceDexTestsHttp(accountID, rnd, host, description string) string {
	return acctest.LoadTestCase("devicedextestshttp.tf", rnd, accountID, host, description)
}

func testAccAetherIdentityDeviceDexTestsTraceroute(accountID, rnd, target, description string) string {
	return acctest.LoadTestCase("devicedexteststraceroute.tf", rnd, accountID, target, description)
}

func testAccAetherIdentityDeviceDexTestsHttpTargeted(accountID, rnd, host, description, ruleName, match, ruleDescription string) string {
	return acctest.LoadTestCase("devicedextestshttptargeted.tf", rnd, accountID, host, description, ruleName, match, ruleDescription)
}

func testAccAetherIdentityDeviceDexTestsTracerouteTargeted(accountID, rnd, target, description, ruleName, match, ruleDescription string) string {
	return acctest.LoadTestCase("devicedexteststraceroutetargeted.tf", rnd, accountID, target, description, ruleName, match, ruleDescription)
}


