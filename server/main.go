// Модуль Nakama: правила гри GameCon. Збирається як плагін (deploy/Dockerfile).
package main

import (
	"context"
	"database/sql"

	"github.com/heroiclabs/nakama-common/runtime"

	"gamecon.online/game/server/field"
)

// InitModule викликає Nakama під час запуску.
func InitModule(_ context.Context, logger runtime.Logger, _ *sql.DB, _ runtime.NakamaModule, initializer runtime.Initializer) error {
	if err := field.Register(initializer); err != nil {
		return err
	}
	logger.Info("game module loaded, protocol %d", field.ProtocolVersion)
	return nil
}

func main() {}
