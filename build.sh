#!/usr/bin/env bash
# Run from the Rasad repository root with Node.js, npm and Go on PATH.
set -euo pipefail
npm ci
npm run build
go mod verify
go test ./...
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64 --in winres/restore.json --out cmd/restore/rsrc
export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
go vet -tags production,wv2runtime.browser ./...
go build -buildvcs=false -trimpath -tags production,wv2runtime.browser -ldflags '-s -w -H windowsgui' -o Rasad.exe .
go build -buildvcs=false -trimpath -ldflags '-s -w -H windowsgui' -o Restore-Windows.exe ./cmd/restore
