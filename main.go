// 송카드 메이커
//
// 단일 실행 파일로 동작하는 로컬 웹 앱입니다.
// 실행하면 브라우저가 열리고, 이미지를 등록해 인쇄용 송카드(포스터/낱장 고리 카드)를 만들 수 있습니다.
// 프로젝트 정보와 업로드한 이미지는 -data 폴더(기본: ./songcard-data)에 자동 저장됩니다.
package main

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

//go:embed web
var webFS embed.FS

const (
	maxUploadBytes  = 40 << 20 // 이미지 1장 최대 40MB
	maxProjectBytes = 4 << 20  // 프로젝트 JSON 최대 4MB
)

var allowedImageTypes = map[string]string{
	"image/png":  ".png",
	"image/jpeg": ".jpg",
	"image/gif":  ".gif",
	"image/webp": ".webp",
	"image/bmp":  ".bmp",
}

type server struct {
	dataDir   string
	imagesDir string
	project   string
}

// 빌드할 때 Makefile 이 -ldflags "-X main.version=..." 로 채워 줍니다.
var version = "dev"

func main() {
	showVersion := flag.Bool("version", false, "버전을 출력하고 종료")
	port := flag.Int("port", 8787, "사용할 포트 번호")
	dataDir := flag.String("data", "", "프로젝트와 이미지를 저장할 폴더 (기본: 실행 파일 옆 songcard-data)")
	noOpen := flag.Bool("no-open", false, "브라우저를 자동으로 열지 않음")
	flag.Parse()
	if *showVersion {
		fmt.Println("song-card-maker", version)
		return
	}

	if *dataDir == "" {
		*dataDir = defaultDataDir()
	}

	s := &server{
		dataDir:   *dataDir,
		imagesDir: filepath.Join(*dataDir, "images"),
		project:   filepath.Join(*dataDir, "project.json"),
	}
	if err := os.MkdirAll(s.imagesDir, 0o755); err != nil {
		// 실행 파일이 쓰기 금지된 곳(디스크 이미지 등)에 있으면 홈 폴더 아래에 저장
		home, herr := os.UserHomeDir()
		if herr != nil {
			log.Fatalf("데이터 폴더를 만들 수 없습니다: %v", err)
		}
		s.dataDir = filepath.Join(home, "songcard-data")
		s.imagesDir = filepath.Join(s.dataDir, "images")
		s.project = filepath.Join(s.dataDir, "project.json")
		if err := os.MkdirAll(s.imagesDir, 0o755); err != nil {
			log.Fatalf("데이터 폴더를 만들 수 없습니다: %v", err)
		}
	}

	static, err := fs.Sub(webFS, "web")
	if err != nil {
		log.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.Handle("/", noCache(http.FileServer(http.FS(static))))
	mux.Handle("/images/", http.StripPrefix("/images/", http.FileServer(http.Dir(s.imagesDir))))
	mux.HandleFunc("/api/project", s.handleProject)
	mux.HandleFunc("/api/upload", s.handleUpload)

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Printf("포트 %d 를 사용할 수 없어 다른 포트로 실행합니다 (%v)", *port, err)
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			log.Fatal(err)
		}
	}
	url := "http://" + ln.Addr().String()

	abs, _ := filepath.Abs(s.dataDir)
	fmt.Println("🎵 송카드 메이커가 실행되었습니다 (버전 " + version + ")")
	fmt.Println("   주소:      ", url)
	fmt.Println("   저장 폴더: ", abs)
	fmt.Println("   종료하려면 이 창에서 Ctrl+C 를 누르세요")

	if !*noOpen {
		go func() {
			time.Sleep(400 * time.Millisecond)
			openBrowser(url)
		}()
	}

	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.Serve(ln))
}

// 저장 폴더 기본값
//   - 지금 폴더에 songcard-data 가 있으면 그대로 사용 (make run / go run . 으로 실행할 때)
//   - 실행 파일을 더블클릭한 경우(Mac 은 작업 폴더가 홈 폴더가 됨) 실행 파일 옆에 저장
func defaultDataDir() string {
	const name = "songcard-data"
	if st, err := os.Stat(name); err == nil && st.IsDir() {
		return name
	}
	exe, err := os.Executable()
	if err != nil {
		return name
	}
	if real, err := filepath.EvalSymlinks(exe); err == nil {
		exe = real
	}
	dir := filepath.Dir(exe)
	// go run . 은 임시 폴더(go-build…)에서 실행되므로 지금 폴더를 사용
	if strings.Contains(dir, "go-build") {
		return name
	}
	return filepath.Join(dir, name)
}

func noCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

// GET: 저장된 프로젝트 반환 (없으면 null) / PUT: 프로젝트 저장
func (s *server) handleProject(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		b, err := os.ReadFile(s.project)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if errors.Is(err, os.ErrNotExist) {
			w.Write([]byte("null"))
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Write(b)
	case http.MethodPut, http.MethodPost:
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxProjectBytes))
		if err != nil {
			http.Error(w, "프로젝트가 너무 큽니다", http.StatusRequestEntityTooLarge)
			return
		}
		var probe map[string]any
		if err := json.Unmarshal(body, &probe); err != nil {
			http.Error(w, "잘못된 프로젝트 형식입니다", http.StatusBadRequest)
			return
		}
		tmp := s.project + ".tmp"
		if err := os.WriteFile(tmp, body, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if err := os.Rename(tmp, s.project); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

// POST multipart(file): 이미지를 저장하고 URL 반환. 같은 이미지는 한 번만 저장됩니다.
func (s *server) handleUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBytes+1<<20)
	file, hdr, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "이미지를 읽을 수 없습니다 (최대 40MB)", http.StatusBadRequest)
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxUploadBytes+1))
	if err != nil || len(data) > maxUploadBytes {
		http.Error(w, "이미지가 너무 큽니다 (최대 40MB)", http.StatusRequestEntityTooLarge)
		return
	}
	ctype := http.DetectContentType(data)
	ext, ok := allowedImageTypes[ctype]
	if !ok {
		http.Error(w, "PNG, JPG, GIF, WEBP, BMP 이미지만 사용할 수 있습니다", http.StatusUnsupportedMediaType)
		return
	}
	sum := sha256.Sum256(data)
	name := hex.EncodeToString(sum[:])[:20] + ext
	dst := filepath.Join(s.imagesDir, name)
	if _, err := os.Stat(dst); errors.Is(err, os.ErrNotExist) {
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}
	base := strings.TrimSuffix(filepath.Base(hdr.Filename), filepath.Ext(hdr.Filename))
	writeJSON(w, map[string]any{"url": "/images/" + name, "name": base})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		fmt.Println("   브라우저를 직접 열고 위 주소로 접속하세요")
	}
}
