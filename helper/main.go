// Command serpents-helper does what a page of Serpents Browser cannot: it talks
// to the Discord app, gets updates of the browser, and saves videos with yt-dlp.
//
// The browser starts it as a "native messaging host": both sides exchange JSON
// messages over standard input and output, each with its length in front. The
// browser starts one for each task, and the first message tells which one it is.
// The other side is in pages/src (background/presence.ts, background/updates.ts and
// downloads).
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
	// right away), "install" or "forget-update". For videos it is "find-downloader",
	// "install-downloader", "update-downloader", "download" (with Address, Folder and
	// Kind, which is "video" or "sound") or "show-file".
	Type     string          `json:"type"`
	ClientID string          `json:"clientId"`
	Activity json.RawMessage `json:"activity"`
	Address  string          `json:"address"`
	Checksum string          `json:"checksum"`
	Now      bool            `json:"now"`
	Folder   string          `json:"folder"`
	Kind     string          `json:"kind"`
}

// report is a message to the browser about the state of the task.
type report struct {
	// State is "searching", "connected", "wrong-id" or "refused" (with Reason) for
	// Discord, and "downloading" (with Done and Total), "ready", "installing" or
	// "failed" (with Reason) for updates. For videos it is "missing", "installing",
	// "found", "searching", "downloading" (with Name, or Done and Total, and Part),
	// "finishing", "saved" (with Name) or "failed" (with Reason).
	State  string `json:"state"`
	User   string `json:"user,omitempty"`
	Reason string `json:"reason,omitempty"`
	Done   int64  `json:"done,omitempty"`
	Total  int64  `json:"total,omitempty"`
	Name   string `json:"name,omitempty"`
	// Part is "sound" while the sound of a video is downloaded.
	Part string `json:"part,omitempty"`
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
	// The browser starts this program in its own folder. An update could not
	// replace that folder while this or a program started from here works in it.
	_ = os.Chdir(os.TempDir())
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
	case "find-downloader", "install-downloader", "update-downloader", "download":
		(&downloader{report: send}).run(first, requests)
	default:
		newPresence(dialDiscord, send).run(first, requests)
	}
}
