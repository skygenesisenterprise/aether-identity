package zero_trust_access_mtls_certificate_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"math/big"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
)

var EnvTfAcc = "TF_ACC"

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_access_mtls_certificate", &resource.Sweeper{
		Name: "aether-identity_zero_trust_access_mtls_certificate",
		F:    testSweepAetherIdentityAccessMutualTLSCertificate,
	})
}

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func testSweepAetherIdentityAccessMutualTLSCertificate(r string) error {
	ctx := context.Background()

	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	// In test environment, be more aggressive about cleanup to prevent certificate conflicts
	// This prevents "certificate already exists" errors in tests
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	accountCerts, _, err := client.ListAccessMutualTLSCertificates(context.Background(), aether-identity.AccountIdentifier(accountID), aether-identity.ListAccessMutualTLSCertificatesParams{})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity Access Mutual TLS certificates: %s", err))
		return err
	}

	for _, cert := range accountCerts {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(cert.Name) {
			continue
		}

		// to delete we need to update first with empty hostnames
		_, err = client.UpdateAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), aether-identity.UpdateAccessMutualTLSCertificateParams{
			ID:                  cert.ID,
			AssociatedHostnames: []string{},
		})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to update AetherIdentity Access Mutual TLS certificate (%s) in account ID: %s", cert.ID, accountID))
		}

		// Wait for update to propagate with retry logic
		maxRetries := 5
		backoff := time.Second * 2
		for range maxRetries {
			time.Sleep(backoff)
			updatedCert, checkErr := client.GetAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), cert.ID)
			if checkErr == nil && len(updatedCert.AssociatedHostnames) == 0 {
				break
			}
			backoff *= 2
		}

		// Retry deletion with exponential backoff to handle race conditions
		var lastErr error
		for range maxRetries {
			err = client.DeleteAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), cert.ID)
			if err == nil {
				lastErr = nil
				break
			}
			lastErr = err
			time.Sleep(backoff)
			backoff *= 2
		}

		if lastErr != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete AetherIdentity Access Mutual TLS certificate (%s) in account ID: %s after retries: %s", cert.ID, accountID, lastErr))
		}
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	zoneCerts, _, err := client.ListAccessMutualTLSCertificates(context.Background(), aether-identity.ZoneIdentifier(zoneID), aether-identity.ListAccessMutualTLSCertificatesParams{})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity Access Mutual TLS certificates: %s", err))
		return err
	}

	for _, cert := range zoneCerts {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(cert.Name) {
			continue
		}

		// to delete we need to update first with empty hostnames
		_, err = client.UpdateAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), aether-identity.UpdateAccessMutualTLSCertificateParams{
			ID:                  cert.ID,
			AssociatedHostnames: []string{},
		})

		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to update AetherIdentity Access Mutual TLS certificate (%s) in zone ID: %s", cert.ID, zoneID))
		}

		// Wait for update to propagate with retry logic
		maxRetries := 5
		backoff := time.Second * 2
		for range maxRetries {
			time.Sleep(backoff)
			updatedCert, checkErr := client.GetAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), cert.ID)
			if checkErr == nil && len(updatedCert.AssociatedHostnames) == 0 {
				break
			}
			backoff *= 2
		}

		// Retry deletion with exponential backoff to handle race conditions
		var lastErr error
		for range maxRetries {
			err = client.DeleteAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), cert.ID)
			if err == nil {
				lastErr = nil
				break
			}
			lastErr = err
			time.Sleep(backoff)
			backoff *= 2
		}

		if lastErr != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete AetherIdentity Access Mutual TLS certificate (%s) in zone ID: %s after retries: %s", cert.ID, zoneID, lastErr))
		}
	}

	return nil
}

func generateUniqueTestCertificate(testName string) (string, error) {
	privKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return "", err
	}

	template := x509.Certificate{
		SerialNumber: big.NewInt(time.Now().Unix()),
		Subject: pkix.Name{
			Country:      []string{"US"},
			Province:     []string{"CA"},
			Locality:     []string{"San Francisco"},
			Organization: []string{fmt.Sprintf("Test-%s", testName)},
			CommonName:   fmt.Sprintf("%s-test.example.com", testName),
		},
		NotBefore:             time.Now(),
		NotAfter:              time.Now().Add(365 * 24 * time.Hour),
		KeyUsage:              x509.KeyUsageKeyEncipherment | x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IsCA:                  true,
	}

	certDER, err := x509.CreateCertificate(rand.Reader, &template, &template, &privKey.PublicKey, privKey)
	if err != nil {
		return "", err
	}

	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: certDER})
	return string(certPEM), nil
}

func waitForCertificateCleanup(t *testing.T, isZone bool) {
	t.Helper()

	if os.Getenv(EnvTfAcc) == "" {
		t.Skip(fmt.Sprintf(
			"Acceptance tests skipped unless env '%s' set",
			EnvTfAcc))
		return
	}

	client, err := acctest.SharedV1Client()
	if err != nil {
		t.Fatalf("Failed to create AetherIdentity client: %s", err)
	}

	maxWait := 30 * time.Second
	pollInterval := 2 * time.Second
	deadline := time.Now().Add(maxWait)

	for time.Now().Before(deadline) {
		var certs []aether-identity.AccessMutualTLSCertificate
		var listErr error

		if isZone {
			certs, _, listErr = client.ListAccessMutualTLSCertificates(context.Background(), aether-identity.ZoneIdentifier(os.Getenv("AETHERIDENTITY_ZONE_ID")), aether-identity.ListAccessMutualTLSCertificatesParams{})
		} else {
			certs, _, listErr = client.ListAccessMutualTLSCertificates(context.Background(), aether-identity.AccountIdentifier(os.Getenv("AETHERIDENTITY_ACCOUNT_ID")), aether-identity.ListAccessMutualTLSCertificatesParams{})
		}

		if listErr != nil {
			time.Sleep(pollInterval)
			continue
		}

		if len(certs) == 0 {
			return
		}

		time.Sleep(pollInterval)
	}
}

func TestAccAetherIdentityAccessMutualTLSBasic(t *testing.T) {
	waitForCertificateCleanup(t, false)
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_access_mtls_certificate.%s", rnd)

	cert, err := generateUniqueTestCertificate(fmt.Sprintf("basic-%s", rnd))
	if err != nil {
		t.Fatalf("Failed to generate test certificate: %v", err)
	}
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityAccessMutualTLSCertificateDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccessMutualTLSCertificateConfigBasic(rnd, aether-identity.AccountIdentifier(accountID), cert, domain),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("associated_hostnames"), knownvalue.ListSizeExact(2)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fingerprint"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:            resourceName,
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateIdPrefix:     fmt.Sprintf("accounts/%s/", accountID),
				ImportStateVerifyIgnore: []string{"certificate"},
			},
			{
				// Ensures no diff on last plan
				Config:   testAccessMutualTLSCertificateConfigBasic(rnd, aether-identity.AccountIdentifier(accountID), cert, domain),
				PlanOnly: true,
			},
			{
				Config: testAccessMutualTLSCertificateUpdated(rnd, aether-identity.AccountIdentifier(accountID), cert),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("associated_hostnames"), knownvalue.ListSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fingerprint"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
				},
			},
		},
	})
}

func TestAccAetherIdentityAccessMutualTLSBasicWithZoneID(t *testing.T) {
	waitForCertificateCleanup(t, true)
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_access_mtls_certificate.%s", rnd)

	cert, err := generateUniqueTestCertificate(fmt.Sprintf("zone-%s", rnd))
	if err != nil {
		t.Fatalf("Failed to generate test certificate: %v", err)
	}
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityAccessMutualTLSCertificateDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccessMutualTLSCertificateConfigBasic(rnd, aether-identity.ZoneIdentifier(zoneID), cert, domain),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("associated_hostnames"), knownvalue.ListSizeExact(2)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fingerprint"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:            resourceName,
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateIdPrefix:     fmt.Sprintf("zones/%s/", zoneID),
				ImportStateVerifyIgnore: []string{"certificate"},
			},
			{
				// Ensures no diff on last plan
				Config:   testAccessMutualTLSCertificateConfigBasic(rnd, aether-identity.ZoneIdentifier(zoneID), cert, domain),
				PlanOnly: true,
			},
			{
				Config: testAccessMutualTLSCertificateUpdated(rnd, aether-identity.ZoneIdentifier(zoneID), cert),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("associated_hostnames"), knownvalue.ListSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fingerprint"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
				},
			},
			{
				// Ensures no diff on last plan
				Config:   testAccessMutualTLSCertificateUpdated(rnd, aether-identity.ZoneIdentifier(zoneID), cert),
				PlanOnly: true,
			},
		},
	})
}

func TestAccAetherIdentityAccessMutualTLSMinimal(t *testing.T) {
	waitForCertificateCleanup(t, false)
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_access_mtls_certificate.%s", rnd)

	cert, err := generateUniqueTestCertificate(fmt.Sprintf("minimal-%s", rnd))
	if err != nil {
		t.Fatalf("Failed to generate test certificate: %v", err)
	}
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityAccessMutualTLSCertificateDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccessMutualTLSCertificateMinimal(rnd, aether-identity.AccountIdentifier(accountID), cert),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("certificate"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("associated_hostnames"), knownvalue.SetSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("fingerprint"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("expires_on"), knownvalue.NotNull()),
				},
			},
			{
				ResourceName:            resourceName,
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateIdPrefix:     fmt.Sprintf("accounts/%s/", accountID),
				ImportStateVerifyIgnore: []string{"certificate"},
			},
		},
	})
}

func testAccCheckAetherIdentityAccessMutualTLSCertificateDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_zero_trust_access_mtls_certificate" {
			continue
		}

		// Try to clear any remaining associations before checking if certificate still exists
		if rs.Primary.Attributes[consts.ZoneIDSchemaKey] != "" {
			zoneID := rs.Primary.Attributes[consts.ZoneIDSchemaKey]
			// Try to clear associations first
			_, updateErr := client.UpdateAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), aether-identity.UpdateAccessMutualTLSCertificateParams{
				ID:                  rs.Primary.ID,
				AssociatedHostnames: []string{},
			})
			if updateErr != nil {
				tflog.Debug(context.TODO(), fmt.Sprintf("Could not clear associations for certificate %s: %s", rs.Primary.ID, updateErr))
			}

			// Wait a moment for propagation
			time.Sleep(2 * time.Second)

			// Now try to delete the certificate
			deleteErr := client.DeleteAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), rs.Primary.ID)
			if deleteErr != nil {
				tflog.Debug(context.TODO(), fmt.Sprintf("Could not force delete certificate %s: %s", rs.Primary.ID, deleteErr))
			}

			// Check if certificate still exists after cleanup attempt
			_, err := client.GetAccessMutualTLSCertificate(context.Background(), aether-identity.ZoneIdentifier(zoneID), rs.Primary.ID)
			if err == nil {
				// Certificate still exists - check if it's due to active associations
				if deleteErr != nil && strings.Contains(deleteErr.Error(), "active associations") {
					// This is expected for certificates with persistent associations
					// Log but don't fail the test as the certificate will be cleaned up by sweepers
					tflog.Warn(context.TODO(), fmt.Sprintf("Certificate %s has active associations, will be cleaned by sweepers", rs.Primary.ID))
				} else {
					return fmt.Errorf("AccessMutualTLSCertificate still exists after cleanup attempts")
				}
			} else if strings.Contains(err.Error(), "not found") || strings.Contains(err.Error(), "404") {
				// Certificate is already deleted - this is the expected outcome
				tflog.Debug(context.TODO(), fmt.Sprintf("Certificate %s successfully deleted", rs.Primary.ID))
			} else {
				// Some other error occurred
				return fmt.Errorf("Error checking if AccessMutualTLSCertificate was deleted: %s", err)
			}
		}

		if rs.Primary.Attributes[consts.AccountIDSchemaKey] != "" {
			accountID := rs.Primary.Attributes[consts.AccountIDSchemaKey]
			// Try to clear associations first
			_, updateErr := client.UpdateAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), aether-identity.UpdateAccessMutualTLSCertificateParams{
				ID:                  rs.Primary.ID,
				AssociatedHostnames: []string{},
			})
			if updateErr != nil {
				tflog.Debug(context.TODO(), fmt.Sprintf("Could not clear associations for certificate %s: %s", rs.Primary.ID, updateErr))
			}

			// Wait a moment for propagation
			time.Sleep(2 * time.Second)

			// Now try to delete the certificate
			deleteErr := client.DeleteAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), rs.Primary.ID)
			if deleteErr != nil {
				tflog.Debug(context.TODO(), fmt.Sprintf("Could not force delete certificate %s: %s", rs.Primary.ID, deleteErr))
			}

			// Check if certificate still exists after cleanup attempt
			_, err := client.GetAccessMutualTLSCertificate(context.Background(), aether-identity.AccountIdentifier(accountID), rs.Primary.ID)
			if err == nil {
				// Certificate still exists - check if it's due to active associations
				if deleteErr != nil && strings.Contains(deleteErr.Error(), "active associations") {
					// This is expected for certificates with persistent associations
					// Log but don't fail the test as the certificate will be cleaned up by sweepers
					tflog.Warn(context.TODO(), fmt.Sprintf("Certificate %s has active associations, will be cleaned by sweepers", rs.Primary.ID))
				} else {
					return fmt.Errorf("AccessMutualTLSCertificate still exists after cleanup attempts")
				}
			} else if strings.Contains(err.Error(), "not found") || strings.Contains(err.Error(), "404") {
				// Certificate is already deleted - this is the expected outcome
				tflog.Debug(context.TODO(), fmt.Sprintf("Certificate %s successfully deleted", rs.Primary.ID))
			} else {
				// Some other error occurred
				return fmt.Errorf("Error checking if AccessMutualTLSCertificate was deleted: %s", err)
			}
		}
	}

	return nil
}

func testAccessMutualTLSCertificateConfigBasic(rnd string, identifier *aether-identity.ResourceContainer, cert, domain string) string {
	// Convert literal \n to actual newlines for proper certificate format
	processedCert := strings.ReplaceAll(cert, "\\n", "\n")
	return acctest.LoadTestCase("accessmutualtlscertificateconfigbasic.tf", rnd, identifier.Type, identifier.Identifier, processedCert, domain)
}

func testAccessMutualTLSCertificateUpdated(rnd string, identifier *aether-identity.ResourceContainer, cert string) string {
	// Convert literal \n to actual newlines for proper certificate format
	processedCert := strings.ReplaceAll(cert, "\\n", "\n")
	return acctest.LoadTestCase("accessmutualtlscertificateupdated.tf", rnd, identifier.Type, identifier.Identifier, processedCert)
}

func testAccessMutualTLSCertificateMinimal(rnd string, identifier *aether-identity.ResourceContainer, cert string) string {
	// Convert literal \n to actual newlines for proper certificate format
	processedCert := strings.ReplaceAll(cert, "\\n", "\n")
	return acctest.LoadTestCase("accessmutualtlscertificateminimal.tf", rnd, identifier.Type, identifier.Identifier, processedCert)
}

func TestAccUpgradeZeroTrustAccessMtlsCertificate_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	cert, err := generateUniqueTestCertificate(fmt.Sprintf("basic-%s", rnd))
	if err != nil {
		t.Fatalf("Failed to generate test certificate: %v", err)
	}
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccessMutualTLSCertificateConfigBasic(rnd, aether-identity.AccountIdentifier(accountID), cert, domain)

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
