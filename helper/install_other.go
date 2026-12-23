//go:build !windows

package main

import "errors"

func startInstaller(string, bool) error {
	return errors.New("updates are only for Windows")
}
