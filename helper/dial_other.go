//go:build !windows

package main

import (
	"cmp"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
)

// dialDiscord opens the socket of the Discord app.
func dialDiscord() (io.ReadWriteCloser, error) {
	folder := cmp.Or(os.Getenv("XDG_RUNTIME_DIR"), os.Getenv("TMPDIR"), "/tmp")
	var failure error
	for number := range 10 {
		socket, err := net.Dial("unix", filepath.Join(folder, fmt.Sprintf("discord-ipc-%d", number)))
		if err == nil {
			return socket, nil
		}
		failure = err
	}
	return nil, failure
}
