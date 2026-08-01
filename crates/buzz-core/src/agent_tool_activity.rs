//! Safe, durable summaries for completed agent tool calls.
//!
//! Raw ACP observer frames may contain credentials or unrestricted command
//! output. This type deliberately accepts only a bounded, redacted summary.

use serde::{Deserialize, Serialize};

const MAX_RESULT_CHARS: usize = 1_000;

/// A member-visible terminal summary of a single channel-scoped tool call.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentToolActivity {
    /// Stable ACP tool-call identifier within the turn.
    pub tool_call_id: String,
    /// Human-readable tool title, not a raw command line.
    pub title: String,
    /// Terminal status (`completed` or `failed`).
    pub status: String,
    /// Redacted, bounded outcome preview.
    pub result: String,
}

impl AgentToolActivity {
    /// Builds a safe terminal summary. Pending/running updates remain ephemeral
    /// observer frames and must not be persisted through this type.
    pub fn new(
        tool_call_id: impl Into<String>,
        title: impl Into<String>,
        status: impl Into<String>,
        result: impl AsRef<str>,
    ) -> Self {
        Self {
            tool_call_id: tool_call_id.into(),
            title: title.into(),
            status: status.into(),
            result: redact_result(result.as_ref()),
        }
    }
}

fn redact_result(value: &str) -> String {
    let bounded: String = value.chars().take(MAX_RESULT_CHARS).collect();
    bounded
        .split_whitespace()
        .map(|part| {
            let lower = part.to_ascii_lowercase();
            if lower.starts_with("token=")
                || lower.starts_with("apikey=")
                || lower.starts_with("api_key=")
                || lower.starts_with("authorization:")
            {
                "[redacted]"
            } else {
                part
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::AgentToolActivity;

    #[test]
    fn terminal_activity_redacts_sensitive_result_values() {
        let activity = AgentToolActivity::new(
            "call-1",
            "Read file",
            "completed",
            "token=super-secret-value",
        );

        assert!(!activity.result.contains("super-secret-value"));
        assert_eq!(activity.status, "completed");
    }
}
