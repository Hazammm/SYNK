"""Creates the chat model. The providers are a setting, so switching needs no code change."""

from __future__ import annotations

import logging
import os
import time
from collections.abc import Callable, Sequence
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from typing import Any

from langchain.chat_models import init_chat_model
from langchain_core.messages import AnyMessage

from .runner import QUOTA_REPLY, provider_problem
from .settings import Settings

log = logging.getLogger("uvicorn.error")

# How long to leave a model alone after it fails, in seconds.
REST_MINUTE_QUOTA = 60
REST_BUSY = 5 * 60
REST_DAY = 60 * 60  # out of its daily quota, or not offered to this key
# Seconds to wait for a model before also asking the next one. The first answer wins.
PATIENCE = 7
# Once this many seconds have passed without an answer, no further model is asked.
STOP_ASKING_AFTER = 20


def rest_after(error: BaseException) -> int | None:
    """Seconds to rest a model after this error, or None when another model would not help."""
    text = f"{type(error).__name__} {error}".lower()
    if "404" in text or "not_found" in text:
        return REST_DAY
    problem = provider_problem(error)
    if problem == QUOTA_REPLY:
        return REST_DAY if "perday" in text else REST_MINUTE_QUOTA
    return REST_BUSY if problem else None


class ModelChain:
    """Asks the best model that is available, in order of preference.

    Free quotas are counted per model, so when one is out of quota, overloaded or slow the next one is
    asked the same thing, and the first answer is used. Asking twice is safe: a model only proposes tool
    calls, and the graph runs them once. A failed or slow model is then skipped for a while.
    """

    def __init__(self, models: Sequence[tuple[str, Any]], patience: float = PATIENCE, clock: Callable[[], float] = time.monotonic) -> None:
        self.models = list(models)
        self.patience = patience
        self.clock = clock
        self.resting: dict[str, float] = {}
        self.pool = ThreadPoolExecutor(max_workers=16, thread_name_prefix="model")

    def bind_tools(self, tools: Any, **kwargs: Any) -> "ModelChain":
        return ModelChain([(name, model.bind_tools(tools, **kwargs)) for name, model in self.models], self.patience, self.clock)

    def rest(self, name: str, seconds: int, reason: str) -> None:
        self.resting[name] = self.clock() + seconds
        log.warning("%s %s; resting it for %d seconds.", name, reason, seconds)

    def invoke(self, messages: list[AnyMessage]) -> AnyMessage:
        started = self.clock()
        # When every model is resting, try them all again rather than refuse outright.
        waiting = [item for item in self.models if self.resting.get(item[0], 0) <= started] or list(self.models)
        running: dict[Future[AnyMessage], str] = {}
        error: BaseException = RuntimeError("No model is configured.")
        while running or waiting:
            if waiting and running and self.clock() - started >= STOP_ASKING_AFTER:
                waiting = []
            if waiting:
                name, model = waiting.pop(0)
                running[self.pool.submit(model.invoke, messages)] = name
            finished, _ = wait(running, timeout=self.patience if waiting else None, return_when=FIRST_COMPLETED)
            for future in finished:
                name = running.pop(future)
                if future.exception() is None:
                    for slow in running.values():
                        self.rest(slow, REST_BUSY, "was too slow")
                    return future.result()
                error = future.exception()
                seconds = rest_after(error)
                if seconds is None:
                    raise error
                self.rest(name, seconds, f"failed ({type(error).__name__})")
        raise error


def build_model(settings: Settings) -> ModelChain:
    # The PRD names the key LLM_API_KEY; Google's SDK looks for GOOGLE_API_KEY.
    if "google_genai:" in settings.model and not os.environ.get("GOOGLE_API_KEY") and os.environ.get("LLM_API_KEY"):
        os.environ["GOOGLE_API_KEY"] = os.environ["LLM_API_KEY"]
    names = [name.strip() for name in settings.model.split(",") if name.strip()]
    # Temperature 0 keeps tool choices as repeatable as the provider allows.
    return ModelChain([(name, init_chat_model(name, temperature=0, timeout=settings.model_timeout, max_retries=1)) for name in names])
