package defaults

import (
	"errors"
	"fmt"
	"path/filepath"

	w "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const Key = `SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe`

func InstallPath() (string, error) {
	dir, e := w.KnownFolderPath(w.FOLDERID_ProgramFiles, 0)
	if e != nil {
		return "", e
	}
	return filepath.Join(dir, "Rasad Task Manager", "Rasad.exe"), nil
}
func Registration(k registry.Key, path string) (string, error) {
	old, kind, e := k.GetStringValue("Debugger")
	if errors.Is(e, registry.ErrNotExist) {
		return "windows", nil
	}
	if e != nil {
		return "", e
	}
	if kind == registry.SZ && IsRasad(old, path) {
		return "rasad", nil
	}
	return "other", nil
}
func State() (string, error) {
	dst, e := InstallPath()
	if e != nil {
		return "", e
	}
	k, e := registry.OpenKey(registry.LOCAL_MACHINE, Key, registry.QUERY_VALUE|registry.WOW64_64KEY)
	if errors.Is(e, registry.ErrNotExist) {
		return "windows", nil
	}
	if e != nil {
		return "", e
	}
	defer k.Close()
	return Registration(k, dst)
}

// Restore only our own exact value. Never delete a key or another app's setting.
func Restore() error {
	path, e := InstallPath()
	if e != nil {
		return e
	}
	k, e := registry.OpenKey(registry.LOCAL_MACHINE, Key, registry.QUERY_VALUE|registry.SET_VALUE|registry.WOW64_64KEY)
	if errors.Is(e, registry.ErrNotExist) {
		return nil
	}
	if e != nil {
		return e
	}
	defer k.Close()
	state, e := Registration(k, path)
	if e != nil {
		return e
	}
	switch state {
	case "windows":
		return nil
	case "rasad":
		return k.DeleteValue("Debugger")
	default:
		return fmt.Errorf("Another replacement is active. No changes were made.")
	}
}
