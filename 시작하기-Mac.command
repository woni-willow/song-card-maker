#!/bin/bash
# 송카드 메이커 시작하기 (Mac)
#   Finder 에서 이 파일을 더블클릭하면 됩니다.
#   Go 가 없으면 설치를 도와주고, 그다음 프로그램을 실행합니다. (make 는 없어도 됩니다)

cd "$(dirname "$0")" || exit 1
NEED_GO="1.24"

line() { echo "------------------------------------------------------------"; }
pause() { read -r -p "$1 (엔터) " _; }

# 설치는 됐지만 PATH 에 없는 경우를 위해 흔한 위치를 추가
for d in /usr/local/go/bin /opt/homebrew/bin /usr/local/bin "$HOME/go/bin"; do
  [ -x "$d/go" ] && PATH="$d:$PATH"
done
export PATH

echo ""
echo "🎵 송카드 메이커"
line

install_go() {
  echo "Go(프로그램 실행에 필요한 도구)가 이 Mac 에 없어요."
  if command -v brew >/dev/null 2>&1; then
    read -r -p "Homebrew 로 지금 설치할까요? (y/n) " a
    if [ "$a" = "y" ] || [ "$a" = "Y" ]; then
      brew install go && return 0
      echo "Homebrew 설치가 실패해서 공식 설치 파일로 진행할게요."
    fi
  fi
  ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=amd64
  VER=$(curl -fsSL "https://go.dev/VERSION?m=text" 2>/dev/null | head -n 1)
  if [ -n "$VER" ]; then
    PKG="/tmp/$VER.darwin-$ARCH.pkg"
    echo "공식 설치 파일($VER, $ARCH)을 내려받는 중…"
    if curl -fL --progress-bar -o "$PKG" "https://go.dev/dl/$VER.darwin-$ARCH.pkg"; then
      echo "설치 창이 열려요. [계속] → [설치] 를 눌러 끝까지 진행해 주세요 (Mac 암호가 필요해요)."
      open "$PKG"
      pause "설치가 모두 끝나면"
      PATH="/usr/local/go/bin:$PATH"
      return 0
    fi
  fi
  echo "자동으로 내려받지 못했어요. 브라우저에서 Go 설치 페이지를 열게요."
  echo "→ Apple 칩(M1~M4)은 'Apple macOS (ARM64)', Intel 은 'Apple macOS (x86-64)' 를 받아 설치하세요."
  open "https://go.dev/dl/"
  pause "설치가 모두 끝나면"
  PATH="/usr/local/go/bin:$PATH"
}

if ! command -v go >/dev/null 2>&1; then
  install_go
fi
if ! command -v go >/dev/null 2>&1; then
  echo "❌ 아직 Go 를 찾을 수 없어요. 설치 후 이 파일을 다시 더블클릭해 주세요."
  pause "창을 닫으려면"
  exit 1
fi

echo "✅ $(go version)"
if ! command -v make >/dev/null 2>&1; then
  echo "ℹ️  make 는 없어도 실행돼요. make 명령을 쓰고 싶으면 터미널에서: xcode-select --install"
fi
line
echo "처음 실행할 때는 준비하느라 조금 걸릴 수 있어요. 브라우저가 자동으로 열려요."
echo "종료하려면 이 창에서 Ctrl+C 를 누르거나 창을 닫으세요."
line
go run -ldflags "-X main.version=$(date +%Y.%m.%d)-src" . -data songcard-data "$@"
pause "프로그램이 종료됐어요. 창을 닫으려면"
