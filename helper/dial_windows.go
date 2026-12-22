package main

import (
	"fmt"
	"io"
	"os"
	"syscall"
)

// dialDiscord opens the pipe of the Discord app. With several Discord apps
// open (stable, PTB, Canary), each one has its own number.
func dialDiscord() (io.ReadWriteCloser, error) {
	var failure error
	for number := range 10 {
		name := fmt.Sprintf(`\\.\pipe\discord-ipc-%d`, number)
		path, err := syscall.UTF16PtrFromString(name)
		if err != nil {
			return nil, err
		}
		// Without the overlapped flag, a write would wait for the read that is
		// always in progress.
		handle, err := syscall.CreateFile(path, syscall.GENERIC_READ|syscall.GENERIC_WRITE, 0, nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_OVERLAPPED, 0)
		if err == nil {
			return os.NewFile(uintptr(handle), name), nil
		}
		failure = err
	}
	return nil, failure
}
