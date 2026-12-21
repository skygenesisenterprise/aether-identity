package client_certificate_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/client_certificates"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func init() {
	resource.AddTestSweepers("aether-identity_client_certificate", &resource.Sweeper{
		Name: "aether-identity_client_certificate",
		F:    testSweepAetherIdentityClientCertificates,
	})
}

func testSweepAetherIdentityClientCertificates(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	if zoneID == "" {
		tflog.Info(ctx, "AETHERIDENTITY_ZONE_ID not set, skipping client certificate sweep")
		return nil
	}

	certs, err := client.ClientCertificates.List(ctx, client_certificates.ClientCertificateListParams{
		ZoneID: aether-identity.F(zoneID),
		Status: aether-identity.F(client_certificates.ClientCertificateListParamsStatusActive),
	})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to list client certificates: %s", err))
		return nil
	}

	for _, cert := range certs.Result {
		tflog.Info(ctx, fmt.Sprintf("Revoking client certificate: %s", cert.ID))
		_, err := client.ClientCertificates.Delete(ctx, cert.ID, client_certificates.ClientCertificateDeleteParams{
			ZoneID: aether-identity.F(zoneID),
		})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to revoke client certificate %s: %s", cert.ID, err))
		}
	}

	return nil
}

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func TestAccAetherIdentityClientCertificate_FullLifecycle(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_client_certificate.%s", rnd)
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	csr, err := generateCSR(domain)
	if err != nil {
		t.Fatalf("failed to generate CSR: %v", err)
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_Domain(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityClientCertificateDestroy,
		Steps: []resource.TestStep{
			// Create and Read
			{
				Config: testAccAetherIdentityClientCertificateConfig(rnd, zoneID, csr, 3650),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("validity_days"), knownvalue.Int64Exact(3650)),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("status"), knownvalue.StringExact("active")),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("serial_number"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("issued_on"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("fingerprint_sha256"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(name, tfjsonpath.New("common_name"), knownvalue.StringExact(domain)),
				},
			},
			// Re-apply same config to verify no drift
			{
				Config: testAccAetherIdentityClientCertificateConfig(rnd, zoneID, csr, 3650),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
			// Import
			{
				ResourceName:            name,
				ImportState:             true,
				ImportStateIdFunc:       testAccAetherIdentityClientCertificateImportStateIdFunc(name),
				ImportStateVerify:       true,
				ImportStateVerifyIgnore: []string{"reactivate"},
			},
		},
	})
}

func testAccCheckAetherIdentityClientCertificateDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_client_certificate" {
			continue
		}

		zoneID := rs.Primary.Attributes["zone_id"]
		certID := rs.Primary.ID

		cert, err := client.ClientCertificates.Get(
			context.Background(),
			certID,
			client_certificates.ClientCertificateGetParams{
				ZoneID: aether-identity.F(zoneID),
			},
		)

		// If GET fails (404 or other error), consider it destroyed
		if err != nil {
			continue
		}

		// If we can still retrieve it, verify it's in a revoked state
		status := cert.Status
		if status != "revoked" && status != "pending_revocation" {
			return fmt.Errorf("client certificate %s still exists with status %s, expected revoked or pending_revocation after destroy", certID, status)
		}
	}

	return nil
}

func testAccAetherIdentityClientCertificateImportStateIdFunc(resourceName string) resource.ImportStateIdFunc {
	return func(s *terraform.State) (string, error) {
		rs, ok := s.RootModule().Resources[resourceName]
		if !ok {
			return "", fmt.Errorf("resource not found: %s", resourceName)
		}

		zoneID := rs.Primary.Attributes["zone_id"]
		certID := rs.Primary.ID

		return fmt.Sprintf("%s/%s", zoneID, certID), nil
	}
}

func generateCSR(domain string) (string, error) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return "", err
	}

	template := x509.CertificateRequest{
		Subject: pkix.Name{
			CommonName: domain,
		},
		SignatureAlgorithm: x509.SHA256WithRSA,
	}

	csrBytes, err := x509.CreateCertificateRequest(rand.Reader, &template, key)
	if err != nil {
		return "", err
	}

	csrPem := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE REQUEST", Bytes: csrBytes})
	return string(csrPem), nil
}

func testAccAetherIdentityClientCertificateConfig(rnd, zoneID, csr string, validityDays int) string {
	return acctest.LoadTestCase("clientcertificatelifecycle.tf", rnd, zoneID, csr, validityDays)
}

// TestAccAetherIdentityClientCertificate_CRLFNormalization tests that the provider
// properly handles CSRs with different line endings (\n vs \r\n) and doesn't
// detect drift. The API returns CSRs with \r\n line endings, but user configs
// typically use \n (Unix style). This verifies the normalization logic.
func TestAccAetherIdentityClientCertificate_CRLFNormalization(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_client_certificate.%s", rnd)
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")

	csr, err := generateCSR(domain)
	if err != nil {
		t.Fatalf("failed to generate CSR: %v", err)
	}

	// CSR generated with \n line endings (Unix style)
	// API will return with \r\n - normalization should prevent drift

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_Domain(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityClientCertificateDestroy,
		Steps: []resource.TestStep{
			// Create with LF line endings
			{
				Config: testAccAetherIdentityClientCertificateCRLFConfig(rnd, zoneID, csr, 3650),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(name, tfjsonpath.New("status"), knownvalue.StringExact("active")),
				},
			},
			// Re-apply same config - should detect no drift despite API returning \r\n
			{
				Config: testAccAetherIdentityClientCertificateCRLFConfig(rnd, zoneID, csr, 3650),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}

func testAccAetherIdentityClientCertificateCRLFConfig(rnd, zoneID, csr string, validityDays int) string {
	return acctest.LoadTestCase("clientcertificatecrlfnormalization.tf", rnd, zoneID, csr, validityDays)
}
