"""Falling back between models, with scripted models and a clock the test controls."""

import threading

import pytest
from langchain_core.messages import AIMessage, HumanMessage

from synk_agent.model import REST_BUSY, REST_DAY, REST_MINUTE_QUOTA, STOP_ASKING_AFTER, ModelChain, rest_after

from .fakes import ScriptedModel

HI = [HumanMessage("hi")]
BUSY = "503 UNAVAILABLE. This model is currently experiencing high demand"


class Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


def chain(clock, **replies):
    models = {name: ScriptedModel(replies=script) for name, script in replies.items()}
    return ModelChain(list(models.items()), clock=clock), models


def test_the_best_model_answers_when_it_is_available():
    models, scripted = chain(Clock(), best=[AIMessage("from best")], spare=[])
    assert models.invoke(HI).content == "from best"
    assert scripted["spare"].seen == []


def test_the_next_model_answers_and_the_failed_one_rests_until_its_time_is_up():
    clock = Clock()
    models, scripted = chain(clock, best=[RuntimeError(BUSY), AIMessage("best again")], spare=[AIMessage("one"), AIMessage("two")])
    models = models.bind_tools([])
    assert models.invoke(HI).content == "one"
    clock.now += REST_BUSY - 1
    assert models.invoke(HI).content == "two"
    assert len(scripted["best"].seen) == 1  # skipped, so nobody waited for it again
    clock.now += 2
    assert models.invoke(HI).content == "best again"


def test_when_every_model_is_resting_they_are_tried_again():
    models, _ = chain(Clock(), best=[RuntimeError(BUSY), AIMessage("recovered")], spare=[RuntimeError("429 quota")])
    with pytest.raises(RuntimeError, match="429"):
        models.invoke(HI)
    assert models.invoke(HI).content == "recovered"


def test_a_slow_model_does_not_hold_up_the_answer_and_then_rests():
    release = threading.Event()

    class Slow:
        calls = 0

        def invoke(self, messages):
            self.calls += 1
            release.wait(10)
            return AIMessage("too late")

    slow, spare = Slow(), ScriptedModel(replies=[AIMessage("quick"), AIMessage("quick again")])
    models = ModelChain([("slow", slow), ("spare", spare)], patience=0.05)
    try:
        assert models.invoke(HI).content == "quick"
        assert models.invoke(HI).content == "quick again"
        assert slow.calls == 1
    finally:
        release.set()


def test_no_more_models_are_asked_once_too_much_time_has_passed():
    clock = Clock()

    class Hanging:
        def invoke(self, messages):
            clock.now += STOP_ASKING_AFTER
            threading.Event().wait(0.2)
            raise TimeoutError("The read operation timed out")

    last = ScriptedModel(replies=[])
    models = ModelChain([("slow", Hanging()), ("last", last)], patience=0.05, clock=clock)
    with pytest.raises(TimeoutError):
        models.invoke(HI)
    assert last.seen == []


def test_errors_another_model_cannot_fix_are_raised_at_once():
    models, scripted = chain(Clock(), best=[ValueError("bad request")], spare=[])
    with pytest.raises(ValueError):
        models.invoke(HI)
    assert scripted["spare"].seen == []


@pytest.mark.parametrize(("message", "seconds"), [
    ("429 RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel-FreeTier", REST_DAY),
    ("429 RESOURCE_EXHAUSTED GenerateRequestsPerMinutePerProjectPerModel-FreeTier", REST_MINUTE_QUOTA),
    ("404 NOT_FOUND. This model is no longer available to new users", REST_DAY),
    ("504 DEADLINE_EXCEEDED", REST_BUSY),
    ("400 INVALID_ARGUMENT", None),
])
def test_how_long_a_model_rests(message, seconds):
    assert rest_after(RuntimeError(message)) == seconds
