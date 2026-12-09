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
    ToolStarted {
        #[serde(rename = "callId")]
        call_id: String,
        name: String,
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

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct SceneSummary {
    pub scene_id: String,
    pub index: u32,
    pub title: String,
    pub duration_ms: u64,
    pub visual_prompt: String,
    pub narration: String,
}

#[derive(Clone, Debug, Default, Serialize, PartialEq, Eq)]
pub struct AgentUsage {
    pub input_tokens: u32,
    pub output_tokens: u32,
    pub ms_to_first_token: u64,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AgentEvent {
    RunStarted {
        run_id: String,
    },
    Phase {
        run_id: String,
        phase: ChatPhase,
        detail: Option<String>,
    },
    ReasoningDelta {
        run_id: String,
        text: String,
    },
    TextDelta {
        run_id: String,
        text: String,
    },

    // Artefactos: siempre por referencia (ids y rutas, nunca pixeles/base64)
    ScriptReady {
        run_id: String,
        script_id: String,
        scenes: Vec<SceneSummary>,
    },
    ImageStarted {
        run_id: String,
        scene_id: String,
    },
    ImageReady {
        run_id: String,
        scene_id: String,
        asset_id: String,
        thumb_path: String,
        w: u32,
        h: u32,
    },
    AudioReady {
        run_id: String,
        asset_id: String,
        duration_ms: u64,
        waveform_path: String,
    },
    TimelineDiff {
        run_id: String,
        checkpoint_id: String,
        added: u32,
        removed: u32,
        changed: u32,
    },

    ToolStarted {
        run_id: String,
        call_id: String,
        name: String,
    },
    ToolProgress {
        run_id: String,
        call_id: String,
        pct: f32,
    },
    ToolFinished {
        run_id: String,
        call_id: String,
        name: String,
        ok: bool,
        arguments: Option<Value>,
    },

    NeedsApproval {
        run_id: String,
        call_id: String,
        summary: String,
    },
    RunFinished {
        run_id: String,
        finish_reason: String,
        usage: AgentUsage,
    },
    RunFailed {
        run_id: String,
        code: String,
        error: String,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_event_serializes_with_snake_case_tag() {
        let ev = AgentEvent::ImageReady {
            run_id: "run-1".into(),
            scene_id: "scene-1".into(),
            asset_id: "asset-1".into(),
            thumb_path: "cache/abc_256.jpg".into(),
            w: 1080,
            h: 1920,
        };
        let json = serde_json::to_value(&ev).expect("serialize");
        assert_eq!(json["type"], "image_ready");
        assert_eq!(json["run_id"], "run-1");
        assert_eq!(json["thumb_path"], "cache/abc_256.jpg");
    }

    #[test]
    fn agent_event_tool_finished_serializes_arguments() {
        let ev = AgentEvent::ToolFinished {
            run_id: "run-2".into(),
            call_id: "call-0".into(),
            name: "propose_timeline_edits".into(),
            ok: true,
            arguments: Some(serde_json::json!({ "title": "Test" })),
        };
        let json = serde_json::to_value(&ev).expect("serialize");
        assert_eq!(json["type"], "tool_finished");
        assert_eq!(json["call_id"], "call-0");
        assert_eq!(json["ok"], true);
        assert_eq!(json["arguments"]["title"], "Test");
    }
}
