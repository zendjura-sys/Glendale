"""Стартовий бот GameCon: /interactions (команди й кнопки) і /events (вебхук подій)."""
import os
import threading

from dotenv import load_dotenv
from flask import Flask, jsonify, request

load_dotenv()

from commands import BUTTONS, HANDLERS  # noqa: E402
from gamecon import EPHEMERAL, MESSAGE, PONG, verify_interaction, verify_webhook  # noqa: E402

app = Flask(__name__)


@app.post("/interactions")
def interactions():
    raw = request.get_data()
    if not verify_interaction(raw, request.headers.get("X-Signature-Ed25519"),
                              request.headers.get("X-Signature-Timestamp"), os.environ["GAMECON_PUBLIC_KEY"]):
        return jsonify(error="bad signature"), 401
    interaction = request.get_json()
    if interaction["type"] == 1:
        return jsonify(type=PONG)
    if interaction["type"] == 2 and interaction["data"]["name"] in HANDLERS:
        return jsonify(HANDLERS[interaction["data"]["name"]](interaction))
    if interaction["type"] == 3:
        action, _, arg = str(interaction["data"]["custom_id"]).partition(":")
        if action in BUTTONS:
            return jsonify(BUTTONS[action](interaction, arg))
    return jsonify(type=MESSAGE, data={"content": "Невідома команда.", "flags": EPHEMERAL})


def on_event(event):
    """MESSAGE_CREATE, GUILD_CREATE тощо — увімкніть потрібні в картці застосунку."""
    if event["event"] == "GUILD_CREATE":
        print("Бота додали в групу", event["data"].get("name"))


@app.post("/events")
def events():
    raw = request.get_data()
    if not verify_webhook(raw, request.headers.get("X-GameCon-Signature"),
                          request.headers.get("X-GameCon-Timestamp"), os.environ.get("GAMECON_WEBHOOK_SECRET", "")):
        return jsonify(error="bad signature"), 401
    threading.Thread(target=on_event, args=(request.get_json(),), daemon=True).start()
    return "", 204


@app.get("/health")
def health():
    return jsonify(ok=True)


if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 3000)))
