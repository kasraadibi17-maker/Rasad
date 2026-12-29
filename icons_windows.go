package main

import (
	"bytes"
	"encoding/base64"
	w "golang.org/x/sys/windows"
	"image"
	"image/png"
	"runtime"
	"strings"
	"unsafe"
)

var extract = w.NewLazySystemDLL("shell32.dll").NewProc("ExtractIconExW")
var gdi = w.NewLazySystemDLL("gdi32.dll")
var createDC = gdi.NewProc("CreateCompatibleDC")
var deleteDC = gdi.NewProc("DeleteDC")
var deleteObject = gdi.NewProc("DeleteObject")
var selectObject = gdi.NewProc("SelectObject")
var createDIB = gdi.NewProc("CreateDIBSection")
var flush = gdi.NewProc("GdiFlush")
var drawIcon = user32.NewProc("DrawIconEx")
var destroyIcon = user32.NewProc("DestroyIcon")

// Only extract embedded icons of verified local process images, never a path supplied by the UI.
func (a *App) Icon(pid uint32, stamp string) string {
	h, e := checkedProcess(pid, stamp, 0)
	if e != nil {
		return ""
	}
	defer w.CloseHandle(h)
	path := imagePath(h)
	if len(path) < 4 || path[1] != ':' || !strings.HasSuffix(strings.ToLower(path), ".exe") || w.GetDriveType(wide(path[:3])) != w.DRIVE_FIXED {
		return ""
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	var icon uintptr
	extract.Call(uintptr(unsafe.Pointer(wide(path))), 0, uintptr(unsafe.Pointer(&icon)), 0, 1)
	if icon == 0 {
		return ""
	}
	defer destroyIcon.Call(icon)
	dc, _, _ := createDC.Call(0)
	if dc == 0 {
		return ""
	}
	defer deleteDC.Call(dc)
	const size = 32
	info := [10]int32{40, size, -size, 32<<16 | 1}
	var ptr *byte
	bmp, _, _ := createDIB.Call(dc, uintptr(unsafe.Pointer(&info[0])), 0, uintptr(unsafe.Pointer(&ptr)), 0, 0)
	if bmp == 0 {
		return ""
	}
	defer deleteObject.Call(bmp)
	old, _, _ := selectObject.Call(dc, bmp)
	defer selectObject.Call(dc, old)
	data := unsafe.Slice(ptr, size*size*4)
	clear(data)
	if ok, _, _ := drawIcon.Call(dc, 0, 0, icon, size, size, 0, 0, 3); ok == 0 {
		return ""
	}
	flush.Call()
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	visible := false
	for i := 0; i < len(data); i += 4 {
		if data[i+3] > 0 {
			visible = true
		}
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = data[i+2], data[i+1], data[i], data[i+3]
	}
	if !visible {
		return ""
	}
	var out bytes.Buffer
	if png.Encode(&out, img) != nil {
		return ""
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(out.Bytes())
}
