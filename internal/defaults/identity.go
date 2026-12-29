// Package defaults identifies only Rasad's fixed Program Files integration.
package defaults

import "strings"

func Command(path string) string              { return `"` + path + `" --open-rasad` }
func IsRasad(value, expectedPath string) bool { return strings.EqualFold(value, Command(expectedPath)) }
