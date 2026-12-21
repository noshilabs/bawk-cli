// Local test adapter to use a real OpenSSH client over stdio without
// granting a system login, accepting network connections or listening.
package main

import (
	"bytes"
	"fmt"
	"golang.org/x/crypto/ssh"
	"net"
	"os"
	"os/exec"
	"strings"
	"time"
)

type pipe struct{}

func (pipe) Read(b []byte) (int, error)       { return os.Stdin.Read(b) }
func (pipe) Write(b []byte) (int, error)      { return os.Stdout.Write(b) }
func (pipe) LocalAddr() net.Addr              { return &net.UnixAddr{Net: "unix", Name: "test"} }
func (p pipe) RemoteAddr() net.Addr           { return p.LocalAddr() }
func (pipe) Close() error                     { return os.Stdout.Close() }
func (pipe) SetDeadline(time.Time) error      { return nil }
func (pipe) SetReadDeadline(time.Time) error  { return nil }
func (pipe) SetWriteDeadline(time.Time) error { return nil }
func must(e error) {
	if e != nil {
		panic(e)
	}
}
func main() {
	t := os.Args[1]
	b, e := os.ReadFile(t + "/client.pub")
	must(e)
	pub, _, _, _, e := ssh.ParseAuthorizedKey(b)
	must(e)
	raw, e := os.ReadFile(t + "/host")
	must(e)
	key, e := ssh.ParsePrivateKey(raw)
	must(e)
	cfg := &ssh.ServerConfig{PublicKeyCallback: func(c ssh.ConnMetadata, k ssh.PublicKey) (*ssh.Permissions, error) {
		if !bytes.Equal(k.Marshal(), pub.Marshal()) {
			return nil, fmt.Errorf("wrong fixture identity")
		}
		return &ssh.Permissions{}, nil
	}}
	cfg.AddHostKey(key)
	conn, chs, rqs, e := ssh.NewServerConn(pipe{}, cfg)
	must(e)
	defer conn.Close()
	go ssh.DiscardRequests(rqs)
	for ch := range chs {
		if ch.ChannelType() != "session" {
			ch.Reject(ssh.UnknownChannelType, "Only one fixture session permitted")
			continue
		}
		sess, r, e := ch.Accept()
		must(e)
		for req := range r {
			if req.Type != "exec" {
				req.Reply(false, nil)
				continue
			}
			var q struct{ Command string }
			must(ssh.Unmarshal(req.Payload, &q))
			if q.Command != "true" && !strings.HasPrefix(q.Command, "cat bawk-releases/BAWK-") && !strings.HasPrefix(q.Command, "set -eu\n    umask 077\n    test ! -L bawk-releases\n    mkdir -p bawk-releases") {
				req.Reply(false, nil)
				return
			}
			req.Reply(true, nil)
			// Only this test driver has the ephemeral client key. Run the same staging
			// and readback commands as the client requests, in an empty scratch home.
			p := exec.Command("/bin/sh", "-c", q.Command)
			p.Dir = t + "/remote"
			p.Env = []string{"PATH=/usr/bin:/bin:/usr/sbin:/sbin", "HOME=" + p.Dir}
			p.Stdin = sess
			p.Stdout = sess
			p.Stderr = sess.Stderr()
			code := uint32(0)
			if e := p.Run(); e != nil {
				code = 1
			}
			sess.CloseWrite()
			sess.SendRequest("exit-status", false, ssh.Marshal(struct{ Code uint32 }{code}))
			sess.Close()
			conn.Wait()
			return
		}
	}
}
