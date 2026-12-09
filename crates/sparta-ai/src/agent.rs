use crate::provider::{stream_chat, EventSink};
use reqwest::Client;
use sparta_core::{AgentEvent, AgentUsage, AppError, ChatEvent, ChatRequest};
use std::collections::VecDeque;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

/// Interval used to batch streaming text and reasoning deltas before sending over IPC.
pub const DELTA_FLUSH_INTERVAL: Duration = Duration::from_millis(45);

pub trait AgentEventSink: Send + Sync {
    fn emit(&self, event: AgentEvent);
}

struct MpscChatSink(mpsc::UnboundedSender<ChatEvent>);

impl EventSink for MpscChatSink {
    fn emit(&self, event: ChatEvent) {
        let _ = self.0.send(event);
    }
}

/// Forwarder loop that converts `ChatEvent`s into `AgentEvent`s while coalescing
/// consecutive text and reasoning deltas every `flush_interval` to minimize IPC traffic.
pub async fn forward_chat_events_to_agent(
    mut rx: mpsc::UnboundedReceiver<ChatEvent>,
    run_id: String,
    sink: Arc<dyn AgentEventSink>,
    flush_interval: Duration,
) {
    let mut pending_text = String::new();
    let mut pending_reasoning = String::new();
    let mut usage = AgentUsage::default();
    let mut started_tools: VecDeque<(String, String)> = VecDeque::new();
    let mut tool_seq: usize = 0;
    let mut tick = tokio::time::interval(flush_interval);
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

    let flush_reasoning = |buf: &mut String, sink: &dyn AgentEventSink, run_id: &str| {
        if !buf.is_empty() {
            sink.emit(AgentEvent::ReasoningDelta {
                run_id: run_id.to_string(),
                text: std::mem::take(buf),
            });
        }
    };

    let flush_text = |buf: &mut String, sink: &dyn AgentEventSink, run_id: &str| {
        if !buf.is_empty() {
            sink.emit(AgentEvent::TextDelta {
                run_id: run_id.to_string(),
                text: std::mem::take(buf),
            });
        }
    };

    loop {
        tokio::select! {
            maybe_event = rx.recv() => {
                let Some(event) = maybe_event else {
                    break;
                };
                match event {
                    ChatEvent::Started { .. } => {
                        sink.emit(AgentEvent::RunStarted { run_id: run_id.clone() });
                    }
                    ChatEvent::Phase { phase, detail } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        sink.emit(AgentEvent::Phase {
                            run_id: run_id.clone(),
                            phase,
                            detail,
                        });
                    }
                    ChatEvent::Reasoning { text } => {
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        pending_reasoning.push_str(&text);
                    }
                    ChatEvent::Text { delta } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        pending_text.push_str(&delta);
                    }
                    ChatEvent::ToolStarted { call_id, name } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        started_tools.push_back((call_id.clone(), name.clone()));
                        sink.emit(AgentEvent::ToolStarted {
                            run_id: run_id.clone(),
                            call_id,
                            name,
                        });
                    }
                    ChatEvent::ToolCall { name, arguments } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        let call_id = if let Some(pos) = started_tools.iter().position(|(_, n)| n == &name) {
                            started_tools.remove(pos).map(|(id, _)| id).unwrap_or_else(|| {
                                let id = format!("{run_id}-tool-{tool_seq}");
                                tool_seq += 1;
                                id
                            })
                        } else {
                            let id = format!("{run_id}-tool-{tool_seq}");
                            tool_seq += 1;
                            sink.emit(AgentEvent::ToolStarted {
                                run_id: run_id.clone(),
                                call_id: id.clone(),
                                name: name.clone(),
                            });
                            id
                        };
                        sink.emit(AgentEvent::ToolFinished {
                            run_id: run_id.clone(),
                            call_id,
                            name,
                            ok: true,
                            arguments: Some(arguments),
                        });
                    }
                    ChatEvent::Usage { input_tokens, output_tokens, ms_to_first_token } => {
                        usage = AgentUsage {
                            input_tokens,
                            output_tokens,
                            ms_to_first_token,
                        };
                    }
                    ChatEvent::Done { finish_reason } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        sink.emit(AgentEvent::RunFinished {
                            run_id: run_id.clone(),
                            finish_reason,
                            usage: usage.clone(),
                        });
                    }
                    ChatEvent::Error { code, message } => {
                        flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                        flush_text(&mut pending_text, sink.as_ref(), &run_id);
                        sink.emit(AgentEvent::RunFailed {
                            run_id: run_id.clone(),
                            code,
                            error: message,
                        });
                    }
                }
            }
            _ = tick.tick(), if !pending_text.is_empty() || !pending_reasoning.is_empty() => {
                flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
                flush_text(&mut pending_text, sink.as_ref(), &run_id);
            }
        }
    }

    flush_reasoning(&mut pending_reasoning, sink.as_ref(), &run_id);
    flush_text(&mut pending_text, sink.as_ref(), &run_id);
}

/// Runs an agent streaming session over the configured LLM provider and emits
/// coalesced `AgentEvent`s through `sink`.
pub async fn stream_agent(
    client: &Client,
    request: &ChatRequest,
    api_key: &str,
    run_id: String,
    sink: Arc<dyn AgentEventSink>,
    cancel: &CancellationToken,
) -> Result<String, AppError> {
    if cancel.is_cancelled() {
        return Err(AppError::Cancelled);
    }

    let (tx, rx) = mpsc::unbounded_channel();
    let forwarder = tokio::spawn(forward_chat_events_to_agent(
        rx,
        run_id.clone(),
        sink.clone(),
        DELTA_FLUSH_INTERVAL,
    ));

    let chat_sink = MpscChatSink(tx);
    let result = stream_chat(client, request, api_key, run_id, &chat_sink, cancel).await;
    drop(chat_sink);
    let _ = forwarder.await;
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use sparta_core::ChatPhase;
    use std::sync::Mutex;

    struct VecSink(Mutex<Vec<AgentEvent>>);

    impl AgentEventSink for VecSink {
        fn emit(&self, event: AgentEvent) {
            self.0.lock().unwrap().push(event);
        }
    }

    #[tokio::test]
    async fn coalesces_text_deltas_and_preserves_event_order() {
        let (tx, rx) = mpsc::unbounded_channel();
        let sink = Arc::new(VecSink(Mutex::new(Vec::new())));

        tx.send(ChatEvent::Started {
            request_id: "run-1".into(),
        })
        .unwrap();
        tx.send(ChatEvent::Phase {
            phase: ChatPhase::Generating,
            detail: None,
        })
        .unwrap();
        tx.send(ChatEvent::Reasoning {
            text: "Plan ".into(),
        })
        .unwrap();
        tx.send(ChatEvent::Reasoning {
            text: "ok".into(),
        })
        .unwrap();
        tx.send(ChatEvent::Text {
            delta: "Hola ".into(),
        })
        .unwrap();
        tx.send(ChatEvent::Text {
            delta: "Sparta".into(),
        })
        .unwrap();
        tx.send(ChatEvent::ToolStarted {
            call_id: "run-1-tool-0".into(),
            name: "propose_timeline_edits".into(),
        })
        .unwrap();
        tx.send(ChatEvent::ToolCall {
            name: "propose_timeline_edits".into(),
            arguments: serde_json::json!({ "title": "Cortar", "operations": [] }),
        })
        .unwrap();
        tx.send(ChatEvent::Usage {
            input_tokens: 100,
            output_tokens: 40,
            ms_to_first_token: 250,
        })
        .unwrap();
        tx.send(ChatEvent::Done {
            finish_reason: "stop".into(),
        })
        .unwrap();
        drop(tx);

        forward_chat_events_to_agent(rx, "run-1".into(), sink.clone(), Duration::from_secs(10))
            .await;

        let events = sink.0.lock().unwrap();
        assert_eq!(events.len(), 7);
        assert!(matches!(events[0], AgentEvent::RunStarted { .. }));
        assert!(matches!(events[1], AgentEvent::Phase { .. }));
        assert_eq!(
            events[2],
            AgentEvent::ReasoningDelta {
                run_id: "run-1".into(),
                text: "Plan ok".into()
            }
        );
        assert_eq!(
            events[3],
            AgentEvent::TextDelta {
                run_id: "run-1".into(),
                text: "Hola Sparta".into()
            }
        );
        assert!(matches!(events[4], AgentEvent::ToolStarted { .. }));
        assert!(matches!(events[5], AgentEvent::ToolFinished { ok: true, .. }));
        assert_eq!(
            events[6],
            AgentEvent::RunFinished {
                run_id: "run-1".into(),
                finish_reason: "stop".into(),
                usage: AgentUsage {
                    input_tokens: 100,
                    output_tokens: 40,
                    ms_to_first_token: 250,
                }
            }
        );
    }
}
