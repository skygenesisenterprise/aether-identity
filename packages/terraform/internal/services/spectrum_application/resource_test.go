package spectrum_application_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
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
	resource.AddTestSweepers("aether-identity_spectrum_applications", &resource.Sweeper{
		Name: "aether-identity_spectrum_applications",
		F:    testSweepAetherIdentitySpectrumApplications,
	})
}

func testSweepAetherIdentitySpectrumApplications(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
	}

	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zones, zoneErr := client.ListZones(context.Background(), zone)

	if zoneErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity zones: %s", zoneErr))
	}

	for _, zone := range zones {
		spectrumApps, spectrumErr := client.SpectrumApplications(context.Background(), zone.ID)
		if spectrumErr != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity spectrum applications: %s", zoneErr))
		}

		if len(spectrumApps) == 0 {
			tflog.Info(ctx, "No AetherIdentity spectrum applications to sweep")
			continue
		}

		for _, application := range spectrumApps {
			// Use standard filtering helper on DNS field
			if application.DNS.Name != "" && !utils.ShouldSweepResource(application.DNS.Name) {
				continue
			}

			tflog.Info(ctx, fmt.Sprintf("Deleting AetherIdentity Spectrum Application: %s (%s)", application.DNS.Name, application.ID))
			err := client.DeleteSpectrumApplication(context.Background(), zone.ID, application.ID)

			if err != nil {
				tflog.Error(ctx, fmt.Sprintf("Failed to delete Spectrum Application %s (%s): %s", application.DNS.Name, application.ID, err))
				continue
			}
			tflog.Info(ctx, fmt.Sprintf("Deleted Spectrum Application: %s (%s)", application.DNS.Name, application.ID))
		}
	}

	return nil
}

func TestAccAetherIdentitySpectrumApplication_Basic(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentitySpectrumApplicationDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigBasic(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "tcp/22"),
					resource.TestCheckResourceAttr(name, "origin_direct.#", "1"),
					resource.TestCheckResourceAttr(name, "origin_direct.0", "tcp://128.66.0.1:23"),
					resource.TestCheckResourceAttr(name, "origin_port", "22"),
				),
			},
			{
				ResourceName:            name,
				ImportStateIdPrefix:     fmt.Sprintf("%s/", zoneID),
				ImportState:             true,
				ImportStateVerify:       true,
				ImportStateVerifyIgnore: []string{"argo_smart_routing"},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_OriginDNS(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentitySpectrumApplicationDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigOriginDNS(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "tcp/22"),
					resource.TestCheckResourceAttr(name, "origin_dns.name", fmt.Sprintf("%s.origin.%s", rnd, domain)),
					resource.TestCheckResourceAttr(name, "origin_port", "22"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_PortRange(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentitySpectrumApplicationDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigOriginPortRange(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "tcp/8080-8081"),
					resource.TestCheckResourceAttr(name, "origin_dns.name", fmt.Sprintf("%s.origin.%s", rnd, domain)),
					resource.TestCheckResourceAttr(name, "origin_port", "8080-8081"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_Update(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	var initialID string
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentitySpectrumApplicationDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigBasic(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "origin_direct.0", "tcp://128.66.0.1:23"),
				),
			},
			{
				PreConfig: func() {
					initialID = spectrumApp.ID
				},
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigBasicUpdated(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					func(state *terraform.State) error {
						if initialID != spectrumApp.ID {
							// want in place update
							return fmt.Errorf("spectrum application id is different after second config applied ( %s -> %s )", initialID, spectrumApp.ID)
						}
						return nil
					},
					resource.TestCheckResourceAttr(name, "origin_direct.0", "tcp://128.66.0.2:23"),
				),
			},
		},
	})
}

func testAccCheckAetherIdentitySpectrumApplicationDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_spectrum_application" {
			continue
		}

		_, err := client.SpectrumApplication(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err == nil {
			return fmt.Errorf("spectrum application still exists: %s", rs.Primary.ID)
		}
	}

	return nil
}

func TestAccAetherIdentitySpectrumApplication_EdgeIPConnectivity(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigEdgeIPConnectivity(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "edge_ips.connectivity", "ipv4"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_EdgeIPsMultiple(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigMultipleEdgeIPs(zoneID, domain, rnd, `"172.65.64.13", "172.65.64.49"`),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckTypeSetElemAttr(name, "edge_ips.ips.*", "172.65.64.13"),
					resource.TestCheckTypeSetElemAttr(name, "edge_ips.ips.*", "172.65.64.49"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigMultipleEdgeIPs(zoneID, domain, rnd, `"172.65.64.49", "172.65.64.13"`),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckTypeSetElemAttr(name, "edge_ips.ips.*", "172.65.64.13"),
					resource.TestCheckTypeSetElemAttr(name, "edge_ips.ips.*", "172.65.64.49"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_BasicSSH(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigBasicTypes(zoneID, domain, rnd, "ssh", 22),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "ssh"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_BasicRDP(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigBasicTypes(zoneID, domain, rnd, "rdp", 3389),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "rdp"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_TLS(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTLS(zoneID, domain, rnd, "flexible"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "tls", "flexible"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTLS(zoneID, domain, rnd, "full"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "tls", "full"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTLS(zoneID, domain, rnd, "strict"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "tls", "strict"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_ProxyProtocol(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigProxyProtocol(zoneID, domain, rnd, "v1"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "proxy_protocol", "v1"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigProxyProtocol(zoneID, domain, rnd, "v2"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "proxy_protocol", "v2"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_IPFirewall(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigIPFirewall(zoneID, domain, rnd, "true"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "ip_firewall", "true"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigIPFirewall(zoneID, domain, rnd, "false"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "ip_firewall", "false"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_ArgoSmartRouting(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigArgoSmartRouting(zoneID, domain, rnd, "true"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "argo_smart_routing", "true"),
					resource.TestCheckResourceAttr(name, "traffic_type", "direct"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigArgoSmartRouting(zoneID, domain, rnd, "false"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "argo_smart_routing", "false"),
					resource.TestCheckResourceAttr(name, "traffic_type", "direct"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_TrafficType(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTrafficType(zoneID, domain, rnd, "http"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "traffic_type", "http"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTrafficType(zoneID, domain, rnd, "https"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "traffic_type", "https"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigTrafficType(zoneID, domain, rnd, "direct"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "traffic_type", "direct"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_IPv6Connectivity(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigIPv6(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "edge_ips.connectivity", "ipv6"),
				),
			},
		},
	})
}

func TestAccAetherIdentitySpectrumApplication_UDP(t *testing.T) {
	var spectrumApp aether-identity.SpectrumApplication
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_spectrum_application." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigUDP(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "protocol", "udp/53"),
					resource.TestCheckResourceAttr(name, "traffic_type", "direct"),
				),
			},
			{
				Config: testAccCheckAetherIdentitySpectrumApplicationConfigSimpleProxyProtocol(zoneID, domain, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentitySpectrumApplicationExists(name, &spectrumApp),
					testAccCheckAetherIdentitySpectrumApplicationIDIsValid(name),
					resource.TestCheckResourceAttr(name, "proxy_protocol", "simple"),
				),
			},
		},
	})
}

func testAccCheckAetherIdentitySpectrumApplicationExists(n string, spectrumApp *aether-identity.SpectrumApplication) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[n]
		if !ok {
			return fmt.Errorf("not found: %s", n)
		}

		if rs.Primary.ID == "" {
			return fmt.Errorf("No Load Balancer ID is set")
		}

		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
		if clientErr != nil {
			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		}
		foundSpectrumApplication, err := client.SpectrumApplication(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err != nil {
			return err
		}

		*spectrumApp = foundSpectrumApplication

		return nil
	}
}

func testAccCheckAetherIdentitySpectrumApplicationIDIsValid(n string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[n]
		if !ok {
			return fmt.Errorf("not found: %s", n)
		}

		if rs.Primary.ID == "" {
			return fmt.Errorf("No ID is set")
		}

		if len(rs.Primary.ID) != 32 {
			return fmt.Errorf("invalid id %q, should be a string of length 32", rs.Primary.ID)
		}

		if zoneID, ok := rs.Primary.Attributes[consts.ZoneIDSchemaKey]; !ok || len(zoneID) < 1 {
			return errors.New("zone_id is unset, should always be set with id")
		}
		return nil
	}
}

func testAccManuallyDeleteSpectrumApplication(name string, spectrumApp *aether-identity.SpectrumApplication, initialID *string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, _ := s.RootModule().Resources[name]
		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
		if clientErr != nil {
			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		}
		*initialID = spectrumApp.ID
		err := client.DeleteSpectrumApplication(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err != nil {
			return err
		}
		return nil
	}
}

func testAccCheckAetherIdentitySpectrumApplicationConfigBasic(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigbasic.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigOriginDNS(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigorigindns.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigOriginPortRange(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigoriginportrange.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigBasicUpdated(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigbasicupdated.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigEdgeIPConnectivity(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigedgeipconnectivity.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigEdgeIPsWithoutConnectivity(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigedgeipswithoutconnectivity.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigMultipleEdgeIPs(zoneID, zoneName, ID, IPs string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigmultipleedgeips.tf", zoneID, zoneName, ID, IPs)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigBasicTypes(zoneID, zoneName, ID, protocol string, port int) string {
	return acctest.LoadTestCase("spectrumapplicationconfigbasictypes.tf", zoneID, zoneName, ID, protocol, port)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigTLS(zoneID, zoneName, ID, tls string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigtls.tf", zoneID, zoneName, ID, tls)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigProxyProtocol(zoneID, zoneName, ID, proxyProtocol string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigproxyprotocol.tf", zoneID, zoneName, ID, proxyProtocol)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigSimpleProxyProtocol(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigsimpleproxyprotocol.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigIPFirewall(zoneID, zoneName, ID, ipFirewall string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigipfirewall.tf", zoneID, zoneName, ID, ipFirewall)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigArgoSmartRouting(zoneID, zoneName, ID, argoSmartRouting string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigargosmartrouting.tf", zoneID, zoneName, ID, argoSmartRouting)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigTrafficType(zoneID, zoneName, ID, trafficType string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigtraffictype.tf", zoneID, zoneName, ID, trafficType)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigIPv6(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigipv6.tf", zoneID, zoneName, ID)
}

func testAccCheckAetherIdentitySpectrumApplicationConfigUDP(zoneID, zoneName, ID string) string {
	return acctest.LoadTestCase("spectrumapplicationconfigudp.tf", zoneID, zoneName, ID)
}

func TestAccUpgradeSpectrumApplication_FromPublishedV5(t *testing.T) {
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()

	config := testAccCheckAetherIdentitySpectrumApplicationConfigBasic(zoneID, domain, rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() { acctest.TestAccPreCheck(t) },
		Steps: []resource.TestStep{
			{
				// Step 1: Create with v5.16.0 (schema version 0)
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.16.0",
					},
				},
				Config: config,
			},
			{
				// Step 2: Upgrade to v5.17.0 (stepping stone - schema version 1)
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.17.0",
					},
				},
				Config: config,
			},
			{
				// Step 3: Upgrade to current provider (schema version 500)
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
