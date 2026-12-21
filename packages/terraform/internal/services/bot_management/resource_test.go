package bot_management_test

import (
	"context"
	"os"
	"regexp"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_bot_management", &resource.Sweeper{
		Name: "aether-identity_bot_management",
		F:    testSweepAetherIdentityBotManagement,
	})
}

func testSweepAetherIdentityBotManagement(r string) error {
	ctx := context.Background()
	// Bot Management is a zone-level configuration for bot detection settings.
	// It's a singleton configuration per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Bot Management doesn't require sweeping (zone settings)")
	return nil
}

func TestAccAetherIdentityBotManagement_SBFM(t *testing.T) {
	t.Skip("needs SBFM entitlements to run")
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ALT_ZONE_ID")

	sbfmConfig := aether-identity.BotManagement{
		EnableJS:                     aether-identity.BoolPtr(true),
		SBFMDefinitelyAutomated:      aether-identity.StringPtr("managed_challenge"),
		SBFMLikelyAutomated:          aether-identity.StringPtr("block"),
		SBFMVerifiedBots:             aether-identity.StringPtr("allow"),
		SBFMStaticResourceProtection: aether-identity.BoolPtr(false),
		OptimizeWordpress:            aether-identity.BoolPtr(true),
	}

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementSBFM(rnd, zoneID, sbfmConfig),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_definitely_automated"), knownvalue.StringExact("managed_challenge")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_likely_automated"), knownvalue.StringExact("block")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_verified_bots"), knownvalue.StringExact("allow")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_static_resource_protection"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("optimize_wordpress"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Unentitled(t *testing.T) {
	t.Skip("Test expects entitlement error but test zone entitlements allow the configuration")

	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	bmEntConfig := aether-identity.BotManagement{
		EnableJS:             aether-identity.BoolPtr(true),
		SuppressSessionScore: aether-identity.BoolPtr(false),
		AutoUpdateModel:      aether-identity.BoolPtr(false),
	}

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config:      testAetherIdentityBotManagementEntSubscription(rnd, zoneID, bmEntConfig),
				ExpectError: regexp.MustCompile("zone not entitled to disable"),
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_EnableJS(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementEnableJS(rnd, zoneID, false),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(false)),
				},
			},
			{
				Config: testAetherIdentityBotManagementEnableJS(rnd, zoneID, true),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateVerifyIgnore: []string{
					"ai_bots_protection",
					"crawler_protection",
					"stale_zone_configuration",
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_SuppressSessionScore(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementSuppressSessionScore(rnd, zoneID, false),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("suppress_session_score"), knownvalue.Bool(false)),
				},
			},
			{
				Config: testAetherIdentityBotManagementSuppressSessionScore(rnd, zoneID, true),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("suppress_session_score"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateVerifyIgnore: []string{
					"ai_bots_protection",
					"crawler_protection",
					"stale_zone_configuration",
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_AutoUpdateModel_Unentitled(t *testing.T) {
	t.Skip("needs SBFM entitlements to run")
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ALT_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config:      testAetherIdentityBotManagementAutoUpdateModel(rnd, zoneID, false),
				ExpectError: regexp.MustCompile("zone not entitled to disable"),
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_AIBotsProtection(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementAIBotsProtection(rnd, zoneID, "block"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("ai_bots_protection"), knownvalue.StringExact("block")),
				},
			},
			{
				Config: testAetherIdentityBotManagementAIBotsProtection(rnd, zoneID, "disabled"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("ai_bots_protection"), knownvalue.StringExact("disabled")),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_StateConsistency(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementStateConsistency(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
				},
			},
			{
				Config: testAetherIdentityBotManagementStateConsistency(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateVerifyIgnore: []string{
					"ai_bots_protection",
					"crawler_protection",
					"stale_zone_configuration",
					"fight_mode",
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_FieldPermutations_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementBasicPermutation(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("suppress_session_score"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("ai_bots_protection"), knownvalue.StringExact("block")),
				},
			},
			{
				Config: testAetherIdentityBotManagementUpdatedPermutation(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("suppress_session_score"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("ai_bots_protection"), knownvalue.StringExact("disabled")),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_FieldPermutations_SBFM(t *testing.T) {
	t.Skip("needs SBFM entitlements to run")
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementSBFMPermutation1(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_definitely_automated"), knownvalue.StringExact("block")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_likely_automated"), knownvalue.StringExact("managed_challenge")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_verified_bots"), knownvalue.StringExact("allow")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_static_resource_protection"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAetherIdentityBotManagementSBFMPermutation2(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_definitely_automated"), knownvalue.StringExact("managed_challenge")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_likely_automated"), knownvalue.StringExact("allow")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_verified_bots"), knownvalue.StringExact("allow")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_static_resource_protection"), knownvalue.Bool(false)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_SuppressSessionScore_Issue5519(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_LifecycleIgnoreChanges(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519Lifecycle(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519Lifecycle(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_MinimalConfig(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementMinimalConfig(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
				},
			},
			{
				Config: testAetherIdentityBotManagementMinimalConfig(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_ExistingResourceDrift(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519ExistingResourceConfig(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("ai_bots_protection"), knownvalue.StringExact("block")),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519ExistingResourceConfig(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_PlanMismatch(t *testing.T) {
	t.Skip("needs SBFM entitlements to run")
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ALT_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519PlanMismatch(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_definitely_automated"), knownvalue.StringExact("block")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("sbfm_verified_bots"), knownvalue.StringExact("allow")),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519PlanMismatch(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_AutoUpdateModelNull(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519AutoUpdate(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519AutoUpdate(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_NullFieldDrift(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519NullFields(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519NullFields(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_Issue5519_REPRODUCED(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementIssue5519Reproduce(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
				},
			},
			{
				Config: testAetherIdentityBotManagementIssue5519Reproduce(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_ComputedFields(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementComputedFields(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("using_latest_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("is_robots_txt_managed"), knownvalue.Bool(false)),
				},
			},
			{
				Config: testAetherIdentityBotManagementComputedFields(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_AutoUpdateModelStateConsistency(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementAutoUpdateModelStateConsistency(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
				},
			},
			{
				Config: testAetherIdentityBotManagementAutoUpdateModelStateConsistency(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateVerifyIgnore: []string{
					"ai_bots_protection",
					"crawler_protection",
					"stale_zone_configuration",
					"fight_mode",
				},
			},
		},
	})
}

func TestAccAetherIdentityBotManagement_EnableJSAutoUpdateSuppression(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_bot_management." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityBotManagementEnableJSAutoUpdateSupression(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("enable_js"), knownvalue.Bool(false)),
				},
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectResourceAction(resourceName, plancheck.ResourceActionCreate),
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("enable_js"),
							knownvalue.Bool(false),
						),
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("auto_update_model"),
							knownvalue.Bool(true),
						),
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("suppress_session_score"),
							knownvalue.Bool(false),
						),
					},
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateVerifyIgnore: []string{
					"ai_bots_protection",
					"ai_training",
					"crawler_protection",
					"stale_zone_configuration",
				},
			},
		},
	})
}

func testAetherIdentityBotManagementAIBotsProtection(resourceName, zoneID string, aiBotsProtection string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementaibotsprotection.tf", resourceName, zoneID, aiBotsProtection)
}

func testAetherIdentityBotManagementStateConsistency(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementstateconsistency.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementAutoUpdateModelStateConsistency(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementautoupdatemodelstateconsistency.tf", resourceName, zoneID)
}

func TestAccAetherIdentityBotManagement_AutoUpdateModelStateConsistency_UserZone(t *testing.T) {
	// Test against zones with different entitlement levels:
	// - AETHERIDENTITY_ZONE_ID: Entitled zone that returns all fields in API responses
	// - AETHERIDENTITY_ALT_ZONE_ID: Non-entitled zone that omits certain fields from API responses
	testCases := []struct {
		name   string
		zoneID string
	}{
		{"StandardZone", os.Getenv("AETHERIDENTITY_ZONE_ID")},
		{"AltZone", os.Getenv("AETHERIDENTITY_ALT_ZONE_ID")},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			if tc.name == "AltZone" {
				t.Skip("Skipping: AltZone does not have bot management write permissions in the test account")
			}
			rnd := utils.GenerateRandomResourceName()
			resourceName := "aether-identity_bot_management." + rnd

			resource.Test(t, resource.TestCase{
				PreCheck:                 func() { acctest.TestAccPreCheck(t) },
				ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
				Steps: []resource.TestStep{
					{
						Config: testAetherIdentityBotManagementAutoUpdateModelStateConsistencyUserZone(rnd, tc.zoneID),
						ConfigStateChecks: []statecheck.StateCheck{
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(tc.zoneID)),
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
						},
					},
					{
						Config: testAetherIdentityBotManagementAutoUpdateModelStateConsistencyUserZone(rnd, tc.zoneID),
						ConfigPlanChecks: resource.ConfigPlanChecks{
							PreApply: []plancheck.PlanCheck{
								plancheck.ExpectEmptyPlan(),
							},
						},
						ConfigStateChecks: []statecheck.StateCheck{
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("auto_update_model"), knownvalue.Bool(true)),
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
						},
					},
				},
			})
		})
	}
}

func testAetherIdentityBotManagementAutoUpdateModelStateConsistencyUserZone(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementautoupdatemodelstateconsistencyuserzone.tf", resourceName, zoneID)
}

func TestAccAetherIdentityBotManagement_FightModeStateConsistency(t *testing.T) {
	// Test against zones with different entitlement levels:
	// - AETHERIDENTITY_ZONE_ID: Entitled zone that returns all fields in API responses
	// - AETHERIDENTITY_ALT_ZONE_ID: Non-entitled zone that omits certain fields from API responses
	testCases := []struct {
		name   string
		zoneID string
	}{
		{"StandardZone", os.Getenv("AETHERIDENTITY_ZONE_ID")},
		{"AltZone", os.Getenv("AETHERIDENTITY_ALT_ZONE_ID")},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			if tc.name == "AltZone" {
				t.Skip("Skipping: AltZone does not have bot management write permissions in the test account")
			}
			rnd := utils.GenerateRandomResourceName()
			resourceName := "aether-identity_bot_management." + rnd

			resource.Test(t, resource.TestCase{
				PreCheck:                 func() { acctest.TestAccPreCheck(t) },
				ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
				Steps: []resource.TestStep{
					{
						Config: testAetherIdentityBotManagementFightModeStateConsistency(rnd, tc.zoneID),
						ConfigStateChecks: []statecheck.StateCheck{
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(tc.zoneID)),
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
						},
					},
					{
						Config: testAetherIdentityBotManagementFightModeStateConsistency(rnd, tc.zoneID),
						ConfigPlanChecks: resource.ConfigPlanChecks{
							PreApply: []plancheck.PlanCheck{
								plancheck.ExpectEmptyPlan(),
							},
						},
						ConfigStateChecks: []statecheck.StateCheck{
							statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fight_mode"), knownvalue.Bool(false)),
						},
					},
				},
			})
		})
	}
}

func testAetherIdentityBotManagementFightModeStateConsistency(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementfightmodeconsistency.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementBasicPermutation(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementbasicpermutation.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementUpdatedPermutation(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementupdatedpermutation.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementSBFMPermutation1(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementsbfmpermutation1.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementSBFMPermutation2(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementsbfmpermutation2.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementComputedFields(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementcomputedfields.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519Lifecycle(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519lifecycle.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementMinimalConfig(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementminimal.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519ExistingResourceConfig(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519existing.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519Exact(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519exact.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519PlanMismatch(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519planmismatch.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519AutoUpdate(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519autoupdate.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519NullFields(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519nullfields.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementIssue5519Reproduce(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementissue5519reproduce.tf", resourceName, zoneID)
}

func testAetherIdentityBotManagementSBFM(resourceName, rnd string, bm aether-identity.BotManagement) string {
	return acctest.LoadTestCase("aether-identitybotmanagementsbfm.tf", resourceName, rnd,
		*bm.EnableJS, *bm.SBFMDefinitelyAutomated,
		*bm.SBFMLikelyAutomated, *bm.SBFMVerifiedBots,
		*bm.SBFMStaticResourceProtection, *bm.OptimizeWordpress)
}

func testAetherIdentityBotManagementEntSubscription(resourceName, zoneID string, bm aether-identity.BotManagement) string {
	return acctest.LoadTestCase("aether-identitybotmanagemententsubscription.tf", resourceName, zoneID, *bm.EnableJS, *bm.SuppressSessionScore, false)
}

func testAetherIdentityBotManagementEnableJS(resourceName, zoneID string, enableJS bool) string {
	return acctest.LoadTestCase("aether-identitybotmanagementenablejs.tf", resourceName, zoneID, enableJS)
}

func testAetherIdentityBotManagementSuppressSessionScore(resourceName, zoneID string, suppressSessionScore bool) string {
	return acctest.LoadTestCase("aether-identitybotmanagementsuppresssessionscore.tf", resourceName, zoneID, suppressSessionScore)
}

func testAetherIdentityBotManagementAutoUpdateModel(resourceName, zoneID string, autoUpdateModel bool) string {
	return acctest.LoadTestCase("aether-identitybotmanagementautoupdatemodel.tf", resourceName, zoneID, autoUpdateModel)
}

func testAetherIdentityBotManagementEnableJSAutoUpdateSupression(resourceName, zoneID string) string {
	return acctest.LoadTestCase("aether-identitybotmanagementenablejsautoupdatesupression.tf", resourceName, zoneID)
}

func TestAccUpgradeBotManagement_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	config := testAetherIdentityBotManagementEnableJS(rnd, zoneID, false)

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
