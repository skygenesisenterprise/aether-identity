package zero_trust_device_default_profile_certificates_test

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
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_device_default_profile_certificates", &resource.Sweeper{
		Name: "aether-identity_zero_trust_device_default_profile_certificates",
		F:    testSweepAetherIdentityZeroTrustDeviceDefaultProfileCertificates,
	})
}

func testSweepAetherIdentityZeroTrustDeviceDefaultProfileCertificates(r string) error {
	ctx := context.Background()
	// Device Default Profile Certificates is a zone-level certificate setting for the default device profile.
	// It's a singleton setting per zone, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zero Trust Device Default Profile Certificates doesn't require sweeping (zone setting)")
	return nil
}

func TestAccAetherIdentityDeviceDefaultProfileCertificates_Create(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_certificates.%s", rnd)
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAetherIdentityDevicePolicyCertificates(rnd, zoneID, true),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(name, "enabled", "true"),
				),
			},
		},
	})
}

func testAetherIdentityDevicePolicyCertificates(rnd, zoneID string, enable bool) string {
	return fmt.Sprintf(`
resource "aether-identity_zero_trust_device_default_profile_certificates" "%[1]s" {
	zone_id = "%[2]s"
	enabled = %[3]t
}
`, rnd, zoneID, enable)
}

func TestAccUpgradeZeroTrustDeviceDefaultProfileCertificates_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	config := testAetherIdentityDevicePolicyCertificates(rnd, zoneID, true)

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
