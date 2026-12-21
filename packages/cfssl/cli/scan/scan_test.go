package scan

import (
	"testing"

	"github.com/skygenesisenterprise/aether-identity/cfssl/cli"
)

var hosts = []string{"www.aether-identity.com", "google.com"}

func TestScanMain(t *testing.T) {
	err := scanMain(hosts, cli.Config{})
	if err != nil {
		t.Fatal(err)
	}

	err = scanMain(nil, cli.Config{Hostname: "www.aether-identity.com, google.com", List: true})
	if err != nil {
		t.Fatal(err)
	}
}
