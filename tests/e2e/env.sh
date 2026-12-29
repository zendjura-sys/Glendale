# Оточення e2e: лише локальні адреси й тестові ключі (вони не секретні й діють тільки на цьому комп'ютері).
export DB_CONNECTION=sqlite DB_DATABASE="${DB_DATABASE:-$PWD/database/e2e.sqlite}" DB_URL=
export SESSION_DRIVER=file CACHE_STORE=file QUEUE_CONNECTION=sync MAIL_MAILER=log APP_ENV=local
export APP_URL=http://127.0.0.1:8134 E2E_BASE=http://127.0.0.1:8134
export BROADCAST_CONNECTION=reverb REVERB_APP_ID=e2e REVERB_APP_KEY=e2e-key REVERB_APP_SECRET=e2e-local-only
export REVERB_HOST=127.0.0.1 REVERB_PORT=8135 REVERB_SCHEME=http
export VITE_REVERB_APP_KEY=$REVERB_APP_KEY VITE_REVERB_HOST=$REVERB_HOST VITE_REVERB_PORT=$REVERB_PORT VITE_REVERB_SCHEME=http
export LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=e2ekey LIVEKIT_API_SECRET=e2e-local-only-secret-32-symbols
export MONOBANK_ACQUIRING_URL=http://127.0.0.1:8136 MONOBANK_ACQUIRING_TOKEN=e2e-token
