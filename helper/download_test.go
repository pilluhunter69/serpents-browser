//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// A pretend yt-dlp. It understands just enough of the options.
const pretend = `#!/bin/sh
while [ $# -gt 1 ]; do
  case "$1" in --paths) folder=$2 ;; --preset-alias) kind=$2 ;; esac
  shift
done
case "$1" in
  *broken*) echo "WARNING: hm" >&2; echo "ERROR: [site] This video is private" >&2; exit 1 ;;
  *endless*) echo "@serpents title Endless"; sleep 60 & wait ;;
esac
echo "@serpents title A video"
echo "[info] something else"
echo "@serpents progress 50 200 avc1.4d401f"
sleep 0.3
echo "@serpents progress NA 20.5 none"
echo "@serpents finishing" >&2
echo "$kind" > "$folder/A video.$kind"
echo "@serpents file $folder/A video.$kind"
`

func startDownloader(t *testing.T) (string, chan report, chan request, chan struct{}) {
	tools, folder := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(tools, "yt-dlp"), []byte(pretend), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", tools+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("TMPDIR", t.TempDir())
	reports, requests, done := make(chan report, 100), make(chan request), make(chan struct{})
	go func() {
		(&downloader{report: func(r report) { reports <- r }}).run(<-requests, requests)
		close(done)
	}()
	return folder, reports, requests, done
}

func expectReports(t *testing.T, reports chan report, want ...report) {
	t.Helper()
	for _, next := range want {
		select {
		case got := <-reports:
			if got != next {
				t.Fatalf("reported %+v, want %+v", got, next)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("no report, want %+v", next)
		}
	}
}

func TestSavesVideos(t *testing.T) {
	folder, reports, requests, done := startDownloader(t)
	requests <- request{Type: "find-downloader"}
	expectReports(t, reports, report{State: "found"})
	steps := []report{
		{State: "searching"},
		{State: "downloading", Name: "A video"},
		{State: "downloading", Done: 50, Total: 200},
		{State: "downloading", Total: 20, Part: "sound"},
		{State: "finishing"},
	}
	for _, round := range []struct{ kind, file string }{{"video", "A video.mp4"}, {"sound", "A video.mp3"}, {"video", "A video (1).mp4"}} {
		requests <- request{Type: "download", Address: "https://example.com/watch", Folder: folder, Kind: round.kind}
		expectReports(t, reports, append(steps, report{State: "saved", Name: round.file})...)
		if text, err := os.ReadFile(filepath.Join(folder, round.file)); err != nil || !strings.HasSuffix(round.file, strings.TrimSpace(string(text))) {
			t.Fatalf("%s has %q (%v)", round.file, text, err)
		}
	}
	close(requests)
	<-done
	if left, _ := os.ReadDir(os.Getenv("TMPDIR")); len(left) != 0 {
		t.Fatalf("left %v behind", left)
	}
}

func TestTellsWhatWentWrong(t *testing.T) {
	folder, reports, requests, _ := startDownloader(t)
	requests <- request{Type: "download", Address: "https://example.com/broken", Folder: folder}
	expectReports(t, reports, report{State: "searching"}, report{State: "failed", Reason: "[site] This video is private"})
	requests <- request{Type: "download", Address: "--exec=evil", Folder: folder}
	expectReports(t, reports, report{State: "failed", Reason: "this is not the address of a website"})
	close(requests)
}

func TestStopsWithTheWindow(t *testing.T) {
	folder, reports, requests, done := startDownloader(t)
	requests <- request{Type: "download", Address: "https://example.com/endless", Folder: folder}
	expectReports(t, reports, report{State: "searching"}, report{State: "downloading", Name: "Endless"})
	close(requests)
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("yt-dlp still runs")
	}
	if files, _ := os.ReadDir(folder); len(files) != 0 {
		t.Fatalf("left %v behind", files)
	}
}
