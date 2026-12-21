package hyperdrive_config_test

import (
	"fmt"
	"os"
	"strconv"
	"testing"

	cfv1 "github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestAccAetherIdentityHyperdriveConfig_DataSource(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	databaseName := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_NAME")
	databaseHostname := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_HOSTNAME")
	databasePort := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_PORT")
	port, _ := strconv.Atoi(databasePort)
	databaseUser := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_USER")
	databasePassword := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_PASSWORD")

	dataSourceName := "data.aether-identity_hyperdrive_config." + rnd

	var origin = cfv1.HyperdriveConfigOrigin{
		Database: databaseName,
		Host:     databaseHostname,
		Port:     port,
		Scheme:   "postgres",
		User:     databaseUser,
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_Hyperdrive(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityHyperdriveConfigDestroy,
		Steps: []resource.TestStep{
			{
				Config: testHyperdriveConfigDataSource(rnd, accountID, rnd, databasePassword, origin, false),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("name"), knownvalue.StringExact(rnd)),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("origin").AtMapKey("database"), knownvalue.StringExact(databaseName)),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("origin").AtMapKey("host"), knownvalue.StringExact(databaseHostname)),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("origin").AtMapKey("scheme"), knownvalue.StringExact("postgres")),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("origin").AtMapKey("user"), knownvalue.StringExact(databaseUser)),
				},
			},
		},
	})
}

func TestAccAetherIdentityHyperdriveConfigs_ListDataSource(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	databaseName := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_NAME")
	databaseHostname := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_HOSTNAME")
	databasePort := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_PORT")
	port, _ := strconv.Atoi(databasePort)
	databaseUser := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_USER")
	databasePassword := os.Getenv("AETHERIDENTITY_HYPERDRIVE_DATABASE_PASSWORD")

	dataSourceName := "data.aether-identity_hyperdrive_configs." + rnd

	var origin = cfv1.HyperdriveConfigOrigin{
		Database: databaseName,
		Host:     databaseHostname,
		Port:     port,
		Scheme:   "postgres",
		User:     databaseUser,
	}

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_Hyperdrive(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityHyperdriveConfigDestroy,
		Steps: []resource.TestStep{
			{
				Config: testHyperdriveConfigListDataSource(rnd, accountID, rnd, databasePassword, origin, false),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("account_id"), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(dataSourceName, tfjsonpath.New("result"), knownvalue.NotNull()),
				},
				Check: resource.TestCheckResourceAttrWith(dataSourceName, "result.#", func(value string) error {
					if value == "0" {
						return fmt.Errorf("expected at least one result, got 0")
					}
					return nil
				}),
			},
		},
	})
}
