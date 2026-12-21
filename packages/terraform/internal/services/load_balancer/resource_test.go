package load_balancer_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	cfold "github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/load_balancers"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/terraform"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

var (
	accountID = os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
)

func init() {
	resource.AddTestSweepers("aether-identity_load_balancer", &resource.Sweeper{
		Name: "aether-identity_load_balancer",
		F:    testSweepAetherIdentityLoadBalancer,
	})
}

func testSweepAetherIdentityLoadBalancer(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping load balancers sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	lbs, err := client.ListLoadBalancers(ctx, cfold.ZoneIdentifier(zoneID), cfold.ListLoadBalancerParams{})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity Load Balancers: %s", err))
		return err
	}

	if len(lbs) == 0 {
		tflog.Debug(ctx, "[DEBUG] No AetherIdentity Load Balancers to sweep")
		return nil
	}

	tflog.Debug(ctx, fmt.Sprintf("[DEBUG] Found %d AetherIdentity Load Balancers to sweep", len(lbs)))

	// Track deletion results
	deleted := 0
	failed := 0

	for _, lb := range lbs {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(lb.Name) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting AetherIdentity Load Balancer: %s (%s)", lb.Name, lb.ID))

		err := client.DeleteLoadBalancer(ctx, cfold.ZoneIdentifier(zoneID), lb.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete Load Balancer %s (%s): %s", lb.Name, lb.ID, err))
			failed++
			// Continue with other load balancers
		} else {
			tflog.Info(ctx, fmt.Sprintf("Deleted Load Balancer: %s (%s)", lb.Name, lb.ID))
			deleted++
		}
	}

	tflog.Debug(ctx, fmt.Sprintf("[DEBUG] Load Balancer sweep completed: %d deleted, %d failed", deleted, failed))
	return nil
}

func TestAccAetherIdentityLoadBalancer_Basic(t *testing.T) {
	testStartTime := time.Now().UTC()
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigBasic(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// dont check that specified values are set, this will be evident by lack of plan diff
					// some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
					// also expect api to generate some values
					testAccCheckAetherIdentityLoadBalancerDates(name, &loadBalancer, testStartTime),
					resource.TestCheckResourceAttr(name, "proxied", "false"), // default value
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "off"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_SessionAffinity(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigSessionAffinity(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that our session_affinity has been set
					resource.TestCheckResourceAttr(name, "session_affinity", "cookie"),
					resource.TestCheckResourceAttr(name, "session_affinity_ttl", "1800"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.samesite", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.secure", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.drain_duration", "60"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.zero_downtime_failover", "sticky"),
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_SessionAffinityIPCookie(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigSessionAffinityIPCookie(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that our session_affinity has been set
					resource.TestCheckResourceAttr(name, "session_affinity", "ip_cookie"),
					// session_affinity_ttl should be present and set to its default
					resource.TestCheckResourceAttr(name, "session_affinity_ttl", "82800"),
					// session_affinity_attributes should be present and defaults set
					//resource.TestCheckResourceAttr(name, "session_affinity_attributes.%", "4"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.drain_duration", "0"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.samesite", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.secure", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.zero_downtime_failover", "none"),
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_SessionAffinityHeader(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigSessionAffinityHeader(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that our session_affinity has been set
					resource.TestCheckResourceAttr(name, "session_affinity", "header"),
					resource.TestCheckResourceAttr(name, "session_affinity_ttl", "1800"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.%", "6"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.samesite", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.secure", "Auto"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.drain_duration", "60"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.zero_downtime_failover", "temporary"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.headers.#", "1"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.headers.0", "x-custom"),
					resource.TestCheckResourceAttr(name, "session_affinity_attributes.require_all_headers", "true"),
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_AdaptiveRouting(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRouting(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that adaptive_routing has been set
					resource.TestCheckResourceAttr(name, "adaptive_routing.%", "1"),
					resource.TestCheckResourceAttr(name, "adaptive_routing.failover_across_pools", "true"),
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_LocationStrategy(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigLocationStrategy(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that location_strategy has been set
					resource.TestCheckResourceAttr(name, "location_strategy.%", "2"),
					resource.TestCheckResourceAttr(name, "location_strategy.prefer_ecs", "proximity"),
					resource.TestCheckResourceAttr(name, "location_strategy.mode", "pop"),
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_RandomSteering(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigRandomSteering(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that random_steering has been set
					resource.TestCheckResourceAttr(name, "random_steering.%", "2"),                   // random_steering appears once
					resource.TestCheckResourceAttr(name, "random_steering.pool_weights.%", "1"),      // one pool configured
					resource.TestCheckTypeSetElemAttr(name, "random_steering.pool_weights.*", "0.3"), // pool weight of 0.3
					resource.TestCheckResourceAttr(name, "random_steering.default_weight", "0.9"),    // default weight of 0.9
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigRandomSteeringUpdate(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// explicitly verify that random_steering has been set
					resource.TestCheckResourceAttr(name, "random_steering.%", "2"),                   // random_steering appears once
					resource.TestCheckResourceAttr(name, "random_steering.pool_weights.%", "1"),      // one pool configured
					resource.TestCheckTypeSetElemAttr(name, "random_steering.pool_weights.*", "0.4"), // pool weight of 0.4
					resource.TestCheckResourceAttr(name, "random_steering.default_weight", "0.8"),    // default weight of 0.8
					// dont check that other specified values are set, this will be evident by lack
					// of plan diff some values will get empty values
					resource.TestCheckResourceAttr(name, "pop_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.#", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.#", "0"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_GeoBalancedUpdate(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigGeoBalancedPoPCountry(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using pop/country geo-balancing"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "geo"),
					resource.TestCheckResourceAttr(name, "pop_pools.%", "1"),
					resource.TestCheckResourceAttr(name, "country_pools.%", "1"),
					resource.TestCheckResourceAttr(name, "region_pools.%", "0"),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigGeoBalancedPoPCountryToRegionUpdate(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our updates to geo steering with only a region defined worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using pop/country geo-balancing updated to region geo-balancing"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "geo"),
					resource.TestCheckResourceAttr(name, "pop_pools.%", "0"),
					resource.TestCheckResourceAttr(name, "country_pools.%", "0"),
					resource.TestCheckResourceAttr(name, "region_pools.%", "1"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_GeoBalanced(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigGeoBalanced(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using geo-balancing"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "geo"),
					resource.TestCheckResourceAttr(name, "pop_pools.%", "1"),
					resource.TestCheckResourceAttr(name, "country_pools.%", "1"),
					resource.TestCheckResourceAttr(name, "region_pools.%", "1"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_ProximityBalanced(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigProximityBalanced(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using proximity-balancing"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "proximity"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_LeastOutstandingRequestsBalanced(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigLeastOutstandingRequestsBalanced(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using least outstanding requests steering"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "least_outstanding_requests"),
					resource.TestCheckResourceAttr(name, "rules.0.name", "test rule 1"),
					resource.TestCheckResourceAttr(name, "rules.0.condition", "dns.qry.type == 28"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.steering_policy", "least_outstanding_requests"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_LeastConnectionsBalanced(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigLeastConnectionsBalanced(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "tf-acctest load balancer using least connections steering"),
					resource.TestCheckResourceAttr(name, "proxied", "true"),
					resource.TestCheckResourceAttr(name, "ttl", "30"),
					resource.TestCheckResourceAttr(name, "steering_policy", "least_connections"),
					resource.TestCheckResourceAttr(name, "rules.0.name", "test rule 1"),
					resource.TestCheckResourceAttr(name, "rules.0.condition", "dns.qry.type == 28"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.steering_policy", "least_connections"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_AdaptiveRoutingFailoverFalse(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRoutingFailoverFalse(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_AdaptiveRoutingFailoverTrue(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRoutingFailoverTrue(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_CountryPools(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigCountryPools(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_CustomLocationStrategy(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigCustomLocationStrategy(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_CustomPort(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigCustomPort(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_CustomSessionAffinityAttributes(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigCustomSessionAffinityAttributes(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_CustomTTL(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigCustomTTL(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_LocationStrategyAlwaysResolverIP(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigLocationStrategyAlwaysResolverIP(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_LocationStrategyNeverPop(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigLocationStrategyNeverPop(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_StandardZone(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{{
			Config: testAccCheckAetherIdentityLoadBalancerConfigStandardZone(zoneID, zone, rnd),
			Check: resource.ComposeTestCheckFunc(
				testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
				testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
			),
		}},
	})
}

func TestAccAetherIdentityLoadBalancer_Rules(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigRules(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "description", "rules lb"),
					resource.TestCheckResourceAttr(name, "rules.0.name", "test rule 1"),
					resource.TestCheckResourceAttr(name, "rules.0.condition", "dns.qry.type == 28"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.steering_policy", "geo"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.session_affinity_attributes.samesite", "Auto"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.session_affinity_attributes.secure", "Auto"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.session_affinity_attributes.zero_downtime_failover", "sticky"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.adaptive_routing.%", "1"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.adaptive_routing.failover_across_pools", "true"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.location_strategy.%", "2"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.location_strategy.prefer_ecs", "always"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.location_strategy.mode", "resolver_ip"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.random_steering.pool_weights.%", "1"),
					resource.TestCheckTypeSetElemAttr(name, "rules.0.overrides.random_steering.pool_weights.*", "0.4"),
					resource.TestCheckResourceAttr(name, "rules.0.overrides.random_steering.default_weight", "0.2"),
					resource.TestCheckResourceAttr(name, "rules.#", "3"),
					resource.TestCheckResourceAttr(name, "rules.1.fixed_response.message_body", "hello"),
					resource.TestCheckResourceAttr(name, "rules.2.overrides.region_pools.%", "1"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancer_Update(t *testing.T) {
	var loadBalancer cfold.LoadBalancer
	var initialId string
	zone := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerConfigBasic(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
				),
			},
			{
				PreConfig: func() {
					initialId = loadBalancer.ID
				},
				Config: testAccCheckAetherIdentityLoadBalancerConfigGeoBalanced(zoneID, zone, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerExists(name, &loadBalancer),
					testAccCheckAetherIdentityLoadBalancerIDIsValid(name, zoneID),
					func(state *terraform.State) error {
						if initialId != loadBalancer.ID {
							// want in place update
							return fmt.Errorf("load balancer id is different after second config applied ( %s -> %s )", initialId, loadBalancer.ID)
						}
						return nil
					},
				),
			},
		},
	})
}

func testAccCheckAetherIdentityLoadBalancerDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_load_balancer" {
			continue
		}

		_, err := client.LoadBalancers.Get(context.Background(), rs.Primary.ID, load_balancers.LoadBalancerGetParams{
			ZoneID: aether-identity.F(rs.Primary.Attributes[consts.ZoneIDSchemaKey]),
		})
		if err == nil {
			return fmt.Errorf("load balancer still exists: %s", rs.Primary.ID)
		}
	}

	return nil
}

func testAccCheckAetherIdentityLoadBalancerExists(n string, loadBalancer *cfold.LoadBalancer) resource.TestCheckFunc {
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
		foundLoadBalancer, err := client.GetLoadBalancer(context.Background(), cfold.ZoneIdentifier(rs.Primary.Attributes[consts.ZoneIDSchemaKey]), rs.Primary.ID)
		if err != nil {
			return err
		}

		*loadBalancer = foundLoadBalancer

		return nil
	}
}

func testAccCheckAetherIdentityLoadBalancerIDIsValid(n, expectedZoneID string) resource.TestCheckFunc {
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

		if rs.Primary.Attributes[consts.ZoneIDSchemaKey] != expectedZoneID {
			return fmt.Errorf("zoneID attribute %q doesn't match the expected value %q", rs.Primary.Attributes[consts.ZoneIDSchemaKey], expectedZoneID)
		}

		return nil
	}
}

func testAccCheckAetherIdentityLoadBalancerDates(n string, loadBalancer *cfold.LoadBalancer, testStartTime time.Time) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, _ := s.RootModule().Resources[n]

		for timeStampAttr, serverVal := range map[string]time.Time{"created_on": *loadBalancer.CreatedOn, "modified_on": *loadBalancer.ModifiedOn} {
			timeStamp, err := time.Parse(time.RFC3339Nano, rs.Primary.Attributes[timeStampAttr])
			if err != nil {
				return err
			}

			if timeStamp != serverVal {
				return fmt.Errorf("state value of %s: %s is different than server created value: %s", timeStampAttr, rs.Primary.Attributes[timeStampAttr], serverVal.Format(time.RFC3339Nano))
			}

			// check retrieved values are reasonable
			// note this could fail if local time is out of sync with server time
			if timeStamp.Before(testStartTime) {
				return fmt.Errorf("state value of %s: %s should be greater than test start time: %s", timeStampAttr, timeStamp.Format(time.RFC3339Nano), testStartTime.Format(time.RFC3339Nano))
			}
		}

		return nil
	}
}

func testAccManuallyDeleteLoadBalancer(name string, loadBalancerID string, initialId *string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, _ := s.RootModule().Resources[name]
		_, err := acctest.SharedClient().LoadBalancers.Delete(
			context.Background(),
			loadBalancerID,
			load_balancers.LoadBalancerDeleteParams{
				ZoneID: aether-identity.F(rs.Primary.Attributes[consts.ZoneIDSchemaKey]),
			},
		)
		if err != nil {
			return err
		}
		return nil
	}
}

func testAccCheckAetherIdentityLoadBalancerConfigBasic(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigbasic.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigSessionAffinity(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigsessionaffinity.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigSessionAffinityIPCookie(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigsessionaffinityipcookie.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigSessionAffinityHeader(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigsessionaffinityheader.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRouting(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigadaptiverouting.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigLocationStrategy(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiglocationstrategy.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigRandomSteering(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigrandomsteering.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigRandomSteeringUpdate(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigrandomsteeringupdate.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigGeoBalanced(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiggeobalanced.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigGeoBalancedPoPCountry(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiggeobalancedpopcountry.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigGeoBalancedPoPCountryToRegionUpdate(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiggeobalancedpopcountrytoregionupdate.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigProximityBalanced(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigproximitybalanced.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigLeastOutstandingRequestsBalanced(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigleastoutstandingrequestsbalanced.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigLeastConnectionsBalanced(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigleastconnectionsbalanced.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigDuplicatePool(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigduplicatepool.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRoutingFailoverFalse(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigadaptiveroutingfailoverfalse.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigAdaptiveRoutingFailoverTrue(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigadaptiveroutingfailovertrue.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigCountryPools(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigcountrypools.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigCustomLocationStrategy(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigcustomlocationstrategy.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigCustomPort(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigcustomport.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigCustomSessionAffinityAttributes(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigcustomsessionaffinityattributes.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigCustomTTL(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigcustomttl.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigLocationStrategyAlwaysResolverIP(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiglocationstrategyalwaysresolverip.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigLocationStrategyNeverPop(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfiglocationstrategyneverpop.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigStandardZone(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigstandardzone.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerConfigRules(zoneID, zone, id string) string {
	return testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID) + acctest.LoadTestCase("loadbalancerconfigrules.tf", zoneID, zone, id)
}

func testAccCheckAetherIdentityLoadBalancerPoolConfigBasic(id, accountID string) string {
	return acctest.LoadTestCase("loadbalancerpoolconfigbasic.tf", id, accountID)
}
