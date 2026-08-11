"""Regression lock for Buzz-authored system-prompt delivery (Task 6b).

Context (see .superpowers/sdd/PHASE1_DURCHSTICH/task-6-brief.md and the
recon report it points at): Buzz's ACP client sends the owner's typed
system prompt as a **non-spec** top-level ``systemPrompt`` field on
``session/new``. The real ``agent-client-protocol`` schema has no such
field, and pydantic's default ``extra="ignore"`` behavior drops unknown
top-level keys during validation — so no matter what ``new_session()``'s
signature accepts, that field never reaches it through the normal path.

Historically the prompt "worked" only by accident: because we reported
``protocolVersion: 1``, Buzz's own fallback for agents that haven't
negotiated its systemPrompt extension re-injected the prompt as
``[System]``-labeled **plain user-turn text on every single turn** instead
(see ``crates/buzz-acp/src/queue.rs::format_prompt``,
``has_system_prompt_support`` in ``crates/buzz-acp/src/pool.rs``). That is
not a real system role, has no persistence, and costs tokens every turn.

This test pins the *fixed* mechanism end-to-end:

  1. ``HermesACPAgent.initialize()`` negotiates protocol version down to
     ``min(client-requested, _MAX_SUPPORTED_PROTOCOL_VERSION)`` — so a
     client that itself requests ``protocolVersion: 2`` (Buzz does — see
     ``crates/buzz-acp/src/acp.rs::build_initialize_params``) gets "2" back,
     which per Buzz's own logic stops the legacy per-turn "[System]"
     injection and switches Buzz to sending the prompt exactly once, on
     ``session/new``.
  2. ``HermesACPAgent.observe_raw_message`` — registered as an
     ``acp.connection`` stream observer in ``acp_adapter/entry.py`` — sees
     the RAW (pre-validation) JSON-RPC ``session/new`` params and recovers
     the ``systemPrompt`` field that pydantic would otherwise silently drop.
  3. ``new_session()`` applies that captured text as a real per-session
     system prompt (``AIAgent.ephemeral_system_prompt``, folded into the
     ``role: "system"`` message on every API call) rather than as injected
     conversation text.

THE ACTUAL RISK THIS GUARDS AGAINST: steps 1 and 2 are two independent
pieces of code that must both keep working together. If a future,
"obviously correct" change reports a higher protocol version (or otherwise
changes what we advertise) WITHOUT also keeping the raw-message capture
alive, Buzz will — correctly, per its own code — stop re-injecting the
prompt as per-turn text, believing we now handle ``systemPrompt`` properly.
If step 2 has meanwhile bit-rotted or been removed, delivery silently drops
to zero for every Buzz-managed agent: no error, no log, just an agent that
quietly ignores the owner's configured persona. This test must fail loudly
the moment either half breaks.
"""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock

import pytest

from acp.connection import StreamDirection, StreamEvent
from acp.schema import NewSessionRequest

from acp_adapter.server import HermesACPAgent, _MAX_SUPPORTED_PROTOCOL_VERSION
from acp_adapter.session import SessionManager


def _session_new_wire_message(cwd: str, system_prompt: str) -> dict:
    """Build the exact wire shape Buzz sends for ``session/new``.

    Mirrors ``crates/buzz-acp/src/acp.rs`` (``session_new_full``): a
    top-level, non-spec ``systemPrompt`` string alongside the real ``cwd``
    field.
    """
    return {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "session/new",
        "params": {
            "cwd": cwd,
            "mcpServers": [],
            "systemPrompt": system_prompt,
        },
    }


class TestRealSchemaDropsBuzzsSystemPromptField:
    """Pins WHY a raw-message capture is necessary at all.

    If a future upstream ``agent-client-protocol`` release adds a real
    ``systemPrompt`` field to ``NewSessionRequest``, this test starts
    failing (the field would survive validation) — a signal that the
    workaround in ``HermesACPAgent`` could be simplified, not a silent
    surprise.
    """

    def test_pydantic_validation_drops_unknown_system_prompt_field(self):
        raw = {
            "cwd": "/tmp/some-agent-home",
            "mcpServers": [],
            "systemPrompt": "You are a pirate.",
        }
        validated = NewSessionRequest.model_validate(raw)

        assert "systemPrompt" not in NewSessionRequest.model_fields
        assert not hasattr(validated, "system_prompt")
        assert not hasattr(validated, "systemPrompt")


@pytest.fixture()
def mock_manager():
    return SessionManager(agent_factory=lambda: MagicMock(name="MockAIAgent"))


@pytest.fixture()
def agent(mock_manager):
    return HermesACPAgent(session_manager=mock_manager)


class TestProtocolVersionNegotiation:
    """Half 1: we must echo back what the client asked, capped at what we
    support — never unconditionally claim a higher version for every
    client (that would risk confusing spec-only ACP clients, e.g. Zed,
    that never asked for Buzz's extension)."""

    @pytest.mark.asyncio
    async def test_client_requesting_v1_gets_v1_back_unaffected(self, agent):
        resp = await agent.initialize(protocol_version=1)
        assert resp.protocol_version == 1

    @pytest.mark.asyncio
    async def test_client_requesting_v2_gets_v2_back(self, agent):
        resp = await agent.initialize(protocol_version=2)
        assert resp.protocol_version == 2
        assert resp.protocol_version == _MAX_SUPPORTED_PROTOCOL_VERSION

    @pytest.mark.asyncio
    async def test_never_advertises_above_what_we_actually_support(self, agent):
        resp = await agent.initialize(protocol_version=99)
        assert resp.protocol_version == _MAX_SUPPORTED_PROTOCOL_VERSION


class TestSystemPromptDeliveryEndToEnd:
    """Half 2 (THE regression lock): a system prompt set in Buzz's raw
    ``session/new.systemPrompt`` must reach the spawned agent as a real
    system prompt, not per-turn text."""

    @pytest.mark.asyncio
    async def test_raw_system_prompt_reaches_new_session_as_ephemeral_system_prompt(
        self, agent
    ):
        cwd = "/tmp/buzz-agent-home-alpha"
        prompt_text = "You are Grumpy the pirate. Answer only in nautical grumbles."

        # Simulate the observer firing on the incoming wire message BEFORE
        # the router/pydantic ever sees it — exactly what
        # acp.connection.Connection does in _receive_loop.
        event = StreamEvent(
            direction=StreamDirection.INCOMING,
            message=_session_new_wire_message(cwd, prompt_text),
        )
        agent.observe_raw_message(event)

        response = await agent.new_session(cwd=cwd)

        state = agent.session_manager.get_session(response.session_id)
        assert state is not None
        assert state.agent.ephemeral_system_prompt == prompt_text

    @pytest.mark.asyncio
    async def test_without_a_captured_prompt_new_session_sets_nothing(self, agent):
        """Sessions with no observed systemPrompt must not spuriously pick
        one up (e.g. leaking a previous session's prompt)."""
        response = await agent.new_session(cwd="/tmp/buzz-agent-home-no-prompt")
        state = agent.session_manager.get_session(response.session_id)
        assert state is not None
        # SessionManager.create_session only does
        # ``agent.ephemeral_system_prompt = system_prompt`` when a prompt
        # was actually captured. With nothing captured, the mock's
        # auto-vivified attribute was never explicitly assigned a string —
        # it stays an (unset) MagicMock, not the text of any prompt.
        assert not isinstance(state.agent.ephemeral_system_prompt, str)

    @pytest.mark.asyncio
    async def test_captured_prompts_are_consumed_fifo_per_cwd_not_leaked_cross_session(
        self, agent
    ):
        """Two sessions on two different cwds must each get their own
        prompt, not the other's — and a captured prompt must not be
        replayed into a later session/new for the same cwd."""
        cwd_a = "/tmp/buzz-agent-home-a"
        cwd_b = "/tmp/buzz-agent-home-b"
        prompt_a = "You are Agent A: terse and formal."
        prompt_b = "You are Agent B: chatty and casual."

        agent.observe_raw_message(
            StreamEvent(
                direction=StreamDirection.INCOMING,
                message=_session_new_wire_message(cwd_a, prompt_a),
            )
        )
        agent.observe_raw_message(
            StreamEvent(
                direction=StreamDirection.INCOMING,
                message=_session_new_wire_message(cwd_b, prompt_b),
            )
        )

        resp_a = await agent.new_session(cwd=cwd_a)
        resp_b = await agent.new_session(cwd=cwd_b)

        state_a = agent.session_manager.get_session(resp_a.session_id)
        state_b = agent.session_manager.get_session(resp_b.session_id)
        assert state_a.agent.ephemeral_system_prompt == prompt_a
        assert state_b.agent.ephemeral_system_prompt == prompt_b

        # A second session/new on cwd_a with nothing newly observed must NOT
        # replay prompt_a — the pending queue must have been drained.
        resp_a2 = await agent.new_session(cwd=cwd_a)
        state_a2 = agent.session_manager.get_session(resp_a2.session_id)
        assert not isinstance(state_a2.agent.ephemeral_system_prompt, str)

    @pytest.mark.asyncio
    async def test_meta_extensibility_slot_is_also_honored(self, agent):
        """Forward-compat: if Buzz (or any client) moves the field into the
        spec-sanctioned ``_meta.systemPrompt`` / ``_meta.buzz.systemPrompt``
        slot instead of a bare top-level key, delivery must keep working."""
        cwd = "/tmp/buzz-agent-home-meta"
        prompt_text = "Delivered via _meta.buzz.systemPrompt"
        message = {
            "jsonrpc": "2.0",
            "id": 7,
            "method": "session/new",
            "params": {
                "cwd": cwd,
                "mcpServers": [],
                "_meta": {"buzz": {"systemPrompt": prompt_text}},
            },
        }
        agent.observe_raw_message(
            StreamEvent(direction=StreamDirection.INCOMING, message=message)
        )

        response = await agent.new_session(cwd=cwd)
        state = agent.session_manager.get_session(response.session_id)
        assert state.agent.ephemeral_system_prompt == prompt_text

    @pytest.mark.asyncio
    async def test_regression_simulating_capture_removed_shows_the_failure_mode(
        self, agent, monkeypatch
    ):
        """Directly demonstrates the danger the brief warns about: if the
        raw-message capture path is disabled (e.g. a future refactor drops
        it) while we still negotiate protocol_version >= 2 with Buzz,
        nothing delivers the system prompt at all — proving why this lock
        must exist and fail loudly rather than degrade silently.
        """
        cwd = "/tmp/buzz-agent-home-regressed"
        prompt_text = "This must not silently vanish."

        # Disable exactly the mechanism this test suite locks in place.
        # ``_pop_pending_system_prompt`` is ``async def`` in production
        # (see fix-round-1 / the same-cwd concurrency lock below), so the
        # replacement must be awaitable too.
        async def _disabled_pop(_cwd):
            return None

        monkeypatch.setattr(agent, "_pop_pending_system_prompt", _disabled_pop)

        agent.observe_raw_message(
            StreamEvent(
                direction=StreamDirection.INCOMING,
                message=_session_new_wire_message(cwd, prompt_text),
            )
        )
        response = await agent.new_session(cwd=cwd)
        state = agent.session_manager.get_session(response.session_id)

        # With the capture path disabled, the prompt is lost — this is the
        # exact silent-failure mode the brief flags. Asserting it here (as
        # a `!=`, inside a test explicitly named "regression_simulating")
        # documents the failure mode for readers; the OTHER tests in this
        # file are the ones that must stay green in real, unmonkeypatched
        # code.
        assert state.agent.ephemeral_system_prompt != prompt_text


class TestSameCwdConcurrencyDoesNotCrossWire:
    """Fix-round-1, IMPORTANT finding 1 (task-6-review.md).

    ``observe_raw_message`` always sees ``session/new`` requests in true
    arrival order (synchronous, in ``Connection._receive_loop``, strictly
    before dispatch). But the vendored ACP router dispatches every incoming
    request as an independent fire-and-forget ``asyncio.Task``
    (``acp/task/dispatcher.py::_dispatch_request``) — there is no ordering
    guarantee across two such tasks once any ``await`` is involved. Two
    ``session/new`` calls for the SAME ``cwd`` are a realistic case in a
    multi-agent workspace (a Buzz retry, a resume+create race, two agents
    sharing a home), not an exotic one.

    The original (fix-round-0) implementation correlated purely by
    "whichever ``new_session()`` call happens to run its pop statement
    first" — correct only by the accident that ``_pop_pending_system_prompt``
    was the very first synchronous statement, with zero ``await`` before it.
    Insert any ``await`` before that line (an auth check, a semaphore, a
    session-limit backpressure wait — all plausible future additions) and
    two concurrent ``session/new`` calls on the same ``cwd`` can hand
    session A the prompt meant for session B: a correctness *and*
    confidentiality bug (one customer's agent silently adopting another's
    instructions), and one that would stay invisible to
    ``test_captured_prompts_are_consumed_fifo_per_cwd_not_leaked_cross_session``
    above, which only ever exercises two DIFFERENT cwds concurrently.

    The fix: ``new_session`` now holds a per-cwd ``asyncio.Lock`` across the
    entire "pop the queued prompt for this cwd, then create the session"
    critical section (see ``HermesACPAgent._get_cwd_session_new_lock`` /
    ``_pop_pending_system_prompt``), making the pairing atomic by
    construction rather than by statement-order luck — correct regardless
    of what awaits get added around it later.

    This test simulates exactly the "await inserted before the pop"
    scenario by wrapping ``_pop_pending_system_prompt`` so the FIRST call to
    reach it pauses (on a controllable ``asyncio.Event``) after having been
    entered, and only resumes once the SECOND concurrent ``new_session``
    call for the same cwd has had a real chance to run. Run against the
    pre-fix implementation (no lock), this reliably reproduces cross-wiring
    every time — it is not a flaky race, the interleaving is forced
    deterministically. Run against the fixed implementation, the second
    call blocks on the lock and cannot even attempt its own pop until the
    first call's critical section (pop + create_session) has completed.
    """

    @pytest.mark.asyncio
    async def test_concurrent_session_new_on_same_cwd_do_not_cross_wire(
        self, agent, monkeypatch
    ):
        cwd = "/tmp/buzz-agent-home-same-cwd-race"
        prompt_a = "Session A's prompt: you are Agent A."
        prompt_b = "Session B's prompt: you are Agent B."

        # Arrival order matters: A observed strictly before B, matching a
        # real receive loop.
        agent.observe_raw_message(
            StreamEvent(
                direction=StreamDirection.INCOMING,
                message=_session_new_wire_message(cwd, prompt_a),
            )
        )
        agent.observe_raw_message(
            StreamEvent(
                direction=StreamDirection.INCOMING,
                message=_session_new_wire_message(cwd, prompt_b),
            )
        )

        first_call_entered_pop = asyncio.Event()
        second_call_attempted = asyncio.Event()
        release_first_call = asyncio.Event()

        real_pop = HermesACPAgent._pop_pending_system_prompt
        entries: list[int] = []

        async def instrumented_pop(self_, target_cwd):
            entries.append(1)
            if len(entries) == 1:
                # Simulate "a future await inserted before the pop" — pause
                # here, still logically mid-critical-section, and give the
                # second concurrent new_session() call a real chance to run
                # (and, under the fixed implementation, to block on the
                # per-cwd lock) before we resume and actually pop.
                first_call_entered_pop.set()
                await release_first_call.wait()
            return await real_pop(self_, target_cwd)

        monkeypatch.setattr(HermesACPAgent, "_pop_pending_system_prompt", instrumented_pop)

        async def call_a():
            return await agent.new_session(cwd=cwd)

        async def call_b():
            await first_call_entered_pop.wait()
            # Signal our attempt BEFORE calling new_session — under the
            # fixed (locked) implementation this call will immediately
            # block on the lock and never even reach instrumented_pop
            # until call_a releases it, so the signal cannot depend on
            # reaching the pop (that would deadlock against the correct,
            # locked implementation).
            second_call_attempted.set()
            return await agent.new_session(cwd=cwd)

        async def releaser():
            await second_call_attempted.wait()
            # Yield once so call_b's own attempt to enter new_session()
            # (and, under the fix, its lock-acquire attempt) actually runs
            # before we let call_a resume and complete its critical
            # section.
            await asyncio.sleep(0)
            release_first_call.set()

        resp_a, resp_b, _ = await asyncio.gather(call_a(), call_b(), releaser())

        state_a = agent.session_manager.get_session(resp_a.session_id)
        state_b = agent.session_manager.get_session(resp_b.session_id)

        assert state_a.agent.ephemeral_system_prompt == prompt_a, (
            "Session A received the wrong prompt — cross-wired with B. "
            f"got={state_a.agent.ephemeral_system_prompt!r}"
        )
        assert state_b.agent.ephemeral_system_prompt == prompt_b, (
            "Session B received the wrong prompt — cross-wired with A. "
            f"got={state_b.agent.ephemeral_system_prompt!r}"
        )
