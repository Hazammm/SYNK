"""Configuration for the agent service, read once from environment variables."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

# Best first. The last three are strong but usually hang on the free tier, so they are only a last resort.
DEFAULT_MODEL = ",".join(f"google_genai:{name}" for name in (
    "gemini-4-hydrogen", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
    "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash",
))


@dataclass(frozen=True)
class Settings:
    # Shared with the Next.js server, which must present it on every request.
    service_secret: str
    # Where tool calls are sent. From inside Docker this is the host machine.
    api_url: str = "http://localhost:3000"
    # "<provider>:<model>", for example "groq:llama-3.3-70b-versatile" or "ollama:qwen3".
    # Several, separated by commas, are asked in order when one is out of quota, busy or slow.
    model: str = DEFAULT_MODEL
    data_dir: Path = Path("data")
    # When to abandon one model's request. Google refuses anything under 10 seconds.
    model_timeout: float = 12.0
    # Upper bound on graph steps in one turn; each model call and each tool run is a step.
    max_steps: int = 14


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    env = os.environ if env is None else env
    secret = env.get("AI_SERVICE_SECRET", "").strip()
    if len(secret) < 32:
        raise RuntimeError("Set AI_SERVICE_SECRET to a random value of at least 32 characters, the same one the Next.js server uses.")
    return Settings(
        service_secret=secret,
        api_url=env.get("NEXTJS_API_URL", "").strip() or Settings.api_url,
        model=env.get("LLM_MODEL", "").strip() or DEFAULT_MODEL,
        data_dir=Path(env.get("AGENT_DATA_DIR", "").strip() or "data"),
    )
