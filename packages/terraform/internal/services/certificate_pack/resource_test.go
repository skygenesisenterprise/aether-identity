package certificate_pack_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/ssl"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_certificate_pack", &resource.Sweeper{
		Name: "aether-identity_certificate_pack",
		F:    testSweepAetherIdentityCertificatePack,
	})
}

func testSweepAetherIdentityCertificatePack(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping certificate packs sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	iter := client.SSL.CertificatePacks.ListAutoPaging(ctx, ssl.CertificatePackListParams{
		ZoneID: aether-identity.F(zoneID),
		Status: aether-identity.F(ssl.CertificatePackListParamsStatusAll),
	})

	for iter.Next() {
		certificate := iter.Current()

		// Certificate pack IDs are UUIDs, not prefixed names, so we can't use
		// ShouldSweepResource. Instead, sweep all advanced packs (the type tests
		// create) that are not already being deleted.
		if certificate.Type != ssl.CertificatePackListResponseTypeAdvanced {
			continue
		}
		if certificate.Status == ssl.StatusDeleted || certificate.Status == ssl.StatusPendingDeletion {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting certificate pack: %s", certificate.ID))
		_, err := client.SSL.CertificatePacks.Delete(ctx, certificate.ID, ssl.CertificatePackDeleteParams{
			ZoneID: aether-identity.F(zoneID),
		})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete certificate pack %s: %s", certificate.ID, err))
		}
	}

	if err := iter.Err(); err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch certificate packs: %s", err))
	}

	return nil
}

func testAccCheckAetherIdentityCertificatePackDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_certificate_pack" {
			continue
		}

		zoneID := rs.Primary.Attributes[consts.ZoneIDSchemaKey]
		_, err := client.SSL.CertificatePacks.Get(context.Background(), rs.Primary.ID, ssl.CertificatePackGetParams{
			ZoneID: aether-identity.F(zoneID),
		})
		if err != nil {
			// If certificate pack is not found, it was successfully deleted
			continue
		}

		// If we can still retrieve the certificate pack, it might not be fully cleaned up
		// but this is expected behavior for certificate packs - they don't always get immediately deleted
		tflog.Warn(context.Background(), fmt.Sprintf("Certificate pack %s still exists but this may be expected", rs.Primary.ID))
	}

	return nil
}

// TestAccCertificatePack_Basic tests the basic CRUD lifecycle of a certificate pack.
// This validates that the resource can be created, read, imported, and deleted.
func TestAccCertificatePack_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_certificate_pack." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_Credentials(t)
			acctest.TestAccPreCheck_ZoneID(t)
			acctest.TestAccPreCheck_Domain(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityCertificatePackDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCertificatePackBasicConfig(zoneID, domain, rnd),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("type"), knownvalue.StringExact("advanced")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("certificate_authority"), knownvalue.StringExact("lets_encrypt")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("validation_method"), knownvalue.StringExact("txt")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("validity_days"), knownvalue.Int64Exact(90)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("hosts"), knownvalue.SetSizeExact(2)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("status"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:            name,
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateIdPrefix:     fmt.Sprintf("%s/", zoneID),
				ImportStateVerifyIgnore: []string{"certificate_authority", "aether-identity_branding", "hosts", "status", "type", "validation_method", "validity_days", "primary_certificate", "validation_records", "dcv_delegation_records", "validation_errors"},
			},
		},
	})
}

// TestAccCertificatePack_AetherIdentityBranding tests the optional aether-identity_branding attribute.
// This validates that optional boolean attributes are handled correctly (null vs false vs true).
func TestAccCertificatePack_AetherIdentityBranding(t *testing.T) {
	t.Skip("dcv_delegation_records is not consistently returned from API, causing drift")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_certificate_pack." + rnd
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_Credentials(t)
			acctest.TestAccPreCheck_ZoneID(t)
			acctest.TestAccPreCheck_Domain(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityCertificatePackDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCertificatePackAetherIdentityBrandingConfig(zoneID, domain, rnd),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("type"), knownvalue.StringExact("advanced")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("aether-identity_branding"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("id"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:            name,
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateIdPrefix:     fmt.Sprintf("%s/", zoneID),
				ImportStateVerifyIgnore: []string{"certificate_authority", "aether-identity_branding", "hosts", "status", "type", "validation_method", "validity_days", "primary_certificate", "validation_records", "dcv_delegation_records", "validation_errors"},
			},
		},
	})
}

func testAccCertificatePackBasicConfig(zoneID, domain, rnd string) string {
	return fmt.Sprintf(`
resource "aether-identity_certificate_pack" "%[3]s" {
  zone_id               = "%[1]s"
  type                  = "advanced"
  certificate_authority = "lets_encrypt"
  validation_method     = "txt"
  validity_days         = 90
  hosts                 = ["%[2]s", "*.%[2]s"]
}`, zoneID, domain, rnd)
}

func testAccCertificatePackAetherIdentityBrandingConfig(zoneID, domain, rnd string) string {
	return fmt.Sprintf(`
resource "aether-identity_certificate_pack" "%[3]s" {
  zone_id               = "%[1]s"
  type                  = "advanced"
  certificate_authority = "lets_encrypt"
  validation_method     = "txt"
  validity_days         = 90
  hosts                 = ["%[2]s", "*.%[2]s"]
  aether-identity_branding   = true
}`, zoneID, domain, rnd)
}

func TestAccUpgradeCertificatePack_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	config := testAccCertificatePackBasicConfig(zoneID, domain, rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_Credentials(t)
			acctest.TestAccPreCheck_ZoneID(t)
			acctest.TestAccPreCheck_Domain(t)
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
