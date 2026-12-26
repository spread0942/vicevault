export GOCACHE := $(CURDIR)/.cache/go-build
export GOTOOLCHAIN := local
export GOPROXY := off
.PHONY: test doctor image check
test:
	CGO_ENABLED=0 go build -buildvcs=false ./cmd/worker ./cmd/vicevault-runner
	CGO_ENABLED=1 go build -buildvcs=false -o /dev/null ./cmd/vicevault
	go vet ./...
	go test -race ./...
doctor:
	go run ./cmd/vicevault-runner doctor
image: doctor
	./scripts/build-worker.sh
check:
	go run ./cmd/vicevault-runner check

.PHONY: check-profile
check-profile:
	@/usr/sbin/apparmor_parser -Q -T containers/media-worker/profiles/vicevault-m0
	@sudo /usr/bin/grep -Fx 'vicevault-m0 (enforce)' /sys/kernel/security/apparmor/profiles || { echo 'Profilo in enforcement non confermato sul sistema host. Worker non avviato.' >&2; exit 1; }
	@echo 'Profilo confermato sul sistema host. Verifica nel worker rootless.'
	@$(MAKE) --no-print-directory check

.PHONY: audit audit-only
audit: check
	@$(MAKE) --no-print-directory audit-only

audit-only:
	VV_AUDIT=1 go test -count=1 -v -run '^TestLiveIsolation$$' ./cmd/vicevault-runner

.PHONY: load install-profile
load:
	VV_AUDIT=1 go test -count=1 -v -run '^TestLiveLoad$$' ./cmd/vicevault-runner
install-profile:
	./scripts/install-profile.sh

.PHONY: pipe-test verify-m0
pipe-test:
	VV_PIPE_TEST=1 go test -count=1 -v -run '^TestPinnedPipe$$' ./cmd/vicevault-runner
verify-m0:
	$(MAKE) test
	$(MAKE) image
	$(MAKE) pipe-test
	$(MAKE) audit
	$(MAKE) load
