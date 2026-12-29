// Standalone recovery for installations where Rasad or WebView2 won't start.
package main

import (
	w "golang.org/x/sys/windows"
	"rasad/internal/defaults"
)

func message(text string, flags uint32) int32 {
	n, _ := w.MessageBox(0, w.StringToUTF16Ptr(text), w.StringToUTF16Ptr("Rasad · Recovery"), flags|w.MB_SETFOREGROUND)
	return n
}
func main() {
	if message("Restore Windows Task Manager for all users?\n\nمدیر وظایف اصلی ویندوز برای همهٔ کاربران بازگردانده شود؟", w.MB_ICONWARNING|w.MB_YESNO|w.MB_DEFBUTTON2) != 6 {
		return
	}
	if e := defaults.Restore(); e != nil {
		message(e.Error(), w.MB_ICONERROR)
		return
	}
	message("Windows Task Manager is the default.\n\nمدیر وظایف ویندوز پیش‌فرض است.", w.MB_ICONINFORMATION)
}
