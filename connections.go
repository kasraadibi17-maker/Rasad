package main

import (
	"encoding/binary"
	"fmt"
	"net/netip"
	"strconv"
)

type Connection struct {
	Protocol, Local, Remote, State string
	PID                            uint32
}

var states = []string{"", "CLOSED", "LISTEN", "SYN SENT", "SYN RECEIVED", "ESTABLISHED", "FIN WAIT 1", "FIN WAIT 2", "CLOSE WAIT", "CLOSING", "LAST ACK", "TIME WAIT", "DELETE TCB"}

func decodeTable(data []byte, tcp, v6 bool) ([]Connection, error) {
	if len(data) < 4 {
		return nil, fmt.Errorf("short table")
	}
	n := int(binary.LittleEndian.Uint32(data))
	size := 12
	if tcp {
		size = 24
	}
	if v6 {
		size = 28
		if tcp {
			size = 56
		}
	}
	if n > (len(data)-4)/size {
		return nil, fmt.Errorf("short connection rows")
	}
	rows := make([]Connection, 0, n)
	for k := 0; k < n; k++ {
		b := data[4+k*size : 4+(k+1)*size]
		read := func(off int) uint32 { return binary.LittleEndian.Uint32(b[off:]) }
		addr := func(off int) string {
			width := 4
			if v6 {
				width = 16
			}
			ip, _ := netip.AddrFromSlice(b[off : off+width])
			if v6 {
				if zone := read(off + 16); zone != 0 {
					ip = ip.WithZone(strconv.Itoa(int(zone)))
				}
				width += 4
			}
			return netip.AddrPortFrom(ip, binary.BigEndian.Uint16(b[off+width:])).String()
		}
		row := Connection{Protocol: "UDP", PID: read(size - 4), State: "BOUND", Remote: "—"}
		if tcp {
			row.Protocol = "TCP"
			st := read(0)
			if v6 {
				st = read(48)
				row.Local = addr(0)
				row.Remote = addr(24)
			} else {
				row.Local = addr(4)
				row.Remote = addr(12)
			}
			if st == 2 {
				row.Remote = "—"
			}
			if st < uint32(len(states)) {
				row.State = states[st]
			}
		} else {
			row.Local = addr(0)
		}
		if v6 {
			row.Protocol += "v6"
		} else {
			row.Protocol += "v4"
		}
		rows = append(rows, row)
	}
	return rows, nil
}
