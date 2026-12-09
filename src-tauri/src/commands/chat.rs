use crate::secrets::api_key_for;
use crate::state::AppState;
use sparta_ai::{AgentEventSink, EventSink};
use sparta_core::{AgentEvent, ChatEvent, ChatRequest};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::State;
use tokio_util::sync::CancellationToken;

static REQUEST_COUNTER: AtomicU64 = AtomicU64::new(1);

struct ChannelSink(Channel<ChatEvent>);

impl EventSink for ChannelSink {
    fn emit(&self, event: ChatEvent) {
        let _ = self.0.send(event);
    }
}

struct AgentChannelSink(Channel<AgentEvent>);

impl AgentEventSink for AgentChannelSink {
    fn emit(&self, event: AgentEvent) {
        let _ = self.0.send(event);
    }
}

#[tauri::command]
pub async fn run_agent(
    state: State<'_, AppState>,
    request: ChatRequest,
    on_event: Channel<AgentEvent>,
) -> Result<String, String> {
    let run_id = request.request_id.clone().unwrap_or_else(|| {
        format!("run-{}", REQUEST_COUNTER.fetch_add(1, Ordering::Relaxed))
    });
    let api_key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    let cancel = CancellationToken::new();
    state.cancels.insert(run_id.clone(), cancel.clone());

    let sink = Arc::new(AgentChannelSink(on_event));
    let result = sparta_ai::stream_agent(
        &state.http,
        &request,
        &api_key,
        run_id.clone(),
        sink.clone(),
        &cancel,
    )
    .await;

    state.cancels.remove(&run_id);

    if let Err(ref err) = result {
        sink.emit(AgentEvent::RunFailed {
            run_id,
            code: err.code().to_string(),
            error: err.to_string(),
        });
    }

    result.map_err(String::from)
}

#[tauri::command]
pub async fn chat_stream(
    state: State<'_, AppState>,
    request: ChatRequest,
    on_event: Channel<ChatEvent>,
) -> Result<String, String> {
    let request_id = request.request_id.clone().unwrap_or_else(|| {
        format!("chat-{}", REQUEST_COUNTER.fetch_add(1, Ordering::Relaxed))
    });
    let api_key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    let cancel = CancellationToken::new();
    state.cancels.insert(request_id.clone(), cancel.clone());

    let sink = ChannelSink(on_event);
    let result = sparta_ai::stream_chat(
        &state.http,
        &request,
        &api_key,
        request_id.clone(),
        &sink,
        &cancel,
    )
    .await;

    state.cancels.remove(&request_id);

    if let Err(ref err) = result {
        sink.emit(ChatEvent::Error {
            code: err.code().to_string(),
            message: err.to_string(),
        });
    }

    result.map_err(String::from)
}

#[tauri::command]
pub fn chat_cancel(state: State<'_, AppState>, request_id: String) -> bool {
    if let Some((_, token)) = state.cancels.remove(&request_id) {
        token.cancel();
        true
    } else {
        false
    }
}

/// Thin wrapper preserved for backwards compatibility.
#[tauri::command]
pub async fn chat_with_provider(
    state: State<'_, AppState>,
    request: ChatRequest,
) -> Result<String, String> {
    let api_key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    sparta_ai::chat_once(&state.http, &request, &api_key)
        .await
        .map_err(String::from)
}
