// Package field веде локацію: один матч Nakama — одна копія локації.
package field

import (
	"context"
	"database/sql"

	"github.com/heroiclabs/nakama-common/runtime"
	"google.golang.org/protobuf/proto"

	"gamecon.online/game/server/gamepb"
)

const (
	// ProtocolVersion має збігатися із застосунком: старий застосунок просимо оновити.
	ProtocolVersion = 1
	// TickRate — скільки разів на секунду сервер рахує світ.
	TickRate = 10
	// Capacity — скільки гравців уміщає одна копія локації.
	Capacity = 100
	// OpGame — єдиний код повідомлень Nakama; що всередині, каже protocol/game.proto.
	OpGame = 1

	matchName    = "field"
	startField   = "shore"
	maxMessage   = 1024 // байтів; довших запитів застосунок не шле
	idleTicksMax = 60 * TickRate
)

type state struct {
	id        string
	players   map[string]runtime.Presence // за сеансом: один гравець може перезайти, поки старий сеанс не закрився
	idleTicks int
}

type match struct{}

func newMatch(context.Context, runtime.Logger, *sql.DB, runtime.NakamaModule) (runtime.Match, error) {
	return &match{}, nil
}

func (*match) MatchInit(_ context.Context, _ runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, params map[string]interface{}) (interface{}, int, string) {
	id, _ := params["field"].(string)
	return &state{id: id, players: map[string]runtime.Presence{}}, TickRate, id
}

func (*match) MatchJoinAttempt(_ context.Context, _ runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, _ runtime.MatchDispatcher, _ int64, st interface{}, _ runtime.Presence, _ map[string]string) (interface{}, bool, string) {
	s := st.(*state)
	if len(s.players) >= Capacity {
		return s, false, "full"
	}
	return s, true, ""
}

func (*match) MatchJoin(_ context.Context, logger runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, dispatcher runtime.MatchDispatcher, _ int64, st interface{}, presences []runtime.Presence) interface{} {
	s := st.(*state)
	for _, p := range presences {
		s.players[p.GetSessionId()] = p
	}
	send(logger, dispatcher, presences, &gamepb.ServerMessage{Body: &gamepb.ServerMessage_Welcome{Welcome: &gamepb.Welcome{
		ProtocolVersion: ProtocolVersion,
		TickRate:        TickRate,
		FieldId:         s.id,
	}}})
	return s
}

func (*match) MatchLeave(_ context.Context, _ runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, _ runtime.MatchDispatcher, _ int64, st interface{}, presences []runtime.Presence) interface{} {
	s := st.(*state)
	for _, p := range presences {
		delete(s.players, p.GetSessionId())
	}
	return s
}

func (*match) MatchLoop(_ context.Context, logger runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, dispatcher runtime.MatchDispatcher, tick int64, st interface{}, messages []runtime.MatchData) interface{} {
	s := st.(*state)
	if len(s.players) == 0 {
		// Порожня локація закривається за хвилину; enter_field відкриє нову.
		if s.idleTicks++; s.idleTicks >= idleTicksMax {
			return nil
		}
		return s
	}
	s.idleTicks = 0
	for _, m := range messages {
		msg, ok := decode(m.GetOpCode(), m.GetData())
		if !ok {
			continue
		}
		if ping := msg.GetPing(); ping != nil {
			send(logger, dispatcher, []runtime.Presence{m}, &gamepb.ServerMessage{Body: &gamepb.ServerMessage_Pong{Pong: &gamepb.Pong{
				Seq:        ping.Seq,
				ServerTick: tick,
			}}})
		}
	}
	return s
}

func (*match) MatchTerminate(_ context.Context, _ runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, _ runtime.MatchDispatcher, _ int64, st interface{}, _ int) interface{} {
	return st
}

func (*match) MatchSignal(_ context.Context, _ runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, _ runtime.MatchDispatcher, _ int64, st interface{}, _ string) (interface{}, string) {
	return st, ""
}

// decode розбирає запит застосунку. Чужий код, зіпсовані чи завеликі дані відкидаємо мовчки.
func decode(op int64, data []byte) (*gamepb.ClientMessage, bool) {
	if op != OpGame || len(data) > maxMessage {
		return nil, false
	}
	msg := &gamepb.ClientMessage{}
	if err := proto.Unmarshal(data, msg); err != nil {
		return nil, false
	}
	return msg, true
}

func send(logger runtime.Logger, dispatcher runtime.MatchDispatcher, to []runtime.Presence, msg *gamepb.ServerMessage) {
	data, err := proto.Marshal(msg)
	if err == nil {
		err = dispatcher.BroadcastMessage(OpGame, data, to, nil, true)
	}
	if err != nil {
		logger.Error("send: %v", err)
	}
}
