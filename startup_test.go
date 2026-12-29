package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"testing"
	"time"
)

func TestApprovalStates(t *testing.T) {
	for _, test := range []struct {
		flag  uint32
		state string
	}{{2, "enabled"}, {3, "disabled"}, {6, "enabled"}, {7, "disabled"}, {1, "unknown"}, {0, "unknown"}, {258, "unknown"}} {
		b := make([]byte, 12)
		binary.LittleEndian.PutUint32(b, test.flag)
		if got := approvalState(b); got != test.state {
			t.Fatalf("flag %d got %s", test.flag, got)
		}
	}
	if approvalState(nil) != "enabled" {
		t.Fatal("a missing record is enabled by default")
	}
	for _, bad := range [][]byte{{}, {2}, make([]byte, 13), make([]byte, 12)} {
		if approvalState(bad) != "unknown" {
			t.Fatal("invalid record accepted")
		}
		if _, err := approvalBytes(bad, false, time.Now()); !errors.Is(err, errStartupUnsupported) {
			t.Fatal(err)
		}
	}
}
func TestApprovalRoundTrip(t *testing.T) {
	now := time.Unix(0, 12300)
	for _, flag := range []byte{2, 6} {
		initial := make([]byte, 12)
		initial[0] = flag
		off, err := approvalBytes(initial, false, now)
		if err != nil || len(off) != 12 || off[0] != flag+1 || binary.LittleEndian.Uint64(off[4:]) != 116444736000000123 {
			t.Fatal(off, err)
		}
		on, err := approvalBytes(off, true, now)
		if err != nil || !bytes.Equal(on, initial) || off[0] != flag+1 {
			t.Fatal(on, err)
		}
	}
}
func TestStartupIdentityAndScope(t *testing.T) {
	item := StartupItem{Scope: "user", Source: "Run", Name: "نمونه", Command: "Sample.exe"}
	target := newStartupRecord(item, "1", nil, nil)
	if target.State != "enabled" || target.Revision == "" {
		t.Fatal(target)
	}
	other := item
	other.Scope = "all"
	if approvalGroup("Startup") != "StartupFolder" || approvalGroup("Run32") != "Run32" || approvalGroup("Other") != "" {
		t.Fatal("approval location")
	}
	off, _ := approvalBytes(nil, false, time.Now())
	changed := item
	changed.Command = "New.exe"
	folder := item
	folder.Source = "Startup"
	bad := item
	bad.Source = "Run32"
	rows := []startupRecord{
		newStartupRecord(other, "1", nil, nil),
		newStartupRecord(item, "1", off, nil),
		newStartupRecord(changed, "1", nil, nil),
		newStartupRecord(item, "2", nil, nil),
		newStartupRecord(folder, "1", nil, nil),
		newStartupRecord(bad, "1", nil, nil),
		newStartupRecord(item, "1", nil, errors.New("access denied")),
	}
	if _, err := findStartup(rows, target.Revision, false, false); err != errStartupChanged {
		t.Fatal("stale or different item accepted")
	}
	for _, unknown := range rows[5:] {
		if unknown.Revision != "" || unknown.State != "unknown" {
			t.Fatal("not fail closed")
		}
	}
	rows = append(rows, target)
	if _, err := findStartup(rows, target.Revision, false, true); err != errStartupChanged {
		t.Fatal("user entry allowed in admin helper")
	}
	if _, err := findStartup(rows, target.Revision, true, false); err != errStartupChanged {
		t.Fatal("unchanged state accepted")
	}
	if _, err := findStartup(rows, rows[0].Revision, false, true); err != nil {
		t.Fatal(err)
	}
}
func TestStartupVerification(t *testing.T) {
	entry := newStartupRecord(StartupItem{Name: "Example.lnk", Command: "Example.lnk", Scope: "user", Source: "Startup"}, "123", nil, nil)
	scan := func() []startupRecord { return []startupRecord{entry} }
	change := func(r startupRecord, enable bool) error {
		data, e := approvalBytes(r.approval, enable, time.Now())
		if e != nil {
			return e
		}
		entry = newStartupRecord(r.StartupItem, r.fingerprint, data, nil)
		return nil
	}
	if e := updateStartup(entry.Revision, false, false, scan, func(startupRecord, bool) error { return nil }); e != errStartupVerify {
		t.Fatal("silent write failure reported as success")
	}
	if e := updateStartup(entry.Revision, false, false, scan, func(startupRecord, bool) error { return errStartupCancel }); e != errStartupCancel {
		t.Fatal("cancellation lost")
	}
	old := entry.Revision
	if e := updateStartup(old, false, false, scan, change); e != nil || entry.State != "disabled" {
		t.Fatal(e)
	}
	if e := updateStartup(old, true, false, scan, change); e != errStartupChanged {
		t.Fatal("stale revision succeeded")
	}
	if e := updateStartup(entry.Revision, true, false, scan, change); e != nil || entry.State != "enabled" {
		t.Fatal(e)
	}
}
