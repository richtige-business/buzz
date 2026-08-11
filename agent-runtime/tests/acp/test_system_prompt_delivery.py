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
        monkeypatch.setattr(
            agent, "_pop_pending_system_prompt", lambda _cwd: None
        )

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
