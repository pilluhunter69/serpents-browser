package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"testing"
	"time"
)

// fakeDiscord is the other end of the connection.
type fakeDiscord struct {
	t *testing.T
	net.Conn
}

func (d fakeDiscord) receive(kind uint32) map[string]any {
	d.t.Helper()
	d.SetReadDeadline(time.Now().Add(5 * time.Second))
	var header [2]uint32
	if err := binary.Read(d, binary.LittleEndian, &header); err != nil {
		d.t.Fatalf("nothing arrived: %v", err)
	}
	text := make([]byte, header[1])
	if _, err := io.ReadFull(d, text); err != nil {
		d.t.Fatal(err)
	}
	if header[0] != kind {
		d.t.Fatalf("got message kind %d (%s), want %d", header[0], text, kind)
	}
	var message map[string]any
	if err := json.Unmarshal(text, &message); err != nil {
		d.t.Fatal(err)
	}
	return message
}

func (d fakeDiscord) send(kind uint32, text string) {
	frame := binary.LittleEndian.AppendUint32(nil, kind)
	frame = binary.LittleEndian.AppendUint32(frame, uint32(len(text)))
	if _, err := d.Write(append(frame, text...)); err != nil {
		d.t.Fatal(err)
	}
}

const greeting = `{"cmd":"DISPATCH","evt":"READY","data":{"v":1,"user":{"username":"cobra","global_name":"Cobra"}}}`

type setup struct {
	discords chan fakeDiscord
	reports  chan report
	requests chan request
	done     chan struct{}
}

// start runs the helper with a Discord app that accepts every connection,
// except the first `refuse` ones.
func start(t *testing.T, refuse int) *setup {
	s := &setup{make(chan fakeDiscord, 8), make(chan report, 32), make(chan request), make(chan struct{})}
	p := newPresence(func() (io.ReadWriteCloser, error) {
		if refuse > 0 {
			refuse--
			return nil, io.ErrClosedPipe
		}
		listener, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			return nil, err
		}
		defer listener.Close()
		ours, err := net.Dial("tcp", listener.Addr().String())
		if err != nil {
			return nil, err
		}
		theirs, err := listener.Accept()
		if err != nil {
			return nil, err
		}
		s.discords <- fakeDiscord{t, theirs}
		return ours, nil
	}, func(r report) { s.reports <- r })
	p.retryAfter, p.sendEvery = 30*time.Millisecond, 150*time.Millisecond
	go func() { p.run(<-s.requests, s.requests); close(s.done) }()
	return s
}

func (s *setup) expect(t *testing.T, want report) {
	t.Helper()
	select {
	case got := <-s.reports:
		if got != want {
			t.Fatalf("reported %+v, want %+v", got, want)
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("no report, want %+v", want)
	}
}

func (s *setup) show(text string) {
	s.requests <- request{Type: "activity", Activity: json.RawMessage(`{"details":"` + text + `"}`)}
}

func details(message map[string]any) any {
	return message["args"].(map[string]any)["activity"].(map[string]any)["details"]
}

func TestShowsActivity(t *testing.T) {
	s := start(t, 0)
	s.requests <- request{Type: "connect", ClientID: "123"}
	s.show("Browsing YouTube")
	discord := <-s.discords
	if id := discord.receive(opHandshake)["client_id"]; id != "123" {
		t.Fatalf("connected as %v", id)
	}
	s.expect(t, report{State: "searching"})
	discord.send(opFrame, greeting)
	s.expect(t, report{State: "connected", User: "Cobra"})
	message := discord.receive(opFrame)
	if message["cmd"] != "SET_ACTIVITY" || details(message) != "Browsing YouTube" || message["args"].(map[string]any)["pid"].(float64) == 0 {
		t.Fatalf("unexpected message %v", message)
	}
}

func TestSkipsActivitiesThatChangeTooFast(t *testing.T) {
	s := start(t, 0)
	s.requests <- request{Type: "connect"}
	discord := <-s.discords
	discord.receive(opHandshake)
	discord.send(opFrame, greeting)
	s.expect(t, report{State: "searching"})
	s.expect(t, report{State: "connected", User: "Cobra"})
	for _, name := range []string{"one", "two", "three"} {
		s.show(name)
	}
	if got := details(discord.receive(opFrame)); got != "one" {
		t.Fatalf("first update is %v", got)
	}
	began := time.Now()
	if got := details(discord.receive(opFrame)); got != "three" {
		t.Fatalf("second update is %v", got)
	}
	if time.Since(began) < 100*time.Millisecond {
		t.Fatal("the second update came too soon")
	}
}

func TestFindsDiscordLater(t *testing.T) {
	s := start(t, 2)
	s.requests <- request{Type: "connect"}
	s.show("Browsing GitHub")
	for range 3 {
		s.expect(t, report{State: "searching"})
	}
	discord := <-s.discords
	discord.receive(opHandshake)
	discord.send(opFrame, greeting)
	s.expect(t, report{State: "connected", User: "Cobra"})
	if got := details(discord.receive(opFrame)); got != "Browsing GitHub" {
		t.Fatal(got)
	}

	// Discord restarts: the activity has to come back by itself.
	discord.Close()
	s.expect(t, report{State: "searching"})
	s.expect(t, report{State: "searching"})
	discord = <-s.discords
	discord.receive(opHandshake)
	discord.send(opFrame, greeting)
	s.expect(t, report{State: "connected", User: "Cobra"})
	if got := details(discord.receive(opFrame)); got != "Browsing GitHub" {
		t.Fatal(got)
	}
}

func TestStopsWithWrongID(t *testing.T) {
	s := start(t, 0)
	s.requests <- request{Type: "connect", ClientID: "1"}
	discord := <-s.discords
	discord.receive(opHandshake)
	s.expect(t, report{State: "searching"})
	discord.send(opClose, `{"code":4000,"message":"Invalid Client ID"}`)
	s.expect(t, report{State: "wrong-id"})
	select {
	case <-s.discords:
		t.Fatal("connected again with an ID that does not work")
	case <-time.After(120 * time.Millisecond):
	}
}

func TestReportsRefusedActivities(t *testing.T) {
	s := start(t, 0)
	s.requests <- request{Type: "connect"}
	s.show("x")
	discord := <-s.discords
	discord.receive(opHandshake)
	discord.send(opFrame, greeting)
	s.expect(t, report{State: "searching"})
	s.expect(t, report{State: "connected", User: "Cobra"})
	discord.receive(opFrame)
	discord.send(opFrame, `{"cmd":"SET_ACTIVITY","evt":"ERROR","data":{"code":4000,"message":"details is too short"}}`)
	s.expect(t, report{State: "refused", Reason: "details is too short"})
	discord.send(opFrame, `{"cmd":"SET_ACTIVITY","evt":null,"data":{"details":"fine"}}`)
	s.show("Browsing YouTube")
	if got := details(discord.receive(opFrame)); got != "Browsing YouTube" {
		t.Fatal(got)
	}
}

func TestAnswersPingAndQuits(t *testing.T) {
	s := start(t, 0)
	s.requests <- request{Type: "connect"}
	discord := <-s.discords
	discord.receive(opHandshake)
	discord.send(opPing, `{"n":7}`)
	if got := discord.receive(opPong)["n"]; got != 7.0 {
		t.Fatal(got)
	}
	close(s.requests)
	select {
	case <-s.done:
	case <-time.After(5 * time.Second):
		t.Fatal("still running after the browser quit")
	}
	if _, err := discord.Read(make([]byte, 1)); err != io.EOF {
		t.Fatalf("connection is still open: %v", err)
	}
}

func TestReadsBrowserMessages(t *testing.T) {
	var in bytes.Buffer
	for _, text := range []string{`{"type":"connect","clientId":"5"}`, `not json`, `{"type":"activity","activity":{"state":"ä"}}`} {
		binary.Write(&in, binary.NativeEndian, uint32(len(text)))
		in.WriteString(text)
	}
	requests := make(chan request, 4)
	readRequests(&in, requests)
	first, second := <-requests, <-requests
	if first.ClientID != "5" || string(second.Activity) != `{"state":"ä"}` {
		t.Fatalf("%+v %s", first, second.Activity)
	}
	if _, open := <-requests; open {
		t.Fatal("the channel is still open")
	}
}
