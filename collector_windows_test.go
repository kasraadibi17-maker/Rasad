package main

import (
	"testing"
	"time"
)

// Read-only integration smoke test for native Windows. Does not change defaults,
// stop processes, change priorities, or alter services.
func TestWindowsSample(t *testing.T) {
	a := new(App)
	defer a.monitor.counters.close()
	m := a.Info()
	if _, e := a.Sample(); e != nil {
		t.Fatal(e)
	}
	time.Sleep(time.Second)
	s, e := a.Sample()
	if e != nil || s.Total == 0 || len(s.Cores) == 0 || len(s.Processes) == 0 {
		t.Fatal("invalid Windows sample", e)
	}
	found := false
	for _, p := range s.Processes {
		if int(p.PID) != m.PID {
			continue
		}
		found = true
		d, e := a.Details(p.PID, p.Stamp)
		if e != nil || d.Manageable || d.Path == "" {
			t.Fatal("self protection or identity failure", e)
		}
		if _, e := a.Details(p.PID, "0"); e == nil {
			t.Fatal("stale PID accepted")
		}
	}
	if !found {
		t.Fatal("own process missing")
	}
	if _, e = a.Connections(); e != nil {
		t.Error(e)
	}
	if _, e = a.Services(); e != nil {
		t.Error(e)
	}
	if _, e = a.Sessions(); e != nil {
		t.Error(e)
	}
	if _, e = a.DefaultState(); e != nil {
		t.Error(e)
	}
	a.StartupItems()
}
