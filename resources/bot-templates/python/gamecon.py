"""Мінімальний клієнт API ботів GameCon: підпис взаємодій, підпис вебхуків і REST-запити."""
import hashlib
import hmac
import os
import time
from urllib.parse import quote

import requests
from nacl.exceptions import BadSignatureError
from nacl.signing import VerifyKey

API = os.environ.get("GAMECON_API", "https://gamecon.online/api/bot/v10")

PONG, MESSAGE, DEFER, ACK_BUTTON, UPDATE = 1, 4, 5, 6, 7
EPHEMERAL = 64


def verify_interaction(raw: bytes, signature: str | None, timestamp: str | None, public_key_hex: str) -> bool:
    """Ed25519: X-Signature-Ed25519 від (X-Signature-Timestamp + сире тіло)."""
    if not signature or not timestamp:
        return False
    try:
        VerifyKey(bytes.fromhex(public_key_hex)).verify(timestamp.encode() + raw, bytes.fromhex(signature))
        return True
    except (BadSignatureError, ValueError):
        return False


def verify_webhook(raw: bytes, signature: str | None, timestamp: str | None, secret: str) -> bool:
    """X-GameCon-Signature = "sha256=" + HMAC-SHA256(секрет, "timestamp.тіло")."""
    if not signature or not timestamp or not secret or abs(time.time() - int(timestamp)) > 300:
        return False
    expected = "sha256=" + hmac.new(secret.encode(), timestamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def api(method: str, path: str, body=None, reason: str | None = None):
    """REST-запит від імені бота. reason — причина для журналу групи (модерація)."""
    headers = {"Authorization": f"Bot {os.environ['GAMECON_TOKEN']}"}
    if reason:
        headers["X-Audit-Log-Reason"] = quote(reason)
    res = requests.request(method, API + path, json=body, headers=headers, timeout=10)
    if res.status_code == 429:
        time.sleep(float(res.headers.get("Retry-After", 1)))
        return api(method, path, body, reason)
    res.raise_for_status()
    return None if res.status_code == 204 else res.json()


def send(channel_id: str, message):
    """Повідомлення в канал у будь-який час."""
    return api("POST", f"/channels/{channel_id}/messages", {"content": message} if isinstance(message, str) else message)
