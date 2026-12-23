package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"sync"
)

// Kinds of messages in the protocol of the Discord app.
const (
	opHandshake = iota
	opFrame
	opClose
	opPing
	opPong
)

// codeWrongID is what Discord answers to an application ID it does not know.
const codeWrongID = 4000

var errWrongID = errors.New("Discord does not know this application ID")

// event is something that happened on the connection: Discord is ready, it does
// not accept the last activity for the reason in refused, or the connection
// ended with err.
type event struct {
	user    string
	refused string
	err     error
}

// client is a connection to the Discord app on this computer.
type client struct {
	events chan event

	pipe  io.ReadWriteCloser
	write sync.Mutex
	count int
}

func newClient(pipe io.ReadWriteCloser, clientID string) (*client, error) {
	c := &client{events: make(chan event, 2), pipe: pipe}
	if err := c.send(opHandshake, map[string]any{"v": 1, "client_id": clientID}); err != nil {
		pipe.Close()
		return nil, err
	}
	go c.read()
	return c, nil
}

func (c *client) close() {
	c.pipe.Close()
}

func (c *client) setActivity(pid int, activity json.RawMessage) error {
	c.count++
	return c.send(opFrame, map[string]any{
		"cmd":   "SET_ACTIVITY",
		"args":  map[string]any{"pid": pid, "activity": activity},
		"nonce": strconv.Itoa(c.count),
	})
}

func (c *client) send(kind uint32, message any) error {
	text, err := json.Marshal(message)
	if err != nil {
		return err
	}
	return c.sendText(kind, text)
}

func (c *client) sendText(kind uint32, text []byte) error {
	frame := binary.LittleEndian.AppendUint32(nil, kind)
	frame = binary.LittleEndian.AppendUint32(frame, uint32(len(text)))
	c.write.Lock()
	defer c.write.Unlock()
	_, err := c.pipe.Write(append(frame, text...))
	return err
}

func (c *client) read() {
	err := c.readFrames()
	c.pipe.Close()
	c.events <- event{err: err}
}

// readFrames returns the reason why the connection ended.
func (c *client) readFrames() error {
	greeted := false
	for {
		var header struct{ Kind, Size uint32 }
		if err := binary.Read(c.pipe, binary.LittleEndian, &header); err != nil {
			return err
		}
		if header.Size > maxMessage {
			return fmt.Errorf("message of %d bytes is too long", header.Size)
		}
		text := make([]byte, header.Size)
		if _, err := io.ReadFull(c.pipe, text); err != nil {
			return err
		}
		switch header.Kind {
		case opPing:
			if err := c.sendText(opPong, text); err != nil {
				return err
			}
		case opClose:
			return closeReason(text)
		case opFrame:
			if name, ready := readyUser(text); ready && !greeted {
				greeted = true
				c.events <- event{user: name}
			} else if reason := refusal(text); reason != "" {
				c.events <- event{refused: reason}
			}
		}
	}
}

func closeReason(text []byte) error {
	var reason struct {
		Code    int
		Message string
	}
	if json.Unmarshal(text, &reason) == nil && reason.Code == codeWrongID {
		return errWrongID
	}
	return fmt.Errorf("Discord closed the connection: %s", bytes.TrimSpace(text))
}

// refusal returns why Discord does not accept what it got, or "" if it does.
func refusal(text []byte) string {
	var message struct {
		Event string `json:"evt"`
		Data  struct {
			Message string
		}
	}
	if json.Unmarshal(text, &message) != nil || message.Event != "ERROR" {
		return ""
	}
	if message.Data.Message == "" {
		return "unknown reason"
	}
	return message.Data.Message
}

// readyUser recognises Discord's greeting and returns the name of the user.
func readyUser(text []byte) (string, bool) {
	var message struct {
		Event string `json:"evt"`
		Data  struct {
			User struct {
				Name        string `json:"username"`
				DisplayName string `json:"global_name"`
			}
		}
	}
	if json.Unmarshal(text, &message) != nil || message.Event != "READY" {
		return "", false
	}
	if message.Data.User.DisplayName != "" {
		return message.Data.User.DisplayName, true
	}
	return message.Data.User.Name, true
}
