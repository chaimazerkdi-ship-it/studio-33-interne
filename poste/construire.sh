#!/bin/sh
# Teste puis compile l'agent des postes pour Windows (depuis Linux ou macOS, Go 1.22+).
set -e
cd "$(dirname "$0")/agent"
go vet ./...
GOOS=windows GOARCH=amd64 go vet ./...
go test ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o ../S33-Poste.exe .
node --test ../../supabase/functions/agent-poste/logique.test.ts
sha256sum ../S33-Poste.exe
