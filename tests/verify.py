"""Verify the actual PE images and their embedded runtime assets."""
from pathlib import Path
import struct
import zipfile
import sys
import hashlib

root = Path(__file__).parent.parent
binaries = {"Rasad.exe": b'asInvoker', "Restore-Windows.exe": b'requireAdministrator'}
for filename, level in binaries.items():
    data = (root / filename).read_bytes()
    assert data[:2] == b'MZ'
    offset = struct.unpack_from('<I', data, 60)[0]
    assert data[offset:offset+4] == b'PE\x00\x00'
    assert struct.unpack_from('<H', data, offset + 4)[0] == 0x8664
    optional = offset + 24
    assert struct.unpack_from('<H', data, optional)[0] == 0x20b
    assert struct.unpack_from('<H', data, optional + 68)[0] == 2
    assert b'requestedExecutionLevel level="' + level + b'"' in data, filename
    assert b'PerMonitorV2' in data or b'permonitorv2' in data
    assert 'Rasad'.encode('utf-16le') in data
    assert "1.1.0".encode("utf-16le") in data
    if filename == "Rasad.exe":
        for path in (root / "dist").rglob("*"):
            if path.is_file():
                assert path.read_bytes() in data, path
        assert b"DESKTOP-ORBIT" not in data
        assert b"ChangeStartup" in data and b"startup-verify" in data
    else:
        assert b'wailsapp/go-webview2' not in data
    print(filename, len(data), level.decode(), hashlib.sha256(data).hexdigest())
if len(sys.argv)>1:
    with zipfile.ZipFile(sys.argv[1]) as z:
        assert z.testzip() is None
        for filename in binaries:
            assert z.read(filename) == (root / filename).read_bytes()
        for filename in ['README.md','THIRD-PARTY-NOTICES.txt']:
            assert z.read(filename) == (root / filename).read_bytes()
    print("Release archive OK")
