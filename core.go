package main

import (
	"encoding/csv"
	"io"
	"math"
	"path/filepath"
	"strings"
)

type Process struct {
	PID, Parent, Threads, Handles, Session  uint32
	Name, Stamp, Kind                       string
	Created, Memory, Private, Peak, CPUTime int64
	CPU, Read, Write                        float64
}
type counts struct{ start, cpu, read, write int64 }
type coreTime struct {
	Idle, Kernel, User, DPC, Interrupt int64
	Interrupts, Pad                    uint32
}
type Link struct {
	Name     string
	In, Out  uint64
	Down, Up float64
}
type Sample struct {
	At, UpTime                      int64
	CPU, GPU, Read, Write, Down, Up float64
	Total, Available, Commit, Limit uint64
	Cores                           []float64
	Links                           []Link
	Processes                       []Process
}

func percent(n, d float64) float64 {
	if d <= 0 {
		return 0
	}
	return math.Min(100, math.Max(0, 100*n/d))
}
func perSecond(delta int64, secs float64) float64 {
	if delta < 0 || secs <= 0 {
		return 0
	}
	return float64(delta) / secs
}
func usage(current, previous []coreTime) (float64, []float64) {
	cores := make([]float64, len(current))
	if len(previous) != len(current) {
		return 0, cores
	}
	var busy, total int64
	for i, c := range current {
		p := previous[i]
		dur := c.Kernel - p.Kernel + c.User - p.User
		used := dur - (c.Idle - p.Idle)
		cores[i] = percent(float64(used), float64(dur))
		busy += used
		total += dur
	}
	return percent(float64(busy), float64(total)), cores
}
func (p *Process) rates(c, prev counts, seconds float64, cores int) {
	if c.start != prev.start || seconds <= 0 {
		return
	}
	p.CPU = percent(float64(c.cpu-prev.cpu), seconds*1e7*float64(cores))
	p.Read = perSecond(c.read-prev.read, seconds)
	p.Write = perSecond(c.write-prev.write, seconds)
}
func validCSVPath(path string) bool {
	return strings.EqualFold(filepath.Ext(path), ".csv") && !strings.Contains(filepath.Base(path), ":")
}
func writeCSV(f io.Writer, rows [][]string) error {
	if _, e := io.WriteString(f, "\uFEFF"); e != nil {
		return e
	}
	out := csv.NewWriter(f)
	out.UseCRLF = true
	for _, row := range rows {
		cells := append([]string(nil), row...)
		for i, v := range cells {
			if x := strings.TrimSpace(v); x != "" && strings.ContainsAny(x[:1], "=+-@") {
				cells[i] = "'" + v
			}
		}
		if e := out.Write(cells); e != nil {
			return e
		}
	}
	out.Flush()
	return out.Error()
}
