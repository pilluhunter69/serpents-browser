package main

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const installer = "not a real installer"

func sum(text string) string {
	digest := sha256.Sum256([]byte(text))
	return hex.EncodeToString(digest[:])
}

type update struct {
	*updater
	address   string
	reports   chan report
	requests  chan request
	installed chan bool
	downloads *int
}

// startUpdate runs an update against a pretend GitHub.
func startUpdate(t *testing.T) update {
	downloads := 0
	server := httptest.NewServer(http.HandlerFunc(func(answer http.ResponseWriter, asked *http.Request) {
		downloads++
		if !strings.HasSuffix(asked.URL.Path, "/v2/"+installerName) {
			http.NotFound(answer, asked)
			return
		}
		_, _ = answer.Write([]byte(installer))
	}))
	t.Cleanup(server.Close)
	before := releases
	releases = server.URL + "/releases/"
	t.Cleanup(func() { releases = before })
	reports, installed := make(chan report, 100), make(chan bool, 1)
	return update{
		&updater{
			folder:  filepath.Join(t.TempDir(), "Update"),
			report:  func(r report) { reports <- r },
			install: func(_ string, now bool) error { installed <- now; return nil },
			client:  server.Client(),
		},
		releases + "v2/" + installerName, reports, make(chan request), installed, &downloads,
	}
}

func (u update) state(t *testing.T, want string) report {
	t.Helper()
	for {
		select {
		case got := <-u.reports:
			if got.State == "downloading" && want != "downloading" {
				continue
			}
			if got.State != want {
				t.Fatalf("reported %+v, want %q", got, want)
			}
			return got
		case <-time.After(5 * time.Second):
			t.Fatalf("no report, want %q", want)
		}
	}
}

func TestInstallsRightAway(t *testing.T) {
	u := startUpdate(t)
	go u.run(request{Type: "update", Address: u.address, Checksum: sum(installer), Now: true}, u.requests)
	if got := u.state(t, "downloading"); got.Done != int64(len(installer)) || got.Total != got.Done {
		t.Fatalf("progress is %+v", got)
	}
	u.state(t, "installing")
	if now := <-u.installed; !now {
		t.Fatal("the installer waits for the browser")
	}
	if file, err := os.ReadFile(filepath.Join(u.folder, installerName)); err != nil || string(file) != installer {
		t.Fatalf("the installer is %q (%v)", file, err)
	}
}

func TestInstallsWhenTheBrowserCloses(t *testing.T) {
	u := startUpdate(t)
	go u.run(request{Type: "update", Address: u.address, Checksum: sum(installer)}, u.requests)
	u.state(t, "ready")
	select {
	case <-u.installed:
		t.Fatal("it did not wait")
	case <-time.After(50 * time.Millisecond):
	}
	close(u.requests)
	if now := <-u.installed; now {
		t.Fatal("the installer does not wait for the browser")
	}
}

func TestInstallsWhenAskedLater(t *testing.T) {
	u := startUpdate(t)
	go u.run(request{Type: "update", Address: u.address, Checksum: sum(installer)}, u.requests)
	u.state(t, "ready")
	u.requests <- request{Type: "install"}
	u.state(t, "installing")
	if now := <-u.installed; !now {
		t.Fatal("the installer waits for the browser")
	}
}

func TestDownloadsOnlyOnce(t *testing.T) {
	u := startUpdate(t)
	for range 2 {
		if _, err := u.download(u.address, sum(installer)); err != nil {
			t.Fatal(err)
		}
	}
	if *u.downloads != 1 {
		t.Fatalf("downloaded %d times", *u.downloads)
	}
	u.forget()
	if _, err := os.Stat(u.folder); !os.IsNotExist(err) {
		t.Fatalf("the folder is still there (%v)", err)
	}
}

func TestRefusesOtherFiles(t *testing.T) {
	u := startUpdate(t)
	for name, wrong := range map[string]request{
		"another place":    {Address: "https://example.com/" + installerName, Checksum: sum(installer)},
		"a way out":        {Address: releases + "../../evil/" + installerName, Checksum: sum(installer)},
		"no checksum":      {Address: u.address},
		"another checksum": {Address: u.address, Checksum: sum("something else")},
		"a missing file":   {Address: releases + "v3/" + installerName, Checksum: sum(installer)},
	} {
		u.run(wrong, u.requests)
		if got := u.state(t, "failed"); got.Reason == "" {
			t.Fatalf("%s: no reason", name)
		}
		if len(u.installed) != 0 {
			t.Fatalf("%s: installed it", name)
		}
	}
	if files, _ := os.ReadDir(u.folder); len(files) != 0 {
		t.Fatalf("left %v behind", files)
	}
}
