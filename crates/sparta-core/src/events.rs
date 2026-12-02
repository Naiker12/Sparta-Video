use serde::Serialize;
use serde_json::Value;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ChatPhase {
    ReadingContext,
    WaitingProvider,
    Generating,
    Validating,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ChatEvent {
    Started {
        #[serde(rename = "requestId")]
        request_id: String,
    },
    Phase {
        phase: ChatPhase,
        detail: Option<String>,
    },
    Reasoning {
        text: String,
    },
    Text {
        delta: String,
    },
    ToolCall {
        name: String,
        arguments: Value,
    },
    Usage {
        #[serde(rename = "inputTokens")]
        input_tokens: u32,
        #[serde(rename = "outputTokens")]
        output_tokens: u32,
        #[serde(rename = "msToFirstToken")]
        ms_to_first_token: u64,
    },
    Done {
        #[serde(rename = "finishReason")]
        finish_reason: String,
    },
    Error {
        code: String,
        message: String,
    },
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum JobEvent {
    Queued {
        #[serde(rename = "jobId")]
        job_id: String,
    },
    Progress {
        done: u32,
        total: u32,
        label: String,
    },
    Done {
        #[serde(rename = "mimeType")]
        mime_type: String,
        extension: String,
        #[serde(rename = "dataBase64")]
        data_base64: String,
    },
    Failed {
        code: String,
        message: String,
    },
}
