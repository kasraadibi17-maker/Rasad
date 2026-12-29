# Building Rasad 1.1

Rasad targets Windows 10 and 11 x64. The Go backend hosts prebuilt React assets in Microsoft Edge WebView2 using Wails v2. The release includes a separate native recovery program.

## Build from the repository root

The tested toolchain uses Go 1.27.5, Node 24, npm 11 and go-winres 0.3.3. Go modules and npm packages are locked. The first build needs registry access.

On a Linux host with Bash run `bash build.sh`. The output files are `Rasad.exe` and `Restore-Windows.exe`. The compiler embeds the contents of `dist`. The test fixtures stay outside that directory.

On Windows the equivalent PowerShell steps are below. Stop if a command reports an error.

```powershell
npm ci
npm run build
go mod verify
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64 --in winres/restore.json --out cmd/restore/rsrc
$env:GOOS = "windows"
$env:GOARCH = "amd64"
$env:CGO_ENABLED = "0"
go vet -tags "production,wv2runtime.browser" ./...
go test -tags "production,wv2runtime.browser" -v ./...
go build -buildvcs=false -trimpath -tags "production,wv2runtime.browser" -ldflags "-s -w -H windowsgui" -o Rasad.exe .
go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui" -o Restore-Windows.exe ./cmd/restore
```

The main program runs as the invoking user. Only explicit system integration and recovery request elevation. The packaged executables are unsigned.

## Verification

- `go test ./...` on Linux covers CPU and transfer rates, PID reuse, connection table decoding, CSV safety and ownership of the optional replacement. It also checks startup approval encoding, stale data, a missed write, cancellation and separation of user and machine entries. On Windows, run the tagged test command after building the frontend. The Windows suite includes a read-only smoke test of process identity, memory, CPU, sessions, connections, services, startup entries and default state. It also tests the approval record round-trip in a fresh temporary HKCU software key outside the startup locations. It deletes this test key on completion.
- `npm test` runs the built frontend through Python Playwright. It uses Chromium on PATH or Playwright's own Chromium installation. Install Python's `playwright` package first. The harness injects a fixture into a browser context and captures screenshots under `test-results/`. Tests do not invoke administrative operations. Opening the HTML in an ordinary browser without the fixture cannot provide Windows data.
- The release was cross-compiled in a Linux environment. The UI was exercised with a simulated bridge. The native Windows tests were compiled only. WebView2, UAC, startup behavior at next sign-in and the machine-wide default change have not been tested on Windows for this build.

## Startup app controls

The standard desktop startup sources are the per-user Run list, 64-bit and 32-bit machine Run lists, and the two Startup folders. Only the matching Windows Explorer StartupApproved record is modified. Its binary format is an implementation detail of Windows and can vary by version. A missing record defaults to enabled. Unreadable records and unfamiliar shapes are left alone. There is no API for adding a new startup command.

Before writing, Rasad checks a snapshot of the entry and its approval. A revision is an identity check, never an authorization token. When needed, the elevated helper enumerates only shared entries, shows the exact item and requested action for confirmation, then rechecks the selection. The parent rereads the list before reporting success. This verifies the stored setting. It cannot guarantee that another launch source, Windows policy, or the app itself will not change the effective behavior later.

## Windows acceptance checks

Use a disposable Windows VM for integration testing. Verify the app under a standard account with a current WebView2 runtime. Compare the process list and resource trends to Windows Task Manager. For an existing, nonessential startup app, cancel the confirmation once, disable the item and compare its state to Windows Settings. Sign out and back in, then re-enable it and check once more. Repeat with a shared app after checking UAC cancellation. Keep the original state when finished. Check the user sessions, CSV export and each read-only view. Use a disposable Notepad process for the priority and end-process confirmations. Cancel the default-change dialog and check that Windows Task Manager still opens. Test the opt-in only after the standalone application and recovery program are available. Confirm that Ctrl+Shift+Esc opens Rasad, then restore Windows Task Manager through settings and test the shortcut again. Repeat using the standalone recovery utility.

The launch redirection targets only this app's fixed Program Files location and does not forward launch parameters into a shell. The recovery utility checks for the exact expected registration before removing it. Existing foreign registrations are left untouched. Recovery keeps the installed executable so the user can remove it after checking the Windows shortcut.

The Persian guide in [README.md](README.md) includes usage, limitations, privacy details and the GitHub design references. Include [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) with redistributed binaries.

## Release inspection

After compiling, run `python tests/verify.py`. This checks the two PE executables, requested execution levels and embedded interface files. Supplying the release ZIP path as a final argument also verifies its CRCs and compares the binaries inside it to the local build.
