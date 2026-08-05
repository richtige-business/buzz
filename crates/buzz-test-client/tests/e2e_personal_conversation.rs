//! End-to-end promotion tests for personal agent conversations.
//!
//! A personal agent chat is an ordinary private NIP-29 stream channel carrying
//! `conversation_kind=personal_agent` and exactly two members. Adding any third
//! member — agent or human — promotes it into an ordinary shared channel by
//! clearing that classification. The product invariant is that promotion is
//! *in place*: same channel id, same history, same membership, nothing cloned
//! and nothing migrated.
//!
//! The desktop suite covers this through its own bridge. These tests cover the
//! same flow at the relay boundary with real signed events over real
//! WebSocket/HTTP connections, and the human case runs as a genuinely separate
//! client with its own keys — which is the part a single-app test cannot prove.
//!
//! These tests require a running relay and are `#[ignore]`d by default:
//!
//! ```text
//! cargo test -p buzz-test-client --test e2e_personal_conversation -- --ignored
//! ```
//!
//! Override the relay with `RELAY_URL` (default `ws://localhost:3000`).

use std::time::Duration;

use buzz_test_client::BuzzTestClient;
use nostr::{Event, EventBuilder, Keys, Kind, Tag};

const KIND_CREATE_CHANNEL: u16 = 9007;
const KIND_UPDATE_CHANNEL: u16 = 9002;
const KIND_PUT_USER: u16 = 9000;
const KIND_CHANNEL_METADATA: u16 = 39000;
const KIND_MESSAGE: u16 = 9;
const KIND_AGENT_TOOL_ACTIVITY: u16 = 44201;

fn relay_url() -> String {
    std::env::var("RELAY_URL").unwrap_or_else(|_| "ws://localhost:3000".to_string())
}

fn relay_http_url() -> String {
    relay_url()
        .replace("wss://", "https://")
        .replace("ws://", "http://")
}

/// Submit a signed event over the HTTP bridge and require the relay to accept
/// it. Same ingest path the WebSocket uses, minus the connection bookkeeping.
async fn publish(keys: &Keys, event: Event) -> serde_json::Value {
    let response = reqwest::Client::new()
        .post(format!("{}/events", relay_http_url()))
        .header("X-Pubkey", keys.public_key().to_hex())
        .header("Content-Type", "application/json")
        .body(serde_json::to_string(&event).expect("serialize event"))
        .send()
        .await
        .expect("submit event");
    assert!(
        response.status().is_success(),
        "event submission failed: {}",
        response.status()
    );
    let body: serde_json::Value = response.json().await.expect("parse event response");
    assert!(
        body["accepted"].as_bool().unwrap_or(false),
        "event was not accepted: {body}"
    );
    body
}

/// Run a Nostr filter through the HTTP query bridge as `keys`.
async fn query(keys: &Keys, filter: serde_json::Value) -> Vec<serde_json::Value> {
    let response = reqwest::Client::new()
        .post(format!("{}/query", relay_http_url()))
        .header("X-Pubkey", keys.public_key().to_hex())
        .header("Content-Type", "application/json")
        .body(serde_json::to_string(&serde_json::json!([filter])).expect("serialize filter"))
        .send()
        .await
        .expect("submit query");
    assert!(
        response.status().is_success(),
        "query failed: {}",
        response.status()
    );
    response.json().await.expect("parse query response")
}

fn sign(keys: &Keys, kind: u16, tags: Vec<Tag>) -> Event {
    EventBuilder::new(Kind::Custom(kind), "")
        .tags(tags)
        .sign_with_keys(keys)
        .expect("sign event")
}

fn tag(parts: &[&str]) -> Tag {
    Tag::parse(parts.iter().copied()).expect("parse tag")
}

/// Create the two-member private channel a dashboard conversation starts as.
async fn create_personal_channel(owner: &Keys, agent: &Keys) -> String {
    let channel_id = uuid::Uuid::new_v4().to_string();
    publish(
        owner,
        sign(
            owner,
            KIND_CREATE_CHANNEL,
            vec![
                tag(&["h", &channel_id]),
                tag(&["name", &format!("personal-e2e-{channel_id}")]),
                tag(&["channel_type", "stream"]),
                tag(&["visibility", "private"]),
                tag(&["conversation_kind", "personal_agent"]),
            ],
        ),
    )
    .await;
    add_member(owner, &channel_id, agent).await;
    channel_id
}

async fn add_member(actor: &Keys, channel_id: &str, member: &Keys) {
    publish(
        actor,
        sign(
            actor,
            KIND_PUT_USER,
            vec![
                tag(&["h", channel_id]),
                tag(&["p", &member.public_key().to_hex()]),
            ],
        ),
    )
    .await;
}

/// Post the turn a personal conversation is judged by: the human's prompt, the
/// agent's completed reply, and one durable tool summary.
async fn post_turn(owner: &Keys, agent: &Keys, channel_id: &str) {
    publish(
        owner,
        EventBuilder::new(Kind::Custom(KIND_MESSAGE), "Audit the workspace")
            .tags(vec![tag(&["h", channel_id])])
            .sign_with_keys(owner)
            .expect("sign prompt"),
    )
    .await;
    publish(
        agent,
        EventBuilder::new(
            Kind::Custom(KIND_AGENT_TOOL_ACTIVITY),
            r#"{"toolCallId":"promotion-tool-1","title":"Inspect workspace","status":"completed","result":"Workspace context loaded."}"#,
        )
        .tags(vec![tag(&["h", channel_id])])
        .sign_with_keys(agent)
        .expect("sign tool activity"),
    )
    .await;
    publish(
        agent,
        EventBuilder::new(Kind::Custom(KIND_MESSAGE), "I inspected the workspace.")
            .tags(vec![tag(&["h", channel_id])])
            .sign_with_keys(agent)
            .expect("sign reply"),
    )
    .await;
}

/// The channel's own metadata event, which is where the classification lives.
async fn channel_metadata(reader: &Keys, channel_id: &str) -> serde_json::Value {
    for _ in 0..25 {
        let events = query(
            reader,
            serde_json::json!({ "kinds": [KIND_CHANNEL_METADATA], "#d": [channel_id], "limit": 1 }),
        )
        .await;
        if let Some(event) = events.into_iter().next() {
            return event;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    panic!("no kind:{KIND_CHANNEL_METADATA} metadata for channel {channel_id}");
}

fn conversation_kind(metadata: &serde_json::Value) -> Option<String> {
    metadata["tags"]
        .as_array()?
        .iter()
        .find(|t| t[0].as_str() == Some("conversation_kind"))
        .and_then(|t| t[1].as_str())
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

/// Everything durable this conversation has said, newest last.
async fn history(reader: &Keys, channel_id: &str) -> Vec<serde_json::Value> {
    let mut events = query(
        reader,
        serde_json::json!({
            "kinds": [KIND_MESSAGE, KIND_AGENT_TOOL_ACTIVITY],
            "#h": [channel_id],
            "limit": 100,
        }),
    )
    .await;
    events.sort_by_key(|event| event["created_at"].as_i64().unwrap_or_default());
    events
}

fn contents(events: &[serde_json::Value]) -> Vec<&str> {
    events
        .iter()
        .filter_map(|event| event["content"].as_str())
        .collect()
}

/// Clear the classification the way adding a third member does.
async fn promote(owner: &Keys, channel_id: &str) {
    publish(
        owner,
        sign(
            owner,
            KIND_UPDATE_CHANNEL,
            vec![tag(&["h", channel_id]), tag(&["conversation_kind", ""])],
        ),
    )
    .await;
}

/// Adding a second agent promotes the conversation without moving it.
#[tokio::test]
#[ignore]
async fn adding_an_agent_promotes_the_same_channel_losslessly() {
    let owner = Keys::generate();
    let agent = Keys::generate();
    let second_agent = Keys::generate();

    let channel_id = create_personal_channel(&owner, &agent).await;
    post_turn(&owner, &agent, &channel_id).await;

    let before = channel_metadata(&owner, &channel_id).await;
    assert_eq!(
        conversation_kind(&before).as_deref(),
        Some("personal_agent"),
        "a fresh dashboard conversation must be classified: {before}"
    );
    let history_before = history(&owner, &channel_id).await;
    assert_eq!(history_before.len(), 3, "expected prompt, tool, and reply");

    add_member(&owner, &channel_id, &second_agent).await;
    promote(&owner, &channel_id).await;

    let after = channel_metadata(&owner, &channel_id).await;
    assert_eq!(
        after["tags"]
            .as_array()
            .expect("tags")
            .iter()
            .find(|t| t[0].as_str() == Some("d"))
            .and_then(|t| t[1].as_str()),
        Some(channel_id.as_str()),
        "promotion must keep the same channel id, never clone it"
    );
    assert_eq!(
        conversation_kind(&after),
        None,
        "promotion must clear the classification: {after}"
    );
    assert_eq!(
        contents(&history(&owner, &channel_id).await),
        contents(&history_before),
        "promotion must retain the full history"
    );
}

/// A human third member follows the exact same path, and — the part only a
/// second client can show — can then read and write in the promoted channel.
#[tokio::test]
#[ignore]
async fn adding_a_human_promotes_the_channel_and_grants_read_write() {
    let url = relay_url();
    let owner = Keys::generate();
    let agent = Keys::generate();
    let human = Keys::generate();

    let channel_id = create_personal_channel(&owner, &agent).await;
    post_turn(&owner, &agent, &channel_id).await;
    let history_before = history(&owner, &channel_id).await;

    add_member(&owner, &channel_id, &human).await;
    promote(&owner, &channel_id).await;

    // The second human is a separate client with its own keys, authenticating
    // in its own right — not the owner's session reading its own writes.
    let mut human_ws = BuzzTestClient::connect(&url, &human)
        .await
        .expect("second human connects");

    let after = channel_metadata(&human, &channel_id).await;
    assert_eq!(
        conversation_kind(&after),
        None,
        "a human third member must promote exactly like an agent one: {after}"
    );
    assert_eq!(
        contents(&history(&human, &channel_id).await),
        contents(&history_before),
        "the promoted channel must hand the newcomer the whole history"
    );

    let posted = human_ws
        .send_event(
            EventBuilder::new(Kind::Custom(KIND_MESSAGE), "Joining the conversation")
                .tags(vec![tag(&["h", &channel_id])])
                .sign_with_keys(&human)
                .expect("sign human message"),
        )
        .await
        .expect("second human sends");
    assert!(
        posted.accepted,
        "a promoted channel must accept the human member's message: {}",
        posted.message
    );

    let owner_view = history(&owner, &channel_id).await;
    assert!(
        contents(&owner_view).contains(&"Joining the conversation"),
        "the owner must see the human member's message: {owner_view:?}"
    );

    human_ws.disconnect().await.expect("disconnect");
}
