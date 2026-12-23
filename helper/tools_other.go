//go:build !windows

package main

import (
	"context"
	"errors"
	"os/exec"
	"path/filepath"
	"syscall"
)

// The browser is for Windows. This is enough to test the rest elsewhere.

func toolFolders() []string { return nil }

func findDownloader() string {
	path, _ := exec.LookPath("yt-dlp")
	return path
}

func installDownloader(context.Context, bool) error {
	return errors.New("install yt-dlp with the package manager of this system")
}

func hide(command *exec.Cmd) {
	command.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

func killTree(id int) {
	_ = syscall.Kill(-id, syscall.SIGKILL)
}

func showFile(path string) error {
	return exec.Command("xdg-open", filepath.Dir(path)).Start()
}
