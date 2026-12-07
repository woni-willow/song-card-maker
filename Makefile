#   송카드 메이커 Makefile
#
#   make            도움말 (사용할 수 있는 명령 목록)
#   make run        go run . 으로 바로 실행 (브라우저 자동 열림)
#   make build      내 컴퓨터용 실행 파일을 build/ 에 만들기
#   make start      build 후 그 실행 파일로 실행
#
# 변수는 명령 뒤에 덮어쓸 수 있어요.  예) make run PORT=9000 DATA=~/songcard-data

APP      := song-card-maker
PORT     ?= 8787
DATA     ?= songcard-data
BUILD    := build
DIST     := dist
VERSION  ?= $(shell date +%Y.%m.%d-%H%M)
LDFLAGS  := -s -w -X main.version=$(VERSION)
GOFLAGS  := -trimpath
ARGS     := -port $(PORT) -data $(DATA)

# Windows 에서 make 를 쓰는 경우 실행 파일 확장자
EXE := $(if $(filter Windows_NT,$(OS)),.exe,)

.DEFAULT_GOAL := help
.PHONY: help run run-noopen dev build start version fmt vet tidy check \
        dist dist-mac dist-mac-arm64 dist-mac-intel dist-windows dist-linux \
        release backup clean clean-dist

help: ## 사용할 수 있는 명령 보기
	@echo "🎵 송카드 메이커"
	@echo ""
	@grep -hE '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36mmake %-16s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "  변수: PORT=$(PORT)  DATA=$(DATA)  VERSION=$(VERSION)"
	@echo "  예)   make run PORT=9000"

# ------------------------------------------------------------ 실행

run: ## go run . 으로 바로 실행 (브라우저 자동 열림)
	go run -ldflags "-X main.version=$(VERSION)-dev" . $(ARGS)

run-noopen: ## 브라우저를 열지 않고 실행 (주소만 출력)
	go run -ldflags "-X main.version=$(VERSION)-dev" . $(ARGS) -no-open

dev: run-noopen ## run-noopen 과 같음 (웹 파일 수정 후 다시 실행해서 확인할 때)

start: build ## build 한 뒤 build/ 의 실행 파일로 실행
	./$(BUILD)/$(APP)$(EXE) $(ARGS)

# ------------------------------------------------------------ 빌드

build: ## 내 컴퓨터용 실행 파일 만들기 → build/song-card-maker
	@mkdir -p $(BUILD)
	go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $(BUILD)/$(APP)$(EXE) .
	@echo "✅ $(BUILD)/$(APP)$(EXE)  (버전 $(VERSION))"

version: ## build/ 실행 파일의 버전 보기
	@./$(BUILD)/$(APP)$(EXE) -version

dist: dist-mac dist-windows ## 배포용: Mac(M칩·Intel) + Windows 실행 파일 → dist/
	@ls -lh $(DIST)

dist-mac: dist-mac-arm64 dist-mac-intel ## Mac 두 종류 모두

dist-mac-arm64: ## Mac M1~M4 용
	@mkdir -p $(DIST)
	GOOS=darwin GOARCH=arm64 go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $(DIST)/$(APP)-mac-arm64 .

dist-mac-intel: ## Mac Intel 용
	@mkdir -p $(DIST)
	GOOS=darwin GOARCH=amd64 go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $(DIST)/$(APP)-mac-intel .

dist-windows: ## Windows 용 (.exe)
	@mkdir -p $(DIST)
	GOOS=windows GOARCH=amd64 go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $(DIST)/$(APP)-windows.exe .

dist-linux: ## Linux 용
	@mkdir -p $(DIST)
	GOOS=linux GOARCH=amd64 go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $(DIST)/$(APP)-linux .

# ------------------------------------------------------------ 코드 관리

fmt: ## go 코드 정리 (gofmt)
	gofmt -w .

vet: ## go vet 검사
	go vet ./...

tidy: ## go.mod 정리
	go mod tidy

check: vet ## 빌드 전 점검 (vet + gofmt 확인 + 빌드)
	@test -z "$$(gofmt -l .)" || (echo "gofmt 가 필요한 파일:"; gofmt -l .; exit 1)
	go build -o /dev/null .
	@echo "✅ 점검 통과"

# ------------------------------------------------------------ 나눠 주기

RELEASE := release

release: ## 나눠 주기용 zip (Mac M칩·Intel, Windows + 사용 안내) → release/
	@rm -rf $(RELEASE)/tmp && mkdir -p $(RELEASE)/tmp
	@for t in darwin/arm64:mac-arm64 darwin/amd64:mac-intel windows/amd64:windows; do \
	  os=$${t%%/*}; rest=$${t#*/}; arch=$${rest%%:*}; name=$${t##*:}; \
	  dir=$(RELEASE)/tmp/$$name/$(APP); mkdir -p $$dir; \
	  ext=""; [ $$os = windows ] && ext=".exe"; \
	  GOOS=$$os GOARCH=$$arch go build $(GOFLAGS) -ldflags "$(LDFLAGS)" -o $$dir/$(APP)$$ext . || exit 1; \
	  if [ $$os = windows ]; then printf '\357\273\277' > $$dir/README.txt; awk '{printf "%s\r\n", $$0}' "사용 안내.txt" >> $$dir/README.txt; \
	  else cp "사용 안내.txt" $$dir/; fi; \
	  (cd $(RELEASE)/tmp/$$name && zip -qr -X ../../$(APP)-$$name-$(VERSION).zip $(APP)); \
	done
	@rm -rf $(RELEASE)/tmp
	@echo "✅ $(RELEASE)/ 에 만들었어요"; ls -lh $(RELEASE)/*.zip

# ------------------------------------------------------------ 데이터 / 정리

backup: ## 작업 데이터(DATA 폴더)를 날짜별 zip 으로 백업 → backups/
	@mkdir -p backups
	@test -d $(DATA) || (echo "$(DATA) 폴더가 없어요"; exit 1)
	zip -qr backups/$(notdir $(abspath $(DATA)))-$(shell date +%Y%m%d-%H%M%S).zip $(DATA)
	@ls -lh backups | tail -n 3

clean: ## build/ 와 예전 bin/ 실행 파일 지우기 (작업 데이터는 지우지 않음)
	rm -rf $(BUILD) bin

clean-dist: ## dist/ 지우기
	rm -rf $(DIST)
