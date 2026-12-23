package main

import (
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

var (
	kernel           = syscall.NewLazyDLL("kernel32.dll")
	createNamedPipe  = kernel.NewProc("CreateNamedPipeW")
	connectNamedPipe = kernel.NewProc("ConnectNamedPipe")
)

// TestWindowsPipe uses a real pipe like the one of the Discord app. It would
// hang if a write had to wait for the read that is always in progress.
func TestWindowsPipe(t *testing.T) {
	name, err := syscall.UTF16PtrFromString(`\\.\pipe\discord-ipc-9`)
	if err != nil {
		t.Fatal(err)
	}
	const duplex, bufferSize = 3, 1 << 16
	handle, _, err := createNamedPipe.Call(uintptr(unsafe.Pointer(name)), duplex, 0, 1, bufferSize, bufferSize, 0, 0)
	if handle == ^uintptr(0) {
		t.Fatal(err)
	}
	discord := os.NewFile(handle, "discord")
	defer discord.Close()

	receive := func() string {
		var header [2]uint32
		if err := binary.Read(discord, binary.LittleEndian, &header); err != nil {
			t.Error(err)
			return ""
		}
		text := make([]byte, header[1])
		if _, err := io.ReadFull(discord, text); err != nil {
			t.Error(err)
		}
		return string(text)
	}

	requests, reports := make(chan request), make(chan report, 8)
	p := newPresence(dialDiscord, func(r report) { reports <- r })
	p.sendEvery = 50 * time.Millisecond
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		p.run(<-requests, requests)
	}()

	worked := make(chan struct{})
	go func() {
		defer close(worked)
		requests <- request{Type: "connect", ClientID: "42"}
		connectNamedPipe.Call(handle, 0)
		t.Log(receive())
		frame := binary.LittleEndian.AppendUint32(nil, opFrame)
		frame = binary.LittleEndian.AppendUint32(frame, uint32(len(greeting)))
		discord.Write(append(frame, greeting...))
		for _, want := range []string{"Browsing YouTube", "Browsing GitHub"} {
			requests <- request{Type: "activity", Activity: json.RawMessage(`{"details":"` + want + `"}`)}
			var message map[string]any
			if err := json.Unmarshal([]byte(receive()), &message); err != nil {
				t.Error(err)
				return
			}
			if got := details(message); got != want {
				t.Errorf("Discord got %v, want %s", got, want)
			}
		}
		close(requests)
		<-finished
	}()
	select {
	case <-worked:
	case <-time.After(20 * time.Second):
		t.Fatal("the helper hangs")
	}
}
