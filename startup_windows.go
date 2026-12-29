package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	w "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const runLocation = `SOFTWARE\Microsoft\Windows\CurrentVersion\Run`
const approvalLocation = `SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\`

func readApproval(k registry.Key, name string) ([]byte, error) {
	data, _, e := k.GetBinaryValue(name)
	if errors.Is(e, registry.ErrNotExist) {
		return nil, nil
	}
	return data, e
}

func scanStartup(machineOnly bool) []startupRecord {
	out := []startupRecord{}
	elevated := w.GetCurrentProcessToken().IsElevated()
	for _, src := range []struct {
		root   registry.Key
		folder *w.KNOWNFOLDERID
		scope  string
	}{
		{registry.CURRENT_USER, w.FOLDERID_Startup, "user"},
		{registry.LOCAL_MACHINE, w.FOLDERID_CommonStartup, "all"},
	} {
		if machineOnly && src.scope != "all" {
			continue
		}
		add := func(group, name, command, fingerprint string) {
			item := StartupItem{Name: name, Command: command, Scope: src.scope, Source: group, NeedsAdmin: src.scope == "all" && !elevated}
			key, e := registry.OpenKey(src.root, approvalLocation+approvalGroup(group), registry.QUERY_VALUE|registry.WOW64_64KEY)
			var raw []byte
			if e == nil {
				raw, e = readApproval(key, name)
				key.Close()
			} else if errors.Is(e, registry.ErrNotExist) {
				e = nil
			}
			out = append(out, newStartupRecord(item, fingerprint, raw, e))
		}
		for _, group := range []string{"Run", "Run32"} {
			view := uint32(registry.WOW64_64KEY)
			if group == "Run32" {
				if src.scope == "user" {
					continue
				} // HKCU Run is shared between views.
				view = registry.WOW64_32KEY
			}
			k, e := registry.OpenKey(src.root, runLocation, registry.QUERY_VALUE|view)
			if e != nil {
				continue
			}
			names, _ := k.ReadValueNames(-1)
			for _, name := range names {
				cmd, typ, e := k.GetStringValue(name)
				if e == nil && name != "" && cmd != "" {
					add(group, name, cmd, fmt.Sprint(typ))
				}
			}
			k.Close()
		}
		if path, e := w.KnownFolderPath(src.folder, 0); e == nil {
			files, _ := os.ReadDir(path)
			for _, f := range files {
				if f.IsDir() || strings.EqualFold(f.Name(), "desktop.ini") {
					continue
				}
				info, e := f.Info()
				if e != nil {
					continue
				}
				add("Startup", f.Name(), filepath.Join(path, f.Name()), fmt.Sprintf("%d:%d", info.Size(), info.ModTime().UnixNano()))
			}
		}
	}
	return out
}

func (a *App) StartupItems() []StartupItem {
	records := scanStartup(false)
	items := make([]StartupItem, 0, len(records))
	for _, r := range records {
		items = append(items, r.StartupItem)
	}
	return items
}

func writeApproval(r startupRecord, enable bool) error {
	group := approvalGroup(r.Source)
	if group == "" || r.Revision == "" {
		return errStartupUnsupported
	}
	var root registry.Key
	switch r.Scope {
	case "user":
		root = registry.CURRENT_USER
	case "all":
		root = registry.LOCAL_MACHINE
	default:
		return errStartupUnsupported
	}
	k, _, e := registry.CreateKey(root, approvalLocation+group, registry.QUERY_VALUE|registry.SET_VALUE|registry.WOW64_64KEY)
	if e != nil {
		return e
	}
	defer k.Close()
	return writeApprovalValue(k, r, enable)
}

func writeApprovalValue(k registry.Key, r startupRecord, enable bool) error {
	previous, e := readApproval(k, r.Name)
	if e != nil {
		return e
	}
	latest := newStartupRecord(r.StartupItem, r.fingerprint, previous, nil)
	if latest.Revision != r.Revision {
		return errStartupChanged
	}
	next, e := approvalBytes(previous, enable, time.Now())
	if e != nil {
		return e
	}
	// Only the Windows approval record changes. Never edit Run, move a shortcut,
	// or execute the command stored in a startup entry.
	return k.SetBinaryValue(r.Name, next)
}

func (a *App) ChangeStartup(revision string, enable bool) error {
	a.startupMu.Lock()
	defer a.startupMu.Unlock()
	scan := func() []startupRecord { return scanStartup(false) }
	err := updateStartup(revision, enable, false, scan, func(item startupRecord, enable bool) error {
		if item.NeedsAdmin {
			return promptMachineStartup(item.Revision, enable)
		}
		return writeApproval(item, enable)
	})
	if errors.Is(err, w.ERROR_ACCESS_DENIED) {
		return errStartupDenied
	}
	if errors.Is(err, w.ERROR_CANCELLED) {
		return errStartupCancel
	}
	return err
}
