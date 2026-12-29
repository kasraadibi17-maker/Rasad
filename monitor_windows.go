package main

import (
	"fmt"
	w "golang.org/x/sys/windows"
	"os"
	"runtime"
	"strconv"
	"time"
	"unsafe"
)

type collector struct {
	last      time.Time
	processes map[uint32]counts
	cores     []coreTime
	links     map[uint64]Link
	counters  pdhQuery
	buf       []byte
}

var user32 = w.NewLazySystemDLL("user32.dll")
var kernel = w.NewLazySystemDLL("kernel32.dll")
var enumWindows = user32.NewProc("EnumWindows")
var visible = user32.NewProc("IsWindowVisible")
var titleLength = user32.NewProc("GetWindowTextLengthW")
var windowPID = user32.NewProc("GetWindowThreadProcessId")
var globalMemory = kernel.NewProc("GlobalMemoryStatusEx")

type memoryStatus struct {
	Length, Load                                                                     uint32
	TotalPhys, AvailPhys, TotalPage, AvailPage, TotalVirtual, AvailVirtual, Extended uint64
}

// The callback runs synchronously on the enumerating thread.
var windowCallback = w.NewCallback(func(hwnd uintptr, ctx *map[uint32]bool) uintptr {
	if ok, _, _ := visible.Call(hwnd); ok != 0 {
		if n, _, _ := titleLength.Call(hwnd); n > 0 {
			var pid uint32
			windowPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
			(*ctx)[pid] = true
		}
	}
	return 1
})

func (a *App) Sample() (Sample, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.monitor.snapshot()
}
func (m *collector) snapshot() (Sample, error) {
	now := time.Now()
	seconds := now.Sub(m.last).Seconds()
	s := Sample{At: now.UnixMilli(), UpTime: int64(w.DurationSinceBoot() / time.Second), Links: []Link{}, Processes: []Process{}}
	var mem memoryStatus
	mem.Length = uint32(unsafe.Sizeof(mem))
	if r, _, e := globalMemory.Call(uintptr(unsafe.Pointer(&mem))); r == 0 {
		return s, e
	}
	s.Total = mem.TotalPhys
	s.Available = mem.AvailPhys
	s.Limit = mem.TotalPage
	s.Commit = mem.TotalPage - mem.AvailPage
	cores := make([]coreTime, max(256, runtime.NumCPU()))
	var n uint32
	if e := w.NtQuerySystemInformation(w.SystemProcessorPerformanceInformation, unsafe.Pointer(&cores[0]), uint32(len(cores))*uint32(unsafe.Sizeof(cores[0])), &n); e != nil {
		return s, e
	}
	cores = cores[:n/uint32(unsafe.Sizeof(cores[0]))]
	s.CPU, s.Cores = usage(cores, m.cores)
	apps := map[uint32]bool{}
	enumWindows.Call(windowCallback, uintptr(unsafe.Pointer(&apps)))
	if len(m.buf) == 0 {
		m.buf = make([]byte, 1<<20)
	}
	for {
		e := w.NtQuerySystemInformation(w.SystemProcessInformation, unsafe.Pointer(&m.buf[0]), uint32(len(m.buf)), &n)
		if e == nil {
			break
		}
		if e != w.STATUS_INFO_LENGTH_MISMATCH || len(m.buf) >= 128<<20 {
			return s, e
		}
		m.buf = make([]byte, max(len(m.buf)*2, int(n)+65536))
	}
	fresh := make(map[uint32]counts, len(m.processes))
	for pos := 0; ; {
		if pos+int(unsafe.Sizeof(w.SYSTEM_PROCESS_INFORMATION{})) > len(m.buf) {
			return s, fmt.Errorf("invalid process buffer")
		}
		entry := (*w.SYSTEM_PROCESS_INFORMATION)(unsafe.Pointer(&m.buf[pos]))
		pid := uint32(entry.UniqueProcessID)
		if pid != 0 {
			kind := "background"
			if apps[pid] {
				kind = "apps"
			} else if entry.SessionID == 0 || pid == 4 {
				kind = "system"
			}
			name := entry.ImageName.String()
			if name == "" {
				name = fmt.Sprintf("PID %d", pid)
			}
			c := counts{entry.CreateTime, entry.KernelTime + entry.UserTime, entry.ReadTransferCount, entry.WriteTransferCount}
			p := Process{PID: pid, Name: name, Parent: uint32(entry.InheritedFromUniqueProcessID), Kind: kind, Session: entry.SessionID,
				Stamp: strconv.FormatInt(c.start, 10), Created: c.start/10000 - 11644473600000, CPUTime: c.cpu / 10000,
				Memory: int64(entry.WorkingSetSize), Private: int64(entry.PrivatePageCount), Peak: int64(entry.PeakWorkingSetSize),
				Threads: entry.NumberOfThreads, Handles: entry.HandleCount}
			if last, ok := m.processes[pid]; ok {
				p.rates(c, last, seconds, len(cores))
			}
			fresh[pid] = c
			s.Processes = append(s.Processes, p)
		}
		if entry.NextEntryOffset == 0 {
			break
		}
		pos += int(entry.NextEntryOffset)
	}
	m.processes = fresh
	m.last = now
	m.cores = cores
	m.network(&s, seconds)
	s.Read, s.Write, s.GPU = m.counters.sample()
	return s, nil
}

func (m *collector) network(s *Sample, seconds float64) {
	var t *w.MibIfTable2
	if e := w.GetIfTable2Ex(w.MibIfTableNormal, &t); e != nil {
		s.Down = -1
		s.Up = -1
		m.links = nil
		return
	}
	defer w.FreeMibTable(unsafe.Pointer(t))
	fresh := map[uint64]Link{}
	for _, v := range unsafe.Slice(&t.Table[0], t.NumEntries) {
		if v.OperStatus != 1 || v.Type == w.IF_TYPE_SOFTWARE_LOOPBACK || v.Type == w.IF_TYPE_TUNNEL {
			continue
		}
		l := Link{Name: w.UTF16ToString(v.Alias[:]), In: v.InOctets, Out: v.OutOctets}
		if last, ok := m.links[v.InterfaceLuid]; ok {
			l.Down = perSecond(int64(l.In)-int64(last.In), seconds)
			l.Up = perSecond(int64(l.Out)-int64(last.Out), seconds)
		}
		s.Down += l.Down
		s.Up += l.Up
		fresh[v.InterfaceLuid] = l
		s.Links = append(s.Links, l)
	}
	m.links = fresh
}

type Details struct {
	Path, Priority, User string
	Manageable           bool
}

var priorities = map[string]uint32{"idle": w.IDLE_PRIORITY_CLASS, "below": w.BELOW_NORMAL_PRIORITY_CLASS, "normal": w.NORMAL_PRIORITY_CLASS, "above": w.ABOVE_NORMAL_PRIORITY_CLASS, "high": w.HIGH_PRIORITY_CLASS}
var isCritical = kernel.NewProc("IsProcessCritical")

func checkedProcess(pid uint32, stamp string, rights uint32) (w.Handle, error) {
	h, e := w.OpenProcess(w.PROCESS_QUERY_LIMITED_INFORMATION|rights, false, pid)
	if e != nil {
		return 0, e
	}
	var created, exit, k, u w.Filetime
	e = w.GetProcessTimes(h, &created, &exit, &k, &u)
	if e == nil && strconv.FormatUint(uint64(created.HighDateTime)<<32|uint64(created.LowDateTime), 10) != stamp {
		e = fmt.Errorf("process changed · refresh")
	}
	if e != nil {
		w.CloseHandle(h)
		return 0, e
	}
	return h, nil
}
func canManage(h w.Handle, pid uint32) bool {
	if pid <= 4 || pid == uint32(os.Getpid()) {
		return false
	}
	var critical uint32
	ok, _, _ := isCritical.Call(uintptr(h), uintptr(unsafe.Pointer(&critical)))
	return ok != 0 && critical == 0
}
func imagePath(h w.Handle) string {
	b := make([]uint16, 32768)
	n := uint32(len(b))
	if w.QueryFullProcessImageName(h, 0, &b[0], &n) != nil {
		return ""
	}
	return w.UTF16ToString(b[:n])
}
func (a *App) Details(pid uint32, stamp string) (Details, error) {
	h, e := checkedProcess(pid, stamp, 0)
	if e != nil {
		return Details{}, e
	}
	defer w.CloseHandle(h)
	d := Details{Path: imagePath(h), Manageable: canManage(h, pid)}
	if v, e := w.GetPriorityClass(h); e == nil {
		for k, i := range priorities {
			if i == v {
				d.Priority = k
			}
		}
	}
	var tok w.Token
	if w.OpenProcessToken(h, w.TOKEN_QUERY, &tok) == nil {
		defer tok.Close()
		if u, e := tok.GetTokenUser(); e == nil {
			if user, domain, _, e := u.User.Sid.LookupAccount(""); e == nil {
				d.User = domain + "\\" + user
			}
		}
	}
	return d, nil
}

func (a *App) ChangeProcess(pid uint32, stamp, action string) error {
	rights := uint32(w.PROCESS_SET_INFORMATION)
	if action == "end" {
		rights = w.PROCESS_TERMINATE
	}
	if action == "folder" {
		rights = 0
	}
	h, e := checkedProcess(pid, stamp, rights)
	if e != nil {
		return e
	}
	defer w.CloseHandle(h)
	if action == "folder" {
		path := imagePath(h)
		if path == "" {
			return w.ERROR_ACCESS_DENIED
		}
		return openFolder(path)
	}
	if !canManage(h, pid) {
		return w.ERROR_ACCESS_DENIED
	}
	if action == "end" {
		return w.TerminateProcess(h, 1)
	}
	if v, ok := priorities[action]; ok {
		return w.SetPriorityClass(h, v)
	}
	return w.ERROR_INVALID_PARAMETER
}
