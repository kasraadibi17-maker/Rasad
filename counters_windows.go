package main

import (
	w "golang.org/x/sys/windows"
	"math"
	"strings"
	"unsafe"
)

var pdh = w.NewLazySystemDLL("pdh.dll")
var pdhOpen = pdh.NewProc("PdhOpenQueryW")
var pdhClose = pdh.NewProc("PdhCloseQuery")
var pdhAdd = pdh.NewProc("PdhAddEnglishCounterW")
var pdhCollect = pdh.NewProc("PdhCollectQueryData")
var pdhValue = pdh.NewProc("PdhGetFormattedCounterValue")
var pdhArray = pdh.NewProc("PdhGetFormattedCounterArrayW")

type pdhQuery struct{ handle, read, write, gpu uintptr }
type pdhValueData struct {
	Status, Pad uint32
	Value       float64
}
type pdhItem struct {
	Name *uint16
	Data pdhValueData
}

const formatDouble = 0x200 | 0x8000

func (q *pdhQuery) close() {
	if q.handle != 0 {
		pdhClose.Call(q.handle)
		*q = pdhQuery{}
	}
}
func (q *pdhQuery) add(path string) uintptr {
	var h uintptr
	if r, _, _ := pdhAdd.Call(q.handle, uintptr(unsafe.Pointer(wide(path))), 0, uintptr(unsafe.Pointer(&h))); r != 0 {
		return 0
	}
	return h
}
func (q *pdhQuery) sample() (float64, float64, float64) {
	if q.handle == 0 {
		if r, _, _ := pdhOpen.Call(0, 0, uintptr(unsafe.Pointer(&q.handle))); r != 0 {
			return -1, -1, -1
		}
		q.read = q.add(`\PhysicalDisk(_Total)\Disk Read Bytes/sec`)
		q.write = q.add(`\PhysicalDisk(_Total)\Disk Write Bytes/sec`)
		q.gpu = q.add(`\GPU Engine(*)\Utilization Percentage`)
	}
	if r, _, _ := pdhCollect.Call(q.handle); r != 0 {
		return -1, -1, -1
	}
	return number(q.read), number(q.write), busiest(q.gpu)
}
func number(h uintptr) float64 {
	if h == 0 {
		return -1
	}
	var v pdhValueData
	r, _, _ := pdhValue.Call(h, formatDouble, 0, uintptr(unsafe.Pointer(&v)))
	if r != 0 || v.Status > 1 || math.IsNaN(v.Value) || math.IsInf(v.Value, 0) {
		return -1
	}
	return math.Max(0, v.Value)
}

// Sum client utilization on the same physical adapter and engine, then
// report the busiest engine. Different engines can execute concurrently.
func busiest(h uintptr) float64 {
	if h == 0 {
		return -1
	}
	var n, sz uint32
	pdhArray.Call(h, formatDouble, uintptr(unsafe.Pointer(&sz)), uintptr(unsafe.Pointer(&n)), 0)
	if sz == 0 || sz > 32<<20 {
		return -1
	}
	b := make([]byte, sz)
	r, _, _ := pdhArray.Call(h, formatDouble, uintptr(unsafe.Pointer(&sz)), uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&b[0])))
	if r != 0 || int(n)*int(unsafe.Sizeof(pdhItem{})) > len(b) {
		return -1
	}
	loads := map[string]float64{}
	peak := -1.0
	for _, item := range unsafe.Slice((*pdhItem)(unsafe.Pointer(&b[0])), n) {
		v := item.Data.Value
		if item.Data.Status > 1 || math.IsNaN(v) || math.IsInf(v, 0) {
			continue
		}
		name := w.UTF16PtrToString(item.Name)
		if i := strings.Index(name, "luid_"); i >= 0 {
			name = name[i:]
		}
		loads[name] += math.Max(0, v)
		peak = math.Max(peak, loads[name])
	}
	return math.Min(100, peak)
}
