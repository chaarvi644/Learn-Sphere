import json
import logging
import re
from collections.abc import Iterator

import httpx

from app.config import settings

log = logging.getLogger(__name__)


class OllamaUnavailable(Exception):
    pass


def status() -> dict:
    try:
        r = httpx.get(f"{settings.ollama_base_url}/api/tags", timeout=2)
        r.raise_for_status()
        models = [m["name"] for m in r.json().get("models", [])]
        wanted = settings.ollama_chat_model
        has_model = any(m == wanted or m.split(":")[0] == wanted.split(":")[0] for m in models)
        return {"available": True, "model": wanted, "model_installed": has_model, "installed_models": models}
    except Exception:
        return {
            "available": False,
            "model": settings.ollama_chat_model,
            "model_installed": False,
            "installed_models": [],
        }


def chat(messages: list[dict], json_mode: bool = False) -> str:
    body = {"model": settings.ollama_chat_model, "messages": messages, "stream": False}
    if json_mode:
        body["format"] = "json"
    try:
        r = httpx.post(f"{settings.ollama_base_url}/api/chat", json=body, timeout=settings.ollama_timeout)
        r.raise_for_status()
        return r.json()["message"]["content"]
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise OllamaUnavailable(str(exc)) from exc


def chat_stream(messages: list[dict]) -> Iterator[str]:
    body = {"model": settings.ollama_chat_model, "messages": messages, "stream": True}
    try:
        with httpx.stream(
            "POST",
            f"{settings.ollama_base_url}/api/chat",
            json=body,
            timeout=httpx.Timeout(settings.ollama_timeout, connect=3),
        ) as r:
            if r.status_code != 200:
                r.read()
                raise OllamaUnavailable(f"Ollama returned HTTP {r.status_code}")
            for line in r.iter_lines():
                if not line:
                    continue
                data = json.loads(line)
                if data.get("error"):
                    raise OllamaUnavailable(data["error"])
                piece = data.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if data.get("done"):
                    break
    except httpx.HTTPError as exc:
        raise OllamaUnavailable(str(exc)) from exc


def extract_json(text: str) -> dict | None:
    """Pull the first JSON object out of an LLM reply (handles ```json fences / chatter)."""
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        pass
    m = re.search(r"\{.*\}", text or "", re.DOTALL)
    if m:
        try:
            return json.loads(m.group(0))
        except ValueError:
            return None
    return None
