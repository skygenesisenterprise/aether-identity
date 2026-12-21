package zero_trust_device_default_profile_local_domain_fallback_test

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
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

var (
	accountID = os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_device_default_profile_local_domain_fallback", &resource.Sweeper{
		Name: "aether-identity_zero_trust_device_default_profile_local_domain_fallback",
		F:    testSweepAetherIdentityZeroTrustDeviceDefaultProfileLocalDomainFallback,
	})
}

func testSweepAetherIdentityZeroTrustDeviceDefaultProfileLocalDomainFallback(r string) error {
	ctx := context.Background()
	// Device Default Profile Local Domain Fallback is an account-level fallback domain setting for the default device profile.
	// It's a singleton setting per account, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zero Trust Device Default Profile Local Domain Fallback doesn't require sweeping (account setting)")
	return nil
}

func TestAccAetherIdentityFallbackDomain_Basic(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_local_domain_fallback.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "example domain", "example.com", "1.0.0.1"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetPartial([]knownvalue.Check{
						knownvalue.ObjectPartial(map[string]knownvalue.Check{
							"description": knownvalue.StringExact("example domain"),
							"suffix":      knownvalue.StringExact("example.com"),
							"dns_server":  knownvalue.ListExact([]knownvalue.Check{knownvalue.StringExact("1.0.0.1")}),
						}),
					})),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "example domain", "example.com", "1.0.0.1"),
				PlanOnly: true,
			},
			{
				ResourceName:      name,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateId:     accountID,
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "example domain", "example.com", "1.0.0.1"),
				PlanOnly: true,
			},
		},
	})
}

func TestAccAetherIdentityFallbackDomain_DefaultPolicy(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_local_domain_fallback.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "second example domain", "example.net", "1.1.1.1"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetPartial([]knownvalue.Check{
						knownvalue.ObjectPartial(map[string]knownvalue.Check{
							"description": knownvalue.StringExact("second example domain"),
							"suffix":      knownvalue.StringExact("example.net"),
							"dns_server":  knownvalue.ListExact([]knownvalue.Check{knownvalue.StringExact("1.1.1.1")}),
						}),
					})),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "second example domain", "example.net", "1.1.1.1"),
				PlanOnly: true,
			},
			{
				ResourceName:      name,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateId:     accountID,
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "second example domain", "example.net", "1.1.1.1"),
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

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_local_domain_fallback.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDefaultFallbackDomain_MultipleDomains(rnd, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(4)),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_MultipleDomains(rnd, accountID),
				PlanOnly: true,
			},
			{
				ResourceName:      name,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateId:     accountID,
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_MultipleDomains(rnd, accountID),
				PlanOnly: true,
			},
			{
				Config: testAccAetherIdentityDefaultFallbackDomain_MultipleDomainsUpdated(rnd, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(3)),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_MultipleDomainsUpdated(rnd, accountID),
				PlanOnly: true,
			},
		},
	})
}

func testAccAetherIdentityDefaultFallbackDomain(rnd, accountID string, description string, suffix string, dns_server string) string {
	return acctest.LoadTestCase("defaultfallbackdomain.tf", rnd, accountID, description, suffix, dns_server)
}

func testAccAetherIdentityDefaultFallbackDomain_MultipleDomains(rnd, accountID string) string {
	return acctest.LoadTestCase("defaultfallbackdomain_multiple-domains.tf", rnd, accountID)
}

func testAccAetherIdentityDefaultFallbackDomain_MultipleDomainsUpdated(rnd, accountID string) string {
	return acctest.LoadTestCase("defaultfallbackdomain_multiple-domains_updated.tf", rnd, accountID)
}

func TestAccUpgradeZeroTrustDeviceDefaultProfileLocalDomainFallback_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccAetherIdentityDefaultFallbackDomain(rnd, accountID, "example domain", "example.com", "1.0.0.1")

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

func TestAccAetherIdentityFallbackDomain_MultipleDnsServers(t *testing.T) {
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_local_domain_fallback.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDefaultFallbackDomain_MultipleDnsServers(rnd, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetPartial([]knownvalue.Check{
						knownvalue.ObjectPartial(map[string]knownvalue.Check{
							"suffix":      knownvalue.StringExact("corp.example.com"),
							"description": knownvalue.StringExact("Corporate domain with multiple DNS servers"),
							"dns_server": knownvalue.ListExact([]knownvalue.Check{
								knownvalue.StringExact("10.0.0.1"),
								knownvalue.StringExact("10.0.0.2"),
								knownvalue.StringExact("10.0.0.3"),
							}),
						}),
					})),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_MultipleDnsServers(rnd, accountID),
				PlanOnly: true,
			},
			{
				ResourceName:      name,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateId:     accountID,
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_MultipleDnsServers(rnd, accountID),
				PlanOnly: true,
			},
		},
	})
}

func TestAccAetherIdentityFallbackDomain_UpdateDomainAttributes(t *testing.T) {
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_default_profile_local_domain_fallback.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityDefaultFallbackDomain_UpdateAttrs(rnd, accountID, "Initial description", "192.168.1.1"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetPartial([]knownvalue.Check{
						knownvalue.ObjectPartial(map[string]knownvalue.Check{
							"suffix":      knownvalue.StringExact("test.local"),
							"description": knownvalue.StringExact("Initial description"),
							"dns_server":  knownvalue.ListExact([]knownvalue.Check{knownvalue.StringExact("192.168.1.1")}),
						}),
					})),
				},
			},
			{
				Config: testAccAetherIdentityDefaultFallbackDomain_UpdateAttrs(rnd, accountID, "Updated description", "10.10.10.10"),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetSizeExact(1)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("domains"), knownvalue.SetPartial([]knownvalue.Check{
						knownvalue.ObjectPartial(map[string]knownvalue.Check{
							"suffix":      knownvalue.StringExact("test.local"),
							"description": knownvalue.StringExact("Updated description"),
							"dns_server":  knownvalue.ListExact([]knownvalue.Check{knownvalue.StringExact("10.10.10.10")}),
						}),
					})),
				},
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_UpdateAttrs(rnd, accountID, "Updated description", "10.10.10.10"),
				PlanOnly: true,
			},
			{
				ResourceName:      name,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateId:     accountID,
			},
			{
				Config:   testAccAetherIdentityDefaultFallbackDomain_UpdateAttrs(rnd, accountID, "Updated description", "10.10.10.10"),
				PlanOnly: true,
			},
		},
	})
}

func testAccAetherIdentityDefaultFallbackDomain_MultipleDnsServers(rnd, accountID string) string {
	return acctest.LoadTestCase("defaultfallbackdomain_multiple-dns-servers.tf", rnd, accountID)
}

func testAccAetherIdentityDefaultFallbackDomain_UpdateAttrs(rnd, accountID, description, dnsServer string) string {
	return acctest.LoadTestCase("defaultfallbackdomain_update-attrs.tf", rnd, accountID, description, dnsServer)
}
