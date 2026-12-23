package main

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// downloader saves videos with yt-dlp. That is a program of its own, which the
// user installs first. The browser shows a window for each download and closes
// the connection with it, which stops whatever is going on.
type downloader struct {
	report func(report)
	// saved is the last finished file.
	saved string
}

// mark is what every line of yt-dlp that matters here starts with.
const mark = "@serpents "

func (d *downloader) run(first request, requests <-chan request) {
	message, open := first, true
	for open {
		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan error, 1)
		go func() { done <- d.follow(ctx, message) }()
		message, open = d.wait(done, requests)
		cancel()
		if !open {
			<-done
		}
	}
}

// wait returns the next message once the current task is done. Only the end of the
// connection counts right away.
func (d *downloader) wait(done chan error, requests <-chan request) (next request, open bool) {
	finished, waiting := false, false
	for !finished || !waiting {
		select {
		case err := <-done:
			if err != nil {
				d.report(report{State: "failed", Reason: err.Error()})
			}
			finished = true
			// For those who wait for the end of the task.
			done <- nil
			done = nil
		case next, waiting = <-requests:
			if !waiting {
				return request{}, false
			}
		}
	}
	return next, true
}

func (d *downloader) follow(ctx context.Context, message request) error {
	switch message.Type {
	case "find-downloader":
		if findDownloader() == "" {
			d.report(report{State: "missing"})
			return nil
		}
		d.report(report{State: "found"})
	case "install-downloader", "update-downloader":
		d.report(report{State: "installing"})
		update := message.Type == "update-downloader"
		err := installDownloader(ctx, update)
		missing := findDownloader() == ""
		// winget also complains when it is there already.
		if err != nil && (update || missing) {
			return err
		}
		if missing {
			return errors.New("Windows says that it is installed, but it is not there")
		}
		d.report(report{State: "found"})
	case "download":
		return d.download(ctx, message)
	case "show-file":
		if d.saved != "" {
			return showFile(d.saved)
		}
	}
	return nil
}

func (d *downloader) download(ctx context.Context, message request) error {
	place, err := url.Parse(message.Address)
	if err != nil || (place.Scheme != "https" && place.Scheme != "http") || place.Host == "" {
		return errors.New("this is not the address of a website")
	}
	folder, err := downloadFolder(message.Folder)
	if err != nil {
		return err
	}
	// Everything happens in a folder of its own, so nothing is left behind when it stops halfway.
	work, err := os.MkdirTemp("", "serpents-download-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	preset := "mp4"
	if message.Kind == "sound" {
		preset = "mp3"
	}
	command := exec.Command(findDownloader(),
		"--ignore-config", "--no-playlist", "--newline", "--no-colors", "--encoding", "utf-8", "--windows-filenames", "--no-mtime", "--progress",
		"--progress-template", "download:"+mark+"progress %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s %(info.vcodec)s",
		"--progress-template", "postprocess:"+mark+"finishing",
		"--print", "before_dl:"+mark+"title %(title)s",
		"--print", "after_move:"+mark+"file %(filepath)s",
		"--paths", work, "--output", "%(title).150B.%(ext)s",
		"--preset-alias", preset, "--", message.Address)
	d.report(report{State: "searching"})
	file, err := d.watch(ctx, command)
	if err != nil {
		return err
	}
	if d.saved, err = moveInto(folder, file); err != nil {
		return err
	}
	d.report(report{State: "saved", Name: filepath.Base(d.saved)})
	return nil
}

// watch runs yt-dlp and reports what it does. It returns the path of the file.
func (d *downloader) watch(ctx context.Context, command *exec.Cmd) (string, error) {
	command.Env = append(os.Environ(), "PYTHONUTF8=1", "PATH="+strings.Join(append(toolFolders(), os.Getenv("PATH")), string(os.PathListSeparator)))
	hide(command)
	var lock sync.Mutex
	var file, problem string
	var last time.Time
	line := func(text string) {
		lock.Lock()
		defer lock.Unlock()
		if reason, found := strings.CutPrefix(text, "ERROR: "); found {
			problem = reason
			return
		}
		text, found := strings.CutPrefix(text, mark)
		if !found {
			return
		}
		kind, value, _ := strings.Cut(text, " ")
		switch kind {
		case "title":
			d.report(report{State: "downloading", Name: value})
		case "progress":
			parts := strings.Fields(value)
			if len(parts) != 3 || time.Since(last) < 200*time.Millisecond {
				return
			}
			last = time.Now()
			now := report{State: "downloading", Done: number(parts[0]), Total: number(parts[1])}
			if parts[2] == "none" {
				now.Part = "sound"
			}
			d.report(now)
		case "finishing":
			d.report(report{State: "finishing"})
		case "file":
			file = value
		}
	}
	// Some of it comes as output and some as errors.
	output, input := io.Pipe()
	command.Stdout, command.Stderr = input, input
	if err := command.Start(); err != nil {
		return "", err
	}
	read := make(chan struct{})
	go func() {
		defer close(read)
		lines := bufio.NewScanner(output)
		lines.Buffer(nil, maxMessage)
		for lines.Scan() {
			line(strings.TrimRight(lines.Text(), "\r"))
		}
		_, _ = io.Copy(io.Discard, output)
	}()
	ended := make(chan error, 1)
	go func() { ended <- command.Wait() }()
	var err error
	select {
	case err = <-ended:
	case <-ctx.Done():
		killTree(command.Process.Pid)
		err = <-ended
	}
	_ = input.Close()
	<-read
	switch {
	case ctx.Err() != nil:
		return "", nil
	case problem != "":
		return "", errors.New(problem)
	case err != nil:
		return "", err
	case file == "":
		return "", errors.New("yt-dlp did not save a file")
	}
	return file, nil
}

// number reads a size. yt-dlp writes NA when it does not know one.
func number(text string) int64 {
	value, _ := strconv.ParseFloat(text, 64)
	return int64(value)
}

// downloadFolder is the one the browser uses, if it is there.
func downloadFolder(wanted string) (string, error) {
	if filepath.IsAbs(wanted) {
		if info, err := os.Stat(wanted); err == nil && info.IsDir() {
			return wanted, nil
		}
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	folder := filepath.Join(home, "Downloads")
	return folder, os.MkdirAll(folder, 0o755)
}

// moveInto moves a file into a folder. It never replaces another file there.
func moveInto(folder, file string) (string, error) {
	name := filepath.Base(file)
	ending := filepath.Ext(name)
	target := filepath.Join(folder, name)
	for i := 1; ; i++ {
		if _, err := os.Lstat(target); os.IsNotExist(err) {
			break
		}
		target = filepath.Join(folder, fmt.Sprintf("%s (%d)%s", strings.TrimSuffix(name, ending), i, ending))
	}
	if os.Rename(file, target) == nil {
		return target, nil
	}
	// The other folder can be on another drive.
	from, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer from.Close()
	to, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return "", err
	}
	_, err = io.Copy(to, from)
	if closing := to.Close(); err == nil {
		err = closing
	}
	if err != nil {
		_ = os.Remove(target)
		return "", err
	}
	return target, nil
}

// lastLine is the part of a program's output that most likely tells what went wrong.
func lastLine(output []byte) string {
	lines := strings.Split(strings.TrimSpace(string(bytes.ReplaceAll(output, []byte("\r"), []byte("\n")))), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}
