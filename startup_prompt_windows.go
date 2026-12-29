package main

import (
	"errors"
	"fmt"
	"os"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	w "golang.org/x/sys/windows"
)

const startupPromptFlag = "--rasad-confirm-shared-startup"
const (
	promptOK         = 0
	promptCancelled  = 10
	promptStale      = 11
	promptDenied     = 12
	promptUnverified = 13
	promptFailed     = 14
)

// Only a revision generated from an existing machine entry is passed across
// UAC. Re-enumerate locally and confirm the actual item in the privileged UI.
func startupPrompt(args []string) int {
	if !w.GetCurrentProcessToken().IsElevated() || len(args) != 2 || (args[0] != "enable" && args[0] != "disable") {
		return promptDenied
	}
	enable := args[0] == "enable"
	revision := args[1]
	scan := func() []startupRecord { return scanStartup(true) }
	item, e := findStartup(scan(), revision, enable, true)
	if e != nil {
		return promptStale
	}
	label := "Disable at sign-in for all users?\nاجرای خودکار برای همهٔ کاربران غیرفعال شود؟"
	if enable {
		label = "Enable at sign-in for all users?\nاجرای خودکار برای همهٔ کاربران فعال شود؟"
	}
	clean := func(v string) string { return strings.Join(strings.Fields(v), " ") }
	question := fmt.Sprintf("%s\n\n%s · %s\n%s", label, clean(item.Name), item.Source, clean(item.Command))
	if len([]rune(question)) > 1800 {
		return promptFailed
	}
	answer, _ := w.MessageBox(0, wide(question), wide("Rasad · Startup apps"), w.MB_ICONQUESTION|w.MB_YESNO|w.MB_DEFBUTTON2|w.MB_SETFOREGROUND|w.MB_TOPMOST)
	if answer != 6 {
		return promptCancelled
	}
	e = updateStartup(revision, enable, true, scan, writeApproval)
	switch {
	case e == nil:
		return promptOK
	case errors.Is(e, errStartupChanged):
		return promptStale
	case errors.Is(e, w.ERROR_ACCESS_DENIED):
		return promptDenied
	case errors.Is(e, errStartupVerify):
		return promptUnverified
	default:
		return promptFailed
	}
}

// SHELLEXECUTEINFOW (Win64). Waiting for the exact process is necessary:
// ShellExecute alone cannot distinguish a completed change from cancellation.
type startupExecuteInfo struct {
	size, mask              uint32
	owner                   w.HWND
	verb, file, params, dir *uint16
	show                    int32
	instance                w.Handle
	idList                  uintptr
	class                   *uint16
	key                     w.Handle
	hotkey                  uint32
	icon, process           w.Handle
}

var shellExecuteStartup = w.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")

func promptMachineStartup(revision string, enable bool) error {
	self, e := os.Executable()
	if e != nil {
		return e
	}
	system, e := w.GetSystemDirectory()
	if e != nil {
		return e
	}
	action := "disable"
	if enable {
		action = "enable"
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if initErr := w.CoInitializeEx(0, w.COINIT_APARTMENTTHREADED); initErr == nil || initErr == syscall.Errno(1) {
		defer w.CoUninitialize()
	}
	const noCloseProcess = 0x40
	const noAsync = 0x100
	const noErrorUI = 0x400
	in := startupExecuteInfo{mask: noCloseProcess | noAsync | noErrorUI, verb: wide("runas"), file: wide(self),
		params: wide(startupPromptFlag + " " + action + " " + revision), dir: wide(system), show: w.SW_SHOWNORMAL}
	in.size = uint32(unsafe.Sizeof(in))
	if ok, _, e := shellExecuteStartup.Call(uintptr(unsafe.Pointer(&in))); ok == 0 {
		return e
	}
	if in.process == 0 {
		return errStartupHelper
	}
	defer w.CloseHandle(in.process)
	if _, e = w.WaitForSingleObject(in.process, w.INFINITE); e != nil {
		return e
	}
	var result uint32
	if e = w.GetExitCodeProcess(in.process, &result); e != nil {
		return e
	}
	switch result {
	case promptOK:
		return nil
	case promptCancelled:
		return errStartupCancel
	case promptStale:
		return errStartupChanged
	case promptDenied:
		return errStartupDenied
	case promptUnverified:
		return errStartupVerify
	default:
		return errStartupHelper
	}
}
