@echo off
chcp 65001 >nul
setlocal
rem 송카드 메이커 시작하기 (Windows)
rem   이 파일을 더블클릭하면 됩니다.
rem   Go 가 없으면 설치를 도와주고, 그다음 프로그램을 실행합니다. (make 는 없어도 됩니다)

cd /d "%~dp0"
echo.
echo 🎵 송카드 메이커
echo ------------------------------------------------------------

where go >nul 2>nul && goto haveGo
if exist "%ProgramFiles%\Go\bin\go.exe" set "PATH=%ProgramFiles%\Go\bin;%PATH%"
where go >nul 2>nul && goto haveGo

echo Go(프로그램 실행에 필요한 도구)가 이 PC 에 없어요.
where winget >nul 2>nul || goto manual
choice /c YN /m "winget 으로 지금 설치할까요"
if errorlevel 2 goto manual
winget install -e --id GoLang.Go --accept-package-agreements --accept-source-agreements
set "PATH=%ProgramFiles%\Go\bin;%PATH%"
where go >nul 2>nul && goto haveGo
echo winget 설치가 끝나지 않았어요. 설치 페이지로 안내할게요.

:manual
echo 브라우저에서 Go 설치 페이지를 열게요. "Microsoft Windows" 설치 파일(.msi)을 받아 설치하세요.
start "" "https://go.dev/dl/"
echo 설치가 모두 끝나면 아무 키나 누르세요.
pause >nul
set "PATH=%ProgramFiles%\Go\bin;%PATH%"
where go >nul 2>nul && goto haveGo
echo ❌ 아직 Go 를 찾을 수 없어요. 설치 후 이 파일을 다시 더블클릭해 주세요.
pause
exit /b 1

:haveGo
for /f "delims=" %%v in ('go version') do echo ✅ %%v
where make >nul 2>nul || echo ℹ️  make 는 없어도 실행돼요. 쓰고 싶으면: winget install ezwinports.make
echo ------------------------------------------------------------
echo 처음 실행할 때는 준비하느라 조금 걸릴 수 있어요. 브라우저가 자동으로 열려요.
echo 종료하려면 이 창에서 Ctrl+C 를 누르거나 창을 닫으세요.
echo ------------------------------------------------------------
go run . -data songcard-data %*
echo 프로그램이 종료됐어요.
pause
