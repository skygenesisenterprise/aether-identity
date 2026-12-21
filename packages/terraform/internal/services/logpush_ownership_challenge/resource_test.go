package logpush_ownership_challenge_test

import (
	"context"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_logpush_ownership_challenge", &resource.Sweeper{
		Name: "aether-identity_logpush_ownership_challenge",
		F:    testSweepAetherIdentityLogpushOwnershipChallenges,
	})
}

func testSweepAetherIdentityLogpushOwnershipChallenges(r string) error {
	ctx := context.Background()
	// Logpush ownership challenges are read-only resources that don't create
	// persistent state that needs cleanup. They just generate ownership verification
	// tokens. No sweeping required.
	tflog.Info(ctx, "Logpush ownership challenges don't require sweeping (read-only resource)")
	return nil
}

func TestAccAetherIdentityLogpushOwnershipChallenge(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_logpush_ownership_challenge." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	destinationConf := `gs://cf-terraform-provider-acct-test/ownership_challenges`

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityLogpushOwnershipChallengeConfig(rnd, zoneID, destinationConf),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "destination_conf", destinationConf),
					resource.TestCheckResourceAttrSet(name, "filename"),
				),
			},
		},
	})
}

func testAetherIdentityLogpushOwnershipChallengeConfig(resourceID, zoneID, destinationConf string) string {
	return acctest.LoadTestCase("aether-identitylogpushownershipchallengeconfig.tf", resourceID, zoneID, destinationConf)
}

func TestAccUpgradeLogpushOwnershipChallenge_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	destinationConf := `gs://cf-terraform-provider-acct-test/ownership_challenges`

	config := testAetherIdentityLogpushOwnershipChallengeConfig(rnd, zoneID, destinationConf)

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
