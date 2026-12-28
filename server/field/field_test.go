package field

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/heroiclabs/nakama-common/api"
	"github.com/heroiclabs/nakama-common/runtime"
	"google.golang.org/protobuf/proto"

	"gamecon.online/game/server/gamepb"
)

type logger struct{ runtime.Logger }

func (logger) Error(string, ...interface{}) {}

type presence struct {
	runtime.Presence
	session string
}

func (p presence) GetSessionId() string { return p.session }

type data struct {
	presence
	op   int64
	body []byte
}

func (d data) GetOpCode() int64      { return d.op }
func (d data) GetData() []byte       { return d.body }
func (d data) GetReliable() bool     { return true }
func (d data) GetReceiveTime() int64 { return 0 }

type dispatcher struct {
	runtime.MatchDispatcher
	sent []*gamepb.ServerMessage
	to   []string
}

func (d *dispatcher) BroadcastMessage(op int64, body []byte, to []runtime.Presence, _ runtime.Presence, _ bool) error {
	msg := &gamepb.ServerMessage{}
	if err := proto.Unmarshal(body, msg); err != nil {
		return err
	}
	d.sent = append(d.sent, msg)
	for _, p := range to {
		d.to = append(d.to, p.GetSessionId())
	}
	return nil
}

func start(t *testing.T) (*match, *state) {
	t.Helper()
	m := &match{}
	st, rate, _ := m.MatchInit(context.Background(), logger{}, nil, nil, map[string]interface{}{"field": "shore"})
	if rate != TickRate {
		t.Fatalf("tick rate %d", rate)
	}
	return m, st.(*state)
}

func ping(t *testing.T, seq uint32) []byte {
	t.Helper()
	b, err := proto.Marshal(&gamepb.ClientMessage{Body: &gamepb.ClientMessage_Ping{Ping: &gamepb.Ping{Seq: seq}}})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestJoinSendsWelcomeToNewcomerOnly(t *testing.T) {
	m, s := start(t)
	d := &dispatcher{}
	m.MatchJoin(context.Background(), logger{}, nil, nil, d, 0, s, []runtime.Presence{presence{session: "a"}})
	m.MatchJoin(context.Background(), logger{}, nil, nil, d, 0, s, []runtime.Presence{presence{session: "b"}})
	if len(d.sent) != 2 || d.to[1] != "b" {
		t.Fatalf("sent %d to %v", len(d.sent), d.to)
	}
	w := d.sent[0].GetWelcome()
	if w.GetProtocolVersion() != ProtocolVersion || w.GetFieldId() != "shore" {
		t.Fatalf("welcome %v", w)
	}
}

func TestPingIsAnsweredToSender(t *testing.T) {
	m, s := start(t)
	d := &dispatcher{}
	s.players["a"] = presence{session: "a"}
	m.MatchLoop(context.Background(), logger{}, nil, nil, d, 42, s, []runtime.MatchData{data{presence: presence{session: "a"}, op: OpGame, body: ping(t, 7)}})
	if len(d.sent) != 1 || d.to[0] != "a" {
		t.Fatalf("sent %v to %v", d.sent, d.to)
	}
	if p := d.sent[0].GetPong(); p.GetSeq() != 7 || p.GetServerTick() != 42 {
		t.Fatalf("pong %v", p)
	}
}

func TestBadMessagesAreIgnored(t *testing.T) {
	m, s := start(t)
	d := &dispatcher{}
	s.players["a"] = presence{session: "a"}
	from := presence{session: "a"}
	m.MatchLoop(context.Background(), logger{}, nil, nil, d, 1, s, []runtime.MatchData{
		data{presence: from, op: OpGame, body: []byte{0xff, 0xff, 0xff}},
		data{presence: from, op: 99, body: ping(t, 1)},
		data{presence: from, op: OpGame, body: make([]byte, maxMessage+1)},
		data{presence: from, op: OpGame},
	})
	if len(d.sent) != 0 {
		t.Fatalf("answered %v", d.sent)
	}
}

func TestFullFieldRejects(t *testing.T) {
	m, s := start(t)
	for i := range Capacity {
		s.players[string(rune('a'+i))] = presence{}
	}
	if _, ok, _ := m.MatchJoinAttempt(context.Background(), logger{}, nil, nil, nil, 0, s, presence{}, nil); ok {
		t.Fatal("joined a full field")
	}
}

func TestEmptyFieldCloses(t *testing.T) {
	m, s := start(t)
	for tick := range idleTicksMax {
		if m.MatchLoop(context.Background(), logger{}, nil, nil, &dispatcher{}, int64(tick), s, nil) == nil {
			if tick != idleTicksMax-1 {
				t.Fatalf("closed too early, tick %d", tick)
			}
			return
		}
	}
	t.Fatal("empty field never closed")
}

// nakama — рівно те, що потрібно каталогу локацій.
type nakama struct {
	runtime.NakamaModule
	created int
	sizes   map[string]int32
	err     error
}

func (n *nakama) MatchCreate(context.Context, string, map[string]interface{}) (string, error) {
	n.created++
	id := string(rune('A' + n.created - 1))
	n.sizes[id] = 0
	return id, n.err
}

func (n *nakama) MatchGet(_ context.Context, id string) (*api.Match, error) {
	size, ok := n.sizes[id]
	if !ok {
		return nil, nil
	}
	return &api.Match{MatchId: id, Size: size}, nil
}

func user() context.Context {
	return context.WithValue(context.Background(), runtime.RUNTIME_CTX_USER_ID, "u")
}

func TestEnterSharesOneFieldBetweenFirstPlayers(t *testing.T) {
	d, nk := &directory{}, &nakama{sizes: map[string]int32{}}
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			if _, err := d.enter(user(), logger{}, nil, nk, `{"protocol":1}`); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if nk.created != 1 {
		t.Fatalf("created %d fields", nk.created)
	}
}

func TestEnterOpensNewFieldWhenFullOrClosed(t *testing.T) {
	d, nk := &directory{}, &nakama{sizes: map[string]int32{}}
	first, _ := d.open(user(), nk)
	nk.sizes[first] = Capacity
	second, _ := d.open(user(), nk)
	delete(nk.sizes, second)
	third, _ := d.open(user(), nk)
	if first == second || second == third {
		t.Fatalf("%s %s %s", first, second, third)
	}
}

func TestEnterRejects(t *testing.T) {
	for name, c := range map[string]struct {
		ctx     context.Context
		payload string
		want    error
	}{
		"без сеансу":         {context.Background(), `{"protocol":1}`, errNoSession},
		"зіпсований запит":   {user(), `{`, errBadRequest},
		"старий застосунок":  {user(), `{"protocol":0}`, errOldClient},
		"без версії взагалі": {user(), `{}`, errOldClient},
	} {
		_, err := (&directory{}).enter(c.ctx, logger{}, nil, &nakama{sizes: map[string]int32{}}, c.payload)
		if !errors.Is(err, c.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
