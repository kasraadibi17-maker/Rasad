package main

import (
	"bytes"
	"encoding/binary"
	"strings"
	"testing"
)

func TestCoreTimes(t *testing.T) {
	old := []coreTime{{Kernel: 120, Idle: 50, User: 75}, {Kernel: 250, Idle: 150, User: 60}}
	current := []coreTime{{Kernel: 200, Idle: 125, User: 95}, {Kernel: 280, Idle: 175, User: 130}}
	cpu, cores := usage(current, old)
	if cpu != 50 || len(cores) != 2 || cores[0] != 25 || cores[1] != 75 {
		t.Fatal(cpu, cores)
	}
	if x, _ := usage(current, nil); x != 0 {
		t.Fatal(x)
	}
	if x, _ := usage(old, current); x != 0 {
		t.Fatal(x)
	}
}
func TestProcessRatesAndPIDReuse(t *testing.T) {
	prev := counts{42, 10, 150, 300}
	now := counts{42, 20000010, 1150, 600}
	var p Process
	p.rates(now, prev, 2, 4)
	if p.CPU != 25 || p.Read != 500 || p.Write != 150 {
		t.Fatal(p)
	}
	p = Process{}
	now.start = 43
	p.rates(now, prev, 2, 4)
	if p.CPU != 0 || p.Read != 0 || p.Write != 0 {
		t.Fatal(p)
	}
	if perSecond(-3, 4) != 0 || percent(200, 100) != 100 {
		t.Fatal("counter bounds")
	}
}
func TestCSV(t *testing.T) {
	var buf bytes.Buffer
	if e := writeCSV(&buf, [][]string{{"پردازش", "a,b", " =1+1", "@thing", "\n-2", "x+y"}}); e != nil {
		t.Fatal(e)
	}
	if s := buf.String(); !strings.HasPrefix(s, "\uFEFFپردازش,\"a,b\",' =1+1,'@thing,\"'\r\n-2\",x+y\r\n") {
		t.Fatalf("%q", s)
	}
	if !validCSVPath("data.CSV") || validCSVPath("x.csv.exe") || validCSVPath("x.exe:foo.csv") {
		t.Fatal("extension")
	}
}
func TestConnectionParsing(t *testing.T) {
	for _, test := range []struct {
		tcp, v6  bool
		n        int
		expected string
	}{
		{true, false, 24, "127.0.0.1:443"}, {false, false, 12, "127.0.0.1:443"}, {false, true, 28, "[::1]:443"}, {true, true, 56, "[::1]:443"},
	} {
		b := make([]byte, test.n+4)
		b[0] = 1
		r := b[4:]
		ip := r
		if test.tcp {
			if !test.v6 {
				r[0] = 5
				ip = r[4:]
			} else {
				r[48] = 5
			}
		}
		if test.v6 {
			ip[15] = 1
			binary.BigEndian.PutUint16(ip[20:], 443)
		} else {
			ip[0] = 127
			ip[3] = 1
			binary.BigEndian.PutUint16(ip[4:], 443)
		}
		binary.LittleEndian.PutUint32(r[len(r)-4:], 3421)
		rows, e := decodeTable(b, test.tcp, test.v6)
		if e != nil || len(rows) != 1 || rows[0].Local != test.expected || rows[0].PID != 3421 || test.tcp && rows[0].State != "ESTABLISHED" {
			t.Fatal(rows, e)
		}
		if _, e := decodeTable(b[:len(b)-1], test.tcp, test.v6); e == nil {
			t.Error("short row accepted")
		}
	}
}
