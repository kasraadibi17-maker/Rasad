package main

import (
	"fmt"
	w "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
	"os"
	"path/filepath"
	"strings"
	"unsafe"
)

func openFolder(path string) error {
	sys, e := w.GetSystemDirectory()
	if e != nil {
		return e
	}
	exe := filepath.Join(filepath.Dir(sys), "explorer.exe")
	return w.ShellExecute(0, wide("open"), wide(exe), wide(`/select,"`+path+`"`), wide(sys), w.SW_SHOWNORMAL)
}

var iphlp = w.NewLazySystemDLL("iphlpapi.dll")
var tcpTable = iphlp.NewProc("GetExtendedTcpTable")
var udpTable = iphlp.NewProc("GetExtendedUdpTable")

func (a *App) Connections() ([]Connection, error) {
	all := []Connection{}
	for _, v6 := range []bool{false, true} {
		family := uintptr(w.AF_INET)
		if v6 {
			family = w.AF_INET6
		}
		for _, tcp := range []bool{true, false} {
			table, class := udpTable, uintptr(1)
			if tcp {
				table, class = tcpTable, 5
			}
			var sz uint32 = 65536
			for {
				if sz > 64<<20 {
					return nil, w.ERROR_NOT_ENOUGH_MEMORY
				}
				data := make([]byte, sz)
				r, _, _ := table.Call(uintptr(unsafe.Pointer(&data[0])), uintptr(unsafe.Pointer(&sz)), 1, family, class, 0)
				if r == uintptr(w.ERROR_INSUFFICIENT_BUFFER) {
					sz += 4096
					continue
				}
				if r == uintptr(w.ERROR_NOT_SUPPORTED) {
					break
				}
				if r != 0 {
					return nil, fmt.Errorf("network table: %d", r)
				}
				rows, e := decodeTable(data, tcp, v6)
				if e != nil {
					return nil, e
				}
				all = append(all, rows...)
				break
			}
		}
	}
	return all, nil
}

type Service struct {
	Name, Display string
	State, PID    uint32
	CanStop       bool
}

func (a *App) Services() ([]Service, error) {
	h, e := w.OpenSCManager(nil, nil, w.SC_MANAGER_ENUMERATE_SERVICE)
	if e != nil {
		return nil, e
	}
	defer w.CloseServiceHandle(h)
	out := []Service{}
	var resume uint32
	for {
		b := make([]byte, 256<<10)
		var count, needed uint32
		e = w.EnumServicesStatusEx(h, w.SC_ENUM_PROCESS_INFO, w.SERVICE_WIN32, w.SERVICE_STATE_ALL, &b[0], uint32(len(b)), &needed, &count, &resume, nil)
		if e != nil && (e != w.ERROR_MORE_DATA || count == 0) {
			return nil, e
		}
		for _, item := range unsafe.Slice((*w.ENUM_SERVICE_STATUS_PROCESS)(unsafe.Pointer(&b[0])), count) {
			s := item.ServiceStatusProcess
			out = append(out, Service{w.UTF16PtrToString(item.ServiceName), w.UTF16PtrToString(item.DisplayName), s.CurrentState, s.ProcessId, s.ControlsAccepted&w.SERVICE_ACCEPT_STOP != 0})
		}
		if e == nil {
			break
		}
	}
	return out, nil
}
func (a *App) ChangeService(name string, start bool) error {
	ptr, e := w.UTF16PtrFromString(name)
	if e != nil {
		return e
	}
	h, e := w.OpenSCManager(nil, nil, w.SC_MANAGER_CONNECT)
	if e != nil {
		return e
	}
	defer w.CloseServiceHandle(h)
	right := uint32(w.SERVICE_STOP)
	if start {
		right = w.SERVICE_START
	}
	service, e := w.OpenService(h, ptr, right)
	if e != nil {
		return e
	}
	defer w.CloseServiceHandle(service)
	if start {
		return w.StartService(service, 0, nil)
	}
	var status w.SERVICE_STATUS
	return w.ControlService(service, w.SERVICE_CONTROL_STOP, &status)
}

type StartupItem struct{ Name, Command, Scope, Source, State string }

func (a *App) StartupItems() []StartupItem {
	out := []StartupItem{}
	for _, source := range []struct {
		root   registry.Key
		folder *w.KNOWNFOLDERID
		scope  string
	}{
		{registry.CURRENT_USER, w.FOLDERID_Startup, "user"}, {registry.LOCAL_MACHINE, w.FOLDERID_CommonStartup, "all"},
	} {
		const explorer = `SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\`
		state := func(group, name string) string {
			k, e := registry.OpenKey(source.root, explorer+group, registry.QUERY_VALUE|registry.WOW64_64KEY)
			if e != nil {
				return "unknown"
			}
			defer k.Close()
			b, _, e := k.GetBinaryValue(name)
			if e != nil || len(b) == 0 {
				return "unknown"
			}
			switch b[0] {
			case 2, 6:
				return "enabled"
			case 3, 7:
				return "disabled"
			}
			return "unknown"
		}
		for _, arch := range []uint32{registry.WOW64_64KEY, registry.WOW64_32KEY} {
			group := "Run"
			if arch == registry.WOW64_32KEY {
				if source.root == registry.CURRENT_USER {
					continue
				}
				group = "Run32"
			}
			k, e := registry.OpenKey(source.root, `SOFTWARE\Microsoft\Windows\CurrentVersion\Run`, registry.QUERY_VALUE|arch)
			if e != nil {
				continue
			}
			names, _ := k.ReadValueNames(-1)
			for _, name := range names {
				cmd, _, e := k.GetStringValue(name)
				if e == nil && cmd != "" {
					out = append(out, StartupItem{name, cmd, source.scope, group, state(group, name)})
				}
			}
			k.Close()
		}
		if path, e := w.KnownFolderPath(source.folder, 0); e == nil {
			files, _ := os.ReadDir(path)
			for _, f := range files {
				if !f.IsDir() && !strings.EqualFold(f.Name(), "desktop.ini") {
					out = append(out, StartupItem{f.Name(), filepath.Join(path, f.Name()), source.scope, "Startup", state("StartupFolder", f.Name())})
				}
			}
		}
	}
	return out
}

type Session struct {
	ID, State     uint32
	Station, User string
}

var querySession = w.NewLazySystemDLL("wtsapi32.dll").NewProc("WTSQuerySessionInformationW")

// Only ordinary session display data is needed. No user tokens are requested.
func (a *App) Sessions() ([]Session, error) {
	var table *w.WTS_SESSION_INFO
	var count uint32
	if e := w.WTSEnumerateSessions(0, 0, 1, &table, &count); e != nil {
		return nil, e
	}
	defer w.WTSFreeMemory(uintptr(unsafe.Pointer(table)))
	rows := []Session{}
	for _, v := range unsafe.Slice(table, count) {
		if v.State == w.WTSListen || v.SessionID == 0 {
			continue
		}
		r := Session{ID: v.SessionID, State: v.State, Station: w.UTF16PtrToString(v.WindowStationName)}
		var name *uint16
		var size uint32
		const wtsUserName = 5
		if ok, _, _ := querySession.Call(0, uintptr(v.SessionID), wtsUserName, uintptr(unsafe.Pointer(&name)), uintptr(unsafe.Pointer(&size))); ok != 0 {
			if name != nil {
				r.User = w.UTF16ToString(unsafe.Slice(name, size/2))
				w.WTSFreeMemory(uintptr(unsafe.Pointer(name)))
			}
		}
		rows = append(rows, r)
	}
	return rows, nil
}
