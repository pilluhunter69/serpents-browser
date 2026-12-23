package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// releases is where every installer comes from. The browser tells which one and
// its checksum; anything from another place is refused.
var releases = "https://github.com/pilluhunter69/serpents-browser/releases/download/"

const installerName = "Serpents-Browser-Setup.exe"

// largestInstaller protects the disk when something is wrong with the file.
const largestInstaller = 1 << 30

// updater gets the installer of a new version. It runs when the user asks for it,
// or by itself after the browser was closed.
type updater struct {
	folder string
	report func(report)
	// install starts the installer. It gets the browser out of the way if now is
	// set, and otherwise waits until it is closed.
	install func(path string, now bool) error
	client  *http.Client
}

func newUpdater(send func(report)) (*updater, error) {
	folder, err := updateFolder()
	if err != nil {
		return nil, err
	}
	return &updater{folder: folder, report: send, install: startInstaller, client: &http.Client{Timeout: time.Hour}}, nil
}

// updateFolder is next to the browser. A browser that was not installed, such as
// the portable one, cannot be updated this way.
func updateFolder() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	data, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	base := filepath.Join(data, "Serpents Browser")
	if !strings.HasPrefix(strings.ToLower(self), strings.ToLower(filepath.Join(base, "Application")+string(filepath.Separator))) {
		return "", errors.New("not installed")
	}
	return filepath.Join(base, "Update"), nil
}

// run works until the installer is started or the browser is closed.
func (u *updater) run(first request, requests <-chan request) {
	path, err := u.download(first.Address, first.Checksum)
	if err != nil {
		u.report(report{State: "failed", Reason: err.Error()})
		return
	}
	now := first.Now
	if !now {
		u.report(report{State: "ready"})
		for message := range requests {
			if message.Type == "install" {
				now = true
				break
			}
		}
	}
	if now {
		u.report(report{State: "installing"})
	}
	if err := u.install(path, now); err != nil {
		u.report(report{State: "failed", Reason: err.Error()})
	}
}

// download returns the path of the installer once it is complete and correct.
func (u *updater) download(address, checksum string) (string, error) {
	place, err := url.Parse(address)
	if err != nil || !strings.HasPrefix(address, releases) || strings.Contains(place.Path, "..") {
		return "", errors.New("this is not an update of the browser")
	}
	if sum, err := hex.DecodeString(checksum); err != nil || len(sum) != sha256.Size {
		return "", errors.New("the update has no checksum")
	}
	path := filepath.Join(u.folder, installerName)
	// It may be there already, when the browser was closed too soon last time.
	if sumOf(path) == checksum {
		return path, nil
	}
	if err := os.RemoveAll(u.folder); err != nil {
		return "", err
	}
	if err := os.MkdirAll(u.folder, 0o700); err != nil {
		return "", err
	}
	answer, err := u.client.Get(address)
	if err != nil {
		return "", err
	}
	defer answer.Body.Close()
	if answer.StatusCode != http.StatusOK {
		return "", fmt.Errorf("GitHub answered %s", answer.Status)
	}
	partial := path + ".part"
	file, err := os.OpenFile(partial, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return "", err
	}
	progress := &counter{total: answer.ContentLength, report: u.report}
	_, err = io.Copy(io.MultiWriter(file, progress), io.LimitReader(answer.Body, largestInstaller))
	if closing := file.Close(); err == nil {
		err = closing
	}
	if err != nil {
		return "", err
	}
	if sumOf(partial) != checksum {
		_ = os.Remove(partial)
		return "", errors.New("the downloaded file is damaged")
	}
	return path, os.Rename(partial, path)
}

// forget removes an installer that is not needed anymore. It can still be running:
// it waits until the window of the new version is there.
func (u *updater) forget() {
	for range 60 {
		if os.RemoveAll(u.folder) == nil {
			return
		}
		time.Sleep(2 * time.Second)
	}
}

func sumOf(path string) string {
	file, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer file.Close()
	sum := sha256.New()
	if _, err := io.Copy(sum, file); err != nil {
		return ""
	}
	return hex.EncodeToString(sum.Sum(nil))
}

// counter reports how far a download is, a few times per second.
type counter struct {
	done, total int64
	last        time.Time
	report      func(report)
}

func (c *counter) Write(part []byte) (int, error) {
	c.done += int64(len(part))
	if time.Since(c.last) > 300*time.Millisecond {
		c.last = time.Now()
		c.report(report{State: "downloading", Done: c.done, Total: c.total})
	}
	return len(part), nil
}
