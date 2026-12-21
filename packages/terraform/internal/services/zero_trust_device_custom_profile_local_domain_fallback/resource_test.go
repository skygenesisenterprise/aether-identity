package zero_trust_device_custom_profile_local_domain_fallback_test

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
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
	"golang.org/x/exp/rand"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_device_custom_profile_local_domain_fallback", &resource.Sweeper{
		Name: "aether-identity_zero_trust_device_custom_profile_local_domain_fallback",
		F:    testSweepAetherIdentityZeroTrustDeviceCustomProfileLocalDomainFallback,
	})
}

func testSweepAetherIdentityZeroTrustDeviceCustomProfileLocalDomainFallback(r string) error {
	ctx := context.Background()
	// Custom Profile Local Domain Fallback is a configuration setting tied to custom device profiles.
	// It's managed as part of the custom profile lifecycle.
	// The custom profile sweeper will handle cleanup.
	tflog.Info(ctx, "Zero Trust Device Custom Profile Local Domain Fallback doesn't require sweeping (custom profile configuration)")
	return nil
}

func TestAccAetherIdentityFallbackDomain_CustomWithAttachedPolicy(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_custom_profile_local_domain_fallback.%s", rnd)

	randomPrecedence := rand.Intn(10)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityFallbackDomain(rnd, accountID, "third example domain", "example.net", "1.1.1.1", randomPrecedence),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.ListSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains").AtSliceIndex(0).AtMapKey("description"), knownvalue.StringExact("third example domain")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains").AtSliceIndex(0).AtMapKey("suffix"), knownvalue.StringExact("example.net")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains").AtSliceIndex(0).AtMapKey("dns_server").AtSliceIndex(0), knownvalue.StringExact("1.1.1.1")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("policy_id"), knownvalue.NotNull()),
				},
			},
			{
				Config:   testAccAetherIdentityFallbackDomain(rnd, accountID, "third example domain", "example.net", "1.1.1.1", randomPrecedence),
				PlanOnly: true,
			},
			{
				ResourceName:        name,
				ImportState:         true,
				ImportStateVerify:   true,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
			},
			{
				Config:   testAccAetherIdentityFallbackDomain(rnd, accountID, "third example domain", "example.net", "1.1.1.1", randomPrecedence),
				PlanOnly: true,
			},
		},
	})
}

func TestAccAetherIdentityFallbackDomain_MultipleDomains(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_custom_profile_local_domain_fallback.%s", rnd)
	randomPrecedence := rand.Intn(30)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityFallbackDomain_MultipleDomains(rnd, accountID, randomPrecedence),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.ListSizeExact(4)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("policy_id"), knownvalue.NotNull()),
				},
			},
			{
				Config:   testAccAetherIdentityFallbackDomain_MultipleDomains(rnd, accountID, randomPrecedence),
				PlanOnly: true,
			},
			{
				ResourceName:        name,
				ImportState:         true,
				ImportStateVerify:   true,
				ImportStateIdPrefix: fmt.Sprintf("%s/", accountID),
			},
			{
				Config:   testAccAetherIdentityFallbackDomain_MultipleDomains(rnd, accountID, randomPrecedence),
				PlanOnly: true,
			},
			{
				Config: testAccAetherIdentityFallbackDomain_MultipleDomainsUpdated(rnd, accountID, randomPrecedence),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.ListSizeExact(3)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("policy_id"), knownvalue.NotNull()),
				},
			},
			{
				Config:   testAccAetherIdentityFallbackDomain_MultipleDomainsUpdated(rnd, accountID, randomPrecedence),
				PlanOnly: true,
			},
		},
	})
}

func testAccAetherIdentityFallbackDomain(rnd, accountID, description string, suffix string, dns_server string, precedence int) string {
	return acctest.LoadTestCase("fallbackdomain.tf", rnd, accountID, description, suffix, dns_server, precedence)
}

func testAccAetherIdentityFallbackDomain_MultipleDomains(rnd, accountID string, precedence int) string {
	return acctest.LoadTestCase("fallbackdomain_multiple-domains.tf", rnd, accountID, precedence)
}
func testAccAetherIdentityFallbackDomain_MultipleDomainsUpdated(rnd, accountID string, precedence int) string {
	return acctest.LoadTestCase("fallbackdomain_multiple-domains_updated.tf", rnd, accountID, precedence)
}
