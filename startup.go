package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"time"
)

// The UI sends only the revision it actually displayed and the desired state.
// Neither a command nor an arbitrary registry name is accepted for writing.
type StartupItem struct {
	Name, Command, Scope, Source, State, Revision string
	NeedsAdmin                                    bool
}
type startupRecord struct {
	StartupItem
	approval    []byte
	fingerprint string
}

var (
	errStartupChanged     = errors.New("startup-changed")
	errStartupUnsupported = errors.New("startup-unsupported")
	errStartupVerify      = errors.New("startup-verify")
	errStartupDenied      = errors.New("startup-denied")
	errStartupCancel      = errors.New("startup-cancel")
	errStartupHelper      = errors.New("startup-helper")
)

func approvalGroup(source string) string {
	switch source {
	case "Run", "Run32":
		return source
	case "Startup":
		return "StartupFolder"
	default:
		return ""
	}
}

// A missing approval means Windows uses the default (enabled). Read failures
// and records of an unfamiliar format must never be treated as missing.
func approvalState(raw []byte) string {
	if raw == nil {
		return "enabled"
	}
	if len(raw) == 12 {
		switch binary.LittleEndian.Uint32(raw) {
		case 2, 6:
			return "enabled"
		case 3, 7:
			return "disabled"
		}
	}
	return "unknown"
}

func newStartupRecord(item StartupItem, fingerprint string, raw []byte, readError error) startupRecord {
	item.State = "unknown"
	item.Revision = ""
	if readError == nil && item.Name != "" && item.Command != "" && approvalGroup(item.Source) != "" &&
		(item.Scope == "user" || item.Scope == "all") && !(item.Source == "Run32" && item.Scope != "all") {
		item.State = approvalState(raw)
		if item.State != "unknown" {
			// Include the actual launch target and state, even for identical display names.
			digest := sha256.Sum256([]byte(fmt.Sprintf("%q%q%q%q%q%x", item.Scope, item.Source, item.Name, item.Command, fingerprint, raw)))
			item.Revision = hex.EncodeToString(digest[:])
		}
	}
	return startupRecord{item, raw, fingerprint}
}

func approvalBytes(previous []byte, enable bool, now time.Time) ([]byte, error) {
	if approvalState(previous) == "unknown" {
		return nil, errStartupUnsupported
	}
	data := make([]byte, 12)
	data[0] = 2
	if len(previous) == 12 {
		data[0] |= previous[0] & 4
	} // Keep the 6/7 flag family.
	if !enable {
		data[0]++
		// FILETIME in 100 ns units since 1601, little endian.
		binary.LittleEndian.PutUint64(data[4:], uint64(now.UnixNano()/100+116444736000000000))
	}
	return data, nil
}

func findStartup(rows []startupRecord, revision string, enable, machineOnly bool) (startupRecord, error) {
	if len(revision) != 64 {
		return startupRecord{}, errStartupChanged
	}
	for _, r := range rows {
		if r.Revision != revision || machineOnly && r.Scope != "all" {
			continue
		}
		if r.State == "unknown" {
			return startupRecord{}, errStartupUnsupported
		}
		if (r.State == "enabled") == enable {
			return startupRecord{}, errStartupChanged
		}
		return r, nil
	}
	return startupRecord{}, errStartupChanged
}

func (r startupRecord) matchesAfter(next startupRecord, enable bool) bool {
	return r.Name == next.Name && r.Command == next.Command && r.Source == next.Source &&
		r.Scope == next.Scope && r.fingerprint == next.fingerprint &&
		(enable && next.State == "enabled" || !enable && next.State == "disabled")
}

// Always verify against a new enumeration, including after a UAC handoff.
func updateStartup(revision string, enable, machineOnly bool, scan func() []startupRecord, change func(startupRecord, bool) error) error {
	item, e := findStartup(scan(), revision, enable, machineOnly)
	if e != nil {
		return e
	}
	if e = change(item, enable); e != nil {
		return e
	}
	for _, current := range scan() {
		if item.matchesAfter(current, enable) {
			return nil
		}
	}
	return errStartupVerify
}
