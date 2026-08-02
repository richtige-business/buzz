//! Safe, durable summaries for completed agent tool calls.
//!
//! Raw ACP observer frames may contain credentials or unrestricted command
//! output. This type deliberately accepts only a bounded, redacted summary.

use serde::{Deserialize, Serialize};

const MAX_RESULT_CHARS: usize = 1_000;
const MAX_TOOL_CALL_ID_CHARS: usize = 256;
const MAX_TITLE_CHARS: usize = 160;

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

    /// Rejects payloads that did not pass through the safe terminal-summary
    /// constructor before a relay persists them.
    pub fn validate(&self) -> Result<(), String> {
        if self.tool_call_id.trim().is_empty()
            || self.tool_call_id.chars().count() > MAX_TOOL_CALL_ID_CHARS
        {
            return Err("tool_call_id must be non-empty and bounded".to_string());
        }
        if self.title.trim().is_empty() || self.title.chars().count() > MAX_TITLE_CHARS {
            return Err("title must be non-empty and bounded".to_string());
        }
        if !matches!(self.status.as_str(), "completed" | "failed") {
            return Err("status must be completed or failed".to_string());
        }
        if self.result.chars().count() > MAX_RESULT_CHARS
            || self.result != redact_result(&self.result)
        {
            return Err("result must be bounded and redacted".to_string());
        }
        Ok(())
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

    #[test]
    fn validation_rejects_non_terminal_or_unredacted_payloads() {
        let mut activity = AgentToolActivity::new("call-1", "Read file", "completed", "safe");
        activity.status = "running".to_string();
        assert!(activity.validate().is_err());

        activity.status = "completed".to_string();
        activity.result = "token=super-secret-value".to_string();
        assert!(activity.validate().is_err());

        activity.result = "safe".to_string();
        activity.tool_call_id.clear();
        assert!(activity.validate().is_err());
    }
}
