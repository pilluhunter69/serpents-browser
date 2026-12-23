package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
)

const (
	noWindow = 0x08000000
	// What winget answers when there is nothing newer.
	noNewerVersion = 0x8A15002B
)

// toolFolders are the places where winget puts yt-dlp and the programs it needs.
// Windows only tells programs about them that start after the installation.
func toolFolders() []string {
	data := os.Getenv("LOCALAPPDATA")
	if data == "" {
		return nil
	}
	folders := []string{filepath.Join(data, "Microsoft", "WinGet", "Links")}
	packages := filepath.Join(data, "Microsoft", "WinGet", "Packages")
	for _, pattern := range []string{"yt-dlp.yt-dlp_*", "DenoLand.Deno_*", filepath.Join("yt-dlp.FFmpeg_*", "*", "bin")} {
		found, _ := filepath.Glob(filepath.Join(packages, pattern))
		folders = append(folders, found...)
	}
	return folders
}

func findDownloader() string {
	for _, folder := range toolFolders() {
		path := filepath.Join(folder, "yt-dlp.exe")
		if info, err := os.Stat(path); err == nil && !info.IsDir() {
			return path
		}
	}
	path, _ := exec.LookPath("yt-dlp.exe")
	return path
}

// installDownloader lets winget do it, the package manager of Windows. It also
// installs FFmpeg and Deno, which yt-dlp needs.
func installDownloader(ctx context.Context, update bool) error {
	winget, err := exec.LookPath("winget.exe")
	if err != nil {
		winget = filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WindowsApps", "winget.exe")
		if _, err := os.Lstat(winget); err != nil {
			return errors.New("Windows has no winget. Get \"App Installer\" from the Microsoft Store, then try again")
		}
	}
	task := "install"
	if update {
		task = "upgrade"
	}
	command := exec.CommandContext(ctx, winget, task, "--id", "yt-dlp.yt-dlp", "--exact", "--source", "winget", "--silent",
		"--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity")
	hide(command)
	output, err := command.CombinedOutput()
	var exit *exec.ExitError
	if update && errors.As(err, &exit) && uint32(exit.ExitCode()) == noNewerVersion {
		return nil
	}
	if err != nil {
		return fmt.Errorf("winget: %s (%w)", lastLine(output), err)
	}
	return nil
}

// hide keeps a program from opening a black window.
func hide(command *exec.Cmd) {
	command.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: noWindow}
}

// killTree ends a program and everything it started: yt-dlp.exe unpacks itself
// and then runs a second time.
func killTree(id int) {
	command := exec.Command("taskkill.exe", "/T", "/F", "/PID", strconv.Itoa(id))
	hide(command)
	_ = command.Run()
}

func showFile(path string) error {
	// Explorer wants the quotes exactly here, so the command line is written by hand.
	command := exec.Command("explorer.exe")
	command.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + path + `"`}
	return command.Start()
}
