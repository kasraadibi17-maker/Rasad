package main

import (
	"errors"
	"fmt"
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows/registry"
)

// Scope the native round-trip to a newly created disposable test key. The
// key is outside both Windows startup locations and the real approval tree.
func TestWindowsApprovalRecord(t *testing.T) {
	if unsafe.Sizeof(startupExecuteInfo{}) != 112 || unsafe.Offsetof(startupExecuteInfo{}.process) != 104 {
		t.Fatal("Win64 SHELLEXECUTEINFOW layout")
	}
	root := registry.CURRENT_USER
	path := fmt.Sprintf("Software\\RasadTest-%d-%d", os.Getpid(), time.Now().UnixNano())
	k, already, e := registry.CreateKey(root, path, registry.QUERY_VALUE|registry.SET_VALUE|registry.WOW64_64KEY)
	if e != nil {
		t.Fatal(e)
	}
	if already {
		k.Close()
		t.Fatal("unexpected existing key")
	}
	defer func() {
		k.Close()
		if e := registry.DeleteKey(root, path); e != nil {
			t.Error(e)
		}
	}()
	item := StartupItem{Scope: "user", Source: "Run", Name: "رصد تست", Command: "Example.exe"}
	inspect := func() startupRecord {
		bytes, e := readApproval(k, item.Name)
		if e != nil {
			t.Fatal(e)
		}
		return newStartupRecord(item, "test", bytes, nil)
	}
	first := inspect()
	if first.State != "enabled" {
		t.Fatal(first.State)
	}
	if e := writeApprovalValue(k, first, false); e != nil {
		t.Fatal(e)
	}
	second := inspect()
	if second.State != "disabled" {
		t.Fatal(second.State)
	}
	if e := writeApprovalValue(k, first, false); !errors.Is(e, errStartupChanged) {
		t.Fatal(e)
	}
	if e := writeApprovalValue(k, second, true); e != nil {
		t.Fatal(e)
	}
	if inspect().State != "enabled" {
		t.Fatal("re-enable failed")
	}
}
