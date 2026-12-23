package main

import (
	"errors"
	"os/exec"
	"syscall"
)

const (
	detachedProcess = 0x00000008
	shuttingDown    = 0x2000 // SM_SHUTTINGDOWN
)

// startInstaller starts the installer and does not wait for it: it has to go on
// when this program and the browser end.
func startInstaller(path string, now bool) error {
	option := "/update"
	if !now {
		option = "/background"
		// The browser also closes when Windows shuts down. There is no time for an update then.
		state, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("GetSystemMetrics").Call(shuttingDown)
		if state != 0 {
			return errors.New("Windows is shutting down")
		}
	}
	command := exec.Command(path, option)
	command.SysProcAttr = &syscall.SysProcAttr{CreationFlags: detachedProcess | syscall.CREATE_NEW_PROCESS_GROUP}
	if err := command.Start(); err != nil {
		return err
	}
	return command.Process.Release()
}
