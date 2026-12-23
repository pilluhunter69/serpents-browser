// Command serpents-helper does what a page of Serpents Browser cannot: it talks
// to the Discord app, and it gets updates of the browser.
//
// The browser starts it as a "native messaging host": both sides exchange JSON
// messages over standard input and output, each with its length in front. The
// browser starts one for each task, and the first message tells which one it is.
// The other side is in pages/src/background (presence.ts and updates.ts).
package main

import (
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"sync"
)

// maxMessage is far more than the browser ever sends.
const maxMessage = 1 << 20

// request is a message from the browser.
type request struct {
	// Type is "connect" (with ClientID) or "activity" (with Activity) for Discord.
	// For updates it is "update" (with Address and Checksum, and Now to install it
	// right away), "install" or "forget-update".
	Type     string          `json:"type"`
	ClientID string          `json:"clientId"`
	Activity json.RawMessage `json:"activity"`
	Address  string          `json:"address"`
	Checksum string          `json:"checksum"`
	Now      bool            `json:"now"`
}

// report is a message to the browser about the state of the task.
type report struct {
	// State is "searching", "connected", "wrong-id" or "refused" (with Reason) for
	// Discord, and "downloading" (with Done and Total), "ready", "installing" or
	// "failed" (with Reason) for updates.
	State  string `json:"state"`
	User   string `json:"user,omitempty"`
	Reason string `json:"reason,omitempty"`
	Done   int64  `json:"done,omitempty"`
	Total  int64  `json:"total,omitempty"`
}

// readRequests passes on everything the browser sends. The channel is closed
// when the browser quits or switches the feature off.
func readRequests(in io.Reader, requests chan<- request) {
	defer close(requests)
	for {
		var size uint32
		if binary.Read(in, binary.NativeEndian, &size) != nil || size > maxMessage {
			return
		}
		text := make([]byte, size)
		if _, err := io.ReadFull(in, text); err != nil {
			return
		}
		var message request
		if json.Unmarshal(text, &message) == nil {
			requests <- message
		}
	}
}

// reporter returns a function that sends reports to the browser.
func reporter(out io.Writer) func(report) {
	var lock sync.Mutex
	return func(message report) {
		text, err := json.Marshal(message)
		if err != nil {
			return
		}
		lock.Lock()
		defer lock.Unlock()
		frame := binary.NativeEndian.AppendUint32(nil, uint32(len(text)))
		// If the browser is gone, reading ends as well and the program quits.
		_, _ = out.Write(append(frame, text...))
	}
}

func main() {
	requests := make(chan request)
	go readRequests(os.Stdin, requests)
	send := reporter(os.Stdout)
	first, open := <-requests
	if !open {
		return
	}
	switch first.Type {
	case "update", "forget-update":
		updates, err := newUpdater(send)
		if err != nil {
			send(report{State: "failed", Reason: err.Error()})
		} else if first.Type == "update" {
			updates.run(first, requests)
		} else {
			updates.forget()
		}
	default:
		newPresence(dialDiscord, send).run(first, requests)
	}
}
