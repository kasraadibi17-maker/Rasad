package main

import (
	"context"
	"embed"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"unsafe"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	optwin "github.com/wailsapp/wails/v2/pkg/options/windows"
	wr "github.com/wailsapp/wails/v2/pkg/runtime"
	w "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

//go:embed all:dist
var assets embed.FS

type App struct {
	ctx       context.Context
	mu        sync.Mutex
	monitor   collector
	startupMu sync.Mutex
}

func wide(s string) *uint16 { return w.StringToUTF16Ptr(s) }

// Limit the initial window to the primary work area in device-independent units.
func initialSize() (int, int) {
	const defaultWidth, defaultHeight = 1350, 860
	var rect [4]int32
	systemParameters := user32.NewProc("SystemParametersInfoW")
	dpiProc := user32.NewProc("GetDpiForSystem")
	if ok, _, _ := systemParameters.Call(0x0030, 0, uintptr(unsafe.Pointer(&rect)), 0); ok == 0 {
		return defaultWidth, defaultHeight
	}
	dpi := 96
	if dpiProc.Find() == nil {
		if n, _, _ := dpiProc.Call(); n != 0 {
			dpi = int(n)
		}
	}
	width := int(rect[2]-rect[0]) * 96 / dpi
	height := int(rect[3]-rect[1]) * 96 / dpi
	return max(780, min(width-24, defaultWidth)), max(540, min(height-24, defaultHeight))
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == startupPromptFlag {
		os.Exit(startupPrompt(os.Args[2:]))
	}
	if integrationDialog() {
		return
	}
	a := &App{}
	ready := make(chan struct{})
	var readyOnce sync.Once
	width, height := initialSize()
	err := wails.Run(&options.App{
		Title: "Rasad | رصد", Width: width, Height: height, MinWidth: 780, MinHeight: 540, Frameless: true,
		AssetServer:      &assetserver.Options{Assets: assets},
		BackgroundColour: options.NewRGB(15, 18, 23),
		Bind:             []interface{}{a},
		Windows:          &optwin.Options{Theme: optwin.Dark, DisablePinchZoom: true, DLLSearchPaths: optwin.DLLSearchSystem32, WindowClassName: "RasadMainWindow"},
		DragAndDrop:      &options.DragAndDrop{DisableWebViewDrop: true},
		OnStartup:        func(ctx context.Context) { a.ctx = ctx },
		OnDomReady:       func(ctx context.Context) { readyOnce.Do(func() { close(ready) }) },
		OnShutdown:       func(ctx context.Context) { a.mu.Lock(); defer a.mu.Unlock(); a.monitor.counters.close() },
		SingleInstanceLock: &options.SingleInstanceLock{UniqueId: "6c4a49a3-4f66-4776-a29a-ef66d24f7eee", OnSecondInstanceLaunch: func(_ options.SecondInstanceData) {
			<-ready
			wr.WindowUnminimise(a.ctx)
			wr.WindowShow(a.ctx)
		}},
	})
	if err != nil {
		showError(err)
		if state, _ := a.DefaultState(); state == "rasad" {
			ans, _ := w.MessageBox(0, wide("Restore Windows Task Manager?\nمدیر وظایف اصلی ویندوز بازگردانده شود؟"), wide("Rasad · Recovery"), w.MB_YESNO|w.MB_ICONWARNING|w.MB_DEFBUTTON2)
			if ans == 6 {
				if e := a.RequestDefault(false); e != nil {
					showError(e)
				}
			}
		}
	}
}

type Machine struct {
	Host, OS, CPU, GPU string
	Elevated           bool
	PID                int
	Drives             []Drive
}
type Drive struct {
	Name       string
	Size, Free uint64
}

func readReg(path, key string) string {
	k, e := registry.OpenKey(registry.LOCAL_MACHINE, path, registry.QUERY_VALUE)
	if e != nil {
		return ""
	}
	defer k.Close()
	v, _, _ := k.GetStringValue(key)
	return v
}

func (a *App) Info() Machine {
	host, _ := os.Hostname()
	v := w.RtlGetVersion()
	ver := "10"
	if v.BuildNumber >= 22000 {
		ver = "11"
	}
	m := Machine{Host: host, OS: fmt.Sprintf("Windows %s · %d", ver, v.BuildNumber), CPU: readReg(`HARDWARE\DESCRIPTION\System\CentralProcessor\0`, "ProcessorNameString"),
		GPU:      readReg(`SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0000`, "DriverDesc"),
		Elevated: w.GetCurrentProcessToken().IsElevated(), PID: os.Getpid(), Drives: []Drive{}}
	mask, _ := w.GetLogicalDrives()
	for i := 0; i < 26; i++ {
		if mask&(1<<i) == 0 {
			continue
		}
		name := fmt.Sprintf("%c:\\", 'A'+i)
		path := wide(name)
		if w.GetDriveType(path) != w.DRIVE_FIXED {
			continue
		}
		d := Drive{Name: name}
		var avail uint64
		if w.GetDiskFreeSpaceEx(path, &avail, &d.Size, &d.Free) == nil && d.Size > 0 {
			m.Drives = append(m.Drives, d)
		}
	}
	return m
}

// Use OS dialogs. No command line from the renderer is executed.
func (a *App) OpenTool(tool string) error {
	sys, e := w.GetSystemDirectory()
	if e != nil {
		return e
	}
	var exe, args string
	switch tool {
	case "run":
		exe = filepath.Join(filepath.Dir(sys), "explorer.exe")
		args = "shell:::{2559a1f3-21d7-11d4-bdaf-00c04f60b9f0}"
	case "startup":
		exe = "ms-settings:startupapps"
	case "services":
		exe = filepath.Join(sys, "services.msc")
	case "resources":
		exe = filepath.Join(sys, "resmon.exe")
	default:
		return fmt.Errorf("unknown tool")
	}
	return w.ShellExecute(0, wide("open"), wide(exe), wide(args), wide(sys), w.SW_SHOWNORMAL)
}

func (a *App) SaveCSV(rows [][]string) (bool, error) {
	dest, e := wr.SaveFileDialog(a.ctx, wr.SaveDialogOptions{Title: "Rasad · CSV", DefaultFilename: "Rasad.csv", Filters: []wr.FileFilter{{DisplayName: "CSV (*.csv)", Pattern: "*.csv"}}})
	if e != nil || dest == "" {
		return false, e
	}
	if filepath.Ext(dest) == "" {
		dest += ".csv"
	}
	if !validCSVPath(dest) {
		return false, fmt.Errorf("choose a .csv file")
	}
	f, e := os.OpenFile(dest, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
	if e != nil {
		return false, e
	}
	e = writeCSV(f, rows)
	ce := f.Close()
	if e == nil {
		e = ce
	}
	return e == nil, e
}
