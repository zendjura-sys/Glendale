package field

import (
	"context"
	"database/sql"
	"encoding/json"
	"sync"

	"github.com/heroiclabs/nakama-common/runtime"
)

// Коди помилок gRPC: застосунок розрізняє їх, щоб показати потрібний текст.
const (
	codeInvalidArgument    = 3
	codeFailedPrecondition = 9
	codeInternal           = 13
	codeUnauthenticated    = 16
)

var (
	errBadRequest = runtime.NewError("bad request", codeInvalidArgument)
	errOldClient  = runtime.NewError("update required", codeFailedPrecondition)
	errInternal   = runtime.NewError("internal error", codeInternal)
	errNoSession  = runtime.NewError("session required", codeUnauthenticated)
)

type enterRequest struct {
	Protocol int `json:"protocol"`
}

type enterResponse struct {
	MatchID string `json:"match_id"`
}

// directory пам’ятає відкриту копію локації. Замок потрібен, щоб двоє перших гравців
// не потрапили в різні копії: список матчів Nakama оновлюється із затримкою.
type directory struct {
	mu      sync.Mutex
	current string
}

// Register додає локацію й вхід на неї до сервера.
func Register(initializer runtime.Initializer) error {
	if err := initializer.RegisterMatch(matchName, newMatch); err != nil {
		return err
	}
	return initializer.RegisterRpc("enter_field", (&directory{}).enter)
}

func (d *directory) enter(ctx context.Context, logger runtime.Logger, _ *sql.DB, nk runtime.NakamaModule, payload string) (string, error) {
	if user, _ := ctx.Value(runtime.RUNTIME_CTX_USER_ID).(string); user == "" {
		return "", errNoSession
	}
	var req enterRequest
	if err := json.Unmarshal([]byte(payload), &req); err != nil {
		return "", errBadRequest
	}
	if req.Protocol != ProtocolVersion {
		return "", errOldClient
	}
	id, err := d.open(ctx, nk)
	if err != nil {
		logger.Error("enter_field: %v", err)
		return "", errInternal
	}
	out, err := json.Marshal(enterResponse{MatchID: id})
	if err != nil {
		return "", errInternal
	}
	return string(out), nil
}

// open повертає копію локації з вільним місцем або відкриває нову.
func (d *directory) open(ctx context.Context, nk runtime.NakamaModule) (string, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.current != "" {
		m, err := nk.MatchGet(ctx, d.current)
		if err != nil {
			return "", err
		}
		if m != nil && m.Size < Capacity {
			return d.current, nil
		}
	}
	id, err := nk.MatchCreate(ctx, matchName, map[string]interface{}{"field": startField})
	if err != nil {
		return "", err
	}
	d.current = id
	return id, nil
}
