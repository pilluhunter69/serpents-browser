package main

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"time"
)

// presence keeps Discord up to date with the last activity from the browser.
type presence struct {
	dial   func() (io.ReadWriteCloser, error)
	report func(report)

	// retryAfter is the pause before looking for the Discord app again.
	retryAfter time.Duration
	// sendEvery is the shortest time between two updates. Discord drops
	// updates when it gets more than five in twenty seconds.
	sendEvery time.Duration

	clientID string
	activity json.RawMessage
	// unsent is set while Discord does not have the newest activity.
	unsent bool
	last   time.Time
	client *client
	ready  bool
}

func newPresence(dial func() (io.ReadWriteCloser, error), send func(report)) *presence {
	return &presence{dial: dial, report: send, retryAfter: 15 * time.Second, sendEvery: 4 * time.Second}
}

// run works until the browser closes the connection. Discord then removes the
// activity by itself, because its connection ends too.
func (p *presence) run(first request, requests <-chan request) {
	defer p.disconnect()
	retry, send := stoppedTimer(), stoppedTimer()
	p.follow(first, retry)
	for {
		var events <-chan event
		if p.client != nil {
			events = p.client.events
		}
		select {
		case message, open := <-requests:
			if !open {
				return
			}
			p.follow(message, retry)
		case happened := <-events:
			p.handle(happened, retry)
		case <-retry.C:
			p.connect(retry)
		case <-send.C:
		}
		p.sendActivity(send)
	}
}

// follow does what the browser asks for.
func (p *presence) follow(message request, retry *time.Timer) {
	switch message.Type {
	case "connect":
		p.clientID = message.ClientID
		p.disconnect()
		p.connect(retry)
	case "activity":
		p.activity, p.unsent = message.Activity, true
	}
}

func stoppedTimer() *time.Timer {
	timer := time.NewTimer(time.Hour)
	timer.Stop()
	return timer
}

func (p *presence) connect(retry *time.Timer) {
	p.report(report{State: "searching"})
	pipe, err := p.dial()
	if err == nil {
		p.client, err = newClient(pipe, p.clientID)
	}
	if err != nil {
		retry.Reset(p.retryAfter)
	}
}

func (p *presence) disconnect() {
	if p.client != nil {
		p.client.close()
	}
	p.client, p.ready, p.unsent = nil, false, p.activity != nil
}

func (p *presence) handle(happened event, retry *time.Timer) {
	if happened.refused != "" {
		p.report(report{State: "refused", Reason: happened.refused})
		return
	}
	if happened.err == nil {
		p.ready, p.unsent = true, p.activity != nil
		p.report(report{State: "connected", User: happened.user})
		return
	}
	p.disconnect()
	if errors.Is(happened.err, errWrongID) {
		// Trying again would not help. The browser connects again when the
		// user enters another ID.
		p.report(report{State: "wrong-id"})
		return
	}
	p.report(report{State: "searching"})
	retry.Reset(p.retryAfter)
}

func (p *presence) sendActivity(send *time.Timer) {
	if !p.ready || !p.unsent {
		return
	}
	if wait := p.sendEvery - time.Since(p.last); wait > 0 {
		send.Reset(wait)
		return
	}
	// A failure also ends the connection, which run notices as an event.
	if p.client.setActivity(os.Getpid(), p.activity) == nil {
		p.last, p.unsent = time.Now(), false
	}
}
