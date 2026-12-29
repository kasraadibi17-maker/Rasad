package main

import (
	"bytes"
	"fmt"
	"github.com/wailsapp/go-webview2/webviewloader"
	w "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
	"os"
	"path/filepath"
	"rasad/internal/defaults"
)

// Windows has no file association for Task Manager. The optional replacement
// is strictly limited to this interactive UI at its fixed Program Files path.
// There is no unattended setup, user-supplied target, or argument forwarding.
const installFlag = "--rasad-default-dialog"
const restoreFlag = "--restore-windows"

func showError(e error) {
	w.MessageBox(0, wide(e.Error()), wide("Rasad · رصد"), w.MB_OK|w.MB_ICONERROR|w.MB_SETFOREGROUND)
}
func (a *App) DefaultState() (string, error) { return defaults.State() }
func (a *App) RequestDefault(enable bool) error {
	self, e := os.Executable()
	if e != nil {
		return e
	}
	flag := restoreFlag
	if enable {
		flag = installFlag
	}
	sys, e := w.GetSystemDirectory()
	if e != nil {
		return e
	}
	return w.ShellExecute(0, wide("runas"), wide(self), wide(flag), wide(sys), w.SW_SHOWNORMAL)
}

// Native confirmation and recovery both work without a WebView.
func integrationDialog() bool {
	if len(os.Args) != 2 || (os.Args[1] != installFlag && os.Args[1] != restoreFlag) {
		return false
	}
	enable := os.Args[1] == installFlag
	if !w.GetCurrentProcessToken().IsElevated() {
		if e := new(App).RequestDefault(enable); e != nil {
			showError(e)
		}
		return true
	}
	dst, e := defaults.InstallPath()
	if e != nil {
		showError(e)
		return true
	}
	msg := "Restore Windows Task Manager for all users?\nبازگردانی تسک منیجر ویندوز برای همهٔ کاربران؟"
	if enable {
		msg = "Make Rasad the Task Manager for ALL users, including Ctrl+Shift+Esc?\nThis installs a copy in Program Files and changes the Windows Task Manager launch setting. Keep the copy in place until you restore Windows Task Manager.\n\nرصد به‌عنوان مدیر وظایف همهٔ کاربران تنظیم شود؟ قبل از حذف، تنظیم پیش‌فرض را برگردانید."
	}
	ans, _ := w.MessageBox(0, wide(msg+"\n\n"+dst), wide("Rasad · رصد"), w.MB_YESNO|w.MB_ICONWARNING|w.MB_DEFBUTTON2|w.MB_SETFOREGROUND)
	if ans != 6 {
		return true
	}
	if e := configureDefault(enable, dst); e != nil {
		showError(e)
		return true
	}
	msg = "Windows Task Manager restored.\nمدیر وظایف ویندوز بازگردانده شد."
	if enable {
		msg = "Rasad is now the default.\nرصد اکنون مدیر وظایف پیش‌فرض است."
	}
	w.MessageBox(0, wide(msg), wide("Rasad · رصد"), w.MB_OK|w.MB_ICONINFORMATION|w.MB_SETFOREGROUND)
	return true
}

func configureDefault(enable bool, dst string) error {
	before, e := new(App).DefaultState()
	if e != nil {
		return e
	}
	if before == "other" {
		return fmt.Errorf("Another replacement is configured. No changes were made.")
	}
	if (before == "rasad") == enable {
		return nil
	}
	if !enable {
		return defaults.Restore()
	}
	{
		v, e := webviewloader.GetAvailableCoreWebView2BrowserVersionString("")
		if e != nil || v == "" {
			return fmt.Errorf("Microsoft Edge WebView2 Runtime is required")
		}
		if _, e := new(collector).snapshotForSetup(); e != nil {
			return e
		}
		if e := installCopy(dst); e != nil {
			return e
		}
	}
	k, _, e := registry.CreateKey(registry.LOCAL_MACHINE, defaults.Key, registry.QUERY_VALUE|registry.SET_VALUE|registry.WOW64_64KEY)
	if e != nil {
		return e
	}
	defer k.Close()
	current, e := defaults.Registration(k, dst)
	if e != nil {
		return e
	}
	if current != before {
		return fmt.Errorf("Task Manager setting changed. Please try again.")
	}
	return k.SetStringValue("Debugger", defaults.Command(dst))
}
func (m *collector) snapshotForSetup() (Sample, error) { defer m.counters.close(); return m.snapshot() }

func installCopy(dst string) error {
	self, e := os.Executable()
	if e != nil {
		return e
	}
	payload, e := os.ReadFile(self)
	if e != nil {
		return e
	}
	dir := filepath.Dir(dst)
	if err := os.Mkdir(dir, 0755); err != nil {
		if !os.IsExist(err) {
			return err
		}
		for _, check := range []string{dir, dst} {
			attr, e := w.GetFileAttributes(wide(check))
			if e != nil || attr&w.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
				return fmt.Errorf("Check the existing Rasad installation at %s", dir)
			}
		}
		old, e := os.ReadFile(dst)
		if e != nil || !bytes.Equal(old, payload) {
			return fmt.Errorf("Existing files will not be overwritten. Check %s", dir)
		}
		return nil
	}
	f, e := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0755)
	if e != nil {
		return e
	}
	_, e = f.Write(payload)
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e == nil {
		e = ce
	}
	if e != nil {
		return e
	}
	copyData, e := os.ReadFile(dst)
	if e != nil {
		return e
	}
	if !bytes.Equal(copyData, payload) {
		return fmt.Errorf("Copy verification failed")
	}
	return nil
}
