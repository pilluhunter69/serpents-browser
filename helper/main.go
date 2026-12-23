// Command serpents-helper connects Serpents Browser to the Discord app.
//
// The browser starts it as a "native messaging host": both sides exchange JSON
// messages over standard input and output, each with its length in front. The
// browser decides what to show (pages/src/background/presence.ts), and this
// program only delivers it to Discord.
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
	// Type is "connect" (with ClientID) or "activity" (with Activity).
	Type     string          `json:"type"`
	ClientID string          `json:"clientId"`
	Activity json.RawMessage `json:"activity"`
}

// report is a message to the browser about the state of the connection.
type report struct {
	// State is "searching", "connected", "wrong-id" or "refused" (with Reason).
	State  string `json:"state"`
	User   string `json:"user,omitempty"`
	Reason string `json:"reason,omitempty"`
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
	newPresence(dialDiscord, reporter(os.Stdout)).run(requests)
}
