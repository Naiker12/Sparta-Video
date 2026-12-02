use serde_json::Value;

/// Incremental Server-Sent Events (SSE) parser that buffers partial chunks across network reads
/// and yields complete `data:` payloads.
#[derive(Default)]
pub struct SseParser {
    buffer: String,
    event_data_lines: Vec<String>,
}

impl SseParser {
    pub fn push(&mut self, chunk: &str) -> Vec<String> {
        let mut events = Vec::new();
        self.buffer.push_str(chunk);

        while let Some(pos) = self.buffer.find('\n') {
            let mut line = self.buffer[..pos].to_string();
            self.buffer.drain(..=pos);
            if line.ends_with('\r') {
                line.pop();
            }

            if line.is_empty() {
                if !self.event_data_lines.is_empty() {
                    events.push(self.event_data_lines.join("\n"));
                    self.event_data_lines.clear();
                }
                continue;
            }

            if line.starts_with(':') {
                continue;
            }

            if let Some(rest) = line.strip_prefix("data:") {
                let value = rest.strip_prefix(' ').unwrap_or(rest);
                self.event_data_lines.push(value.to_string());
            }
        }

        events
    }

    pub fn finish(&mut self) -> Vec<String> {
        let mut events = Vec::new();
        if !self.buffer.is_empty() {
            let tail = std::mem::take(&mut self.buffer);
            let line = tail.trim_end_matches('\r');
            if let Some(rest) = line.strip_prefix("data:") {
                let value = rest.strip_prefix(' ').unwrap_or(rest);
                self.event_data_lines.push(value.to_string());
            }
        }
        if !self.event_data_lines.is_empty() {
            events.push(self.event_data_lines.join("\n"));
            self.event_data_lines.clear();
        }
        events
    }
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct ParsedDelta {
    pub text: Option<String>,
    pub reasoning: Option<String>,
    pub finish_reason: Option<String>,
    pub input_tokens: Option<u32>,
    pub output_tokens: Option<u32>,
    pub done: bool,
}

pub fn parse_openai_sse_data(data: &str) -> Option<ParsedDelta> {
    let trimmed = data.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed == "[DONE]" {
        return Some(ParsedDelta {
            done: true,
            ..Default::default()
        });
    }
    let payload: Value = serde_json::from_str(trimmed).ok()?;
    let mut out = ParsedDelta::default();

    if let Some(choice) = payload.pointer("/choices/0") {
        if let Some(delta) = choice.get("delta") {
            if let Some(text) = delta.get("content").and_then(Value::as_str) {
                if !text.is_empty() {
                    out.text = Some(text.to_string());
                }
            }
            if let Some(reasoning) = delta
                .get("reasoning_content")
                .or_else(|| delta.get("reasoning"))
                .and_then(Value::as_str)
            {
                if !reasoning.is_empty() {
                    out.reasoning = Some(reasoning.to_string());
                }
            }
        }
        if let Some(reason) = choice.get("finish_reason").and_then(Value::as_str) {
            out.finish_reason = Some(reason.to_string());
        }
    }

    if let Some(usage) = payload.get("usage") {
        out.input_tokens = usage
            .get("prompt_tokens")
            .and_then(Value::as_u64)
            .map(|v| v as u32);
        out.output_tokens = usage
            .get("completion_tokens")
            .and_then(Value::as_u64)
            .map(|v| v as u32);
    }

    Some(out)
}

pub fn parse_anthropic_sse_data(data: &str) -> Option<ParsedDelta> {
    let trimmed = data.trim();
    if trimmed.is_empty() {
        return None;
    }
    let payload: Value = serde_json::from_str(trimmed).ok()?;
    let kind = payload.get("type").and_then(Value::as_str).unwrap_or("");
    let mut out = ParsedDelta::default();

    match kind {
        "content_block_delta" => {
            if let Some(delta) = payload.get("delta") {
                match delta.get("type").and_then(Value::as_str).unwrap_or("") {
                    "text_delta" => {
                        if let Some(text) = delta.get("text").and_then(Value::as_str) {
                            if !text.is_empty() {
                                out.text = Some(text.to_string());
                            }
                        }
                    }
                    "thinking_delta" => {
                        if let Some(thinking) = delta.get("thinking").and_then(Value::as_str) {
                            if !thinking.is_empty() {
                                out.reasoning = Some(thinking.to_string());
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
        "message_start" => {
            out.input_tokens = payload
                .pointer("/message/usage/input_tokens")
                .and_then(Value::as_u64)
                .map(|v| v as u32);
        }
        "message_delta" => {
            out.finish_reason = payload
                .pointer("/delta/stop_reason")
                .and_then(Value::as_str)
                .map(str::to_string);
            out.output_tokens = payload
                .pointer("/usage/output_tokens")
                .and_then(Value::as_u64)
                .map(|v| v as u32);
        }
        "message_stop" => {
            out.done = true;
        }
        _ => {}
    }

    Some(out)
}

pub fn parse_gemini_sse_data(data: &str) -> Option<ParsedDelta> {
    let trimmed = data.trim();
    if trimmed.is_empty() {
        return None;
    }
    let payload: Value = serde_json::from_str(trimmed).ok()?;
    let mut out = ParsedDelta::default();

    if let Some(parts) = payload
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
    {
        let mut text_buf = String::new();
        let mut reasoning_buf = String::new();
        for part in parts {
            let is_thought = part.get("thought").and_then(Value::as_bool).unwrap_or(false);
            if let Some(text) = part.get("text").and_then(Value::as_str) {
                if is_thought {
                    reasoning_buf.push_str(text);
                } else {
                    text_buf.push_str(text);
                }
            }
        }
        if !text_buf.is_empty() {
            out.text = Some(text_buf);
        }
        if !reasoning_buf.is_empty() {
            out.reasoning = Some(reasoning_buf);
        }
    }

    if let Some(reason) = payload
        .pointer("/candidates/0/finishReason")
        .and_then(Value::as_str)
    {
        out.finish_reason = Some(reason.to_string());
    }

    if let Some(meta) = payload.get("usageMetadata") {
        out.input_tokens = meta
            .get("promptTokenCount")
            .and_then(Value::as_u64)
            .map(|v| v as u32);
        out.output_tokens = meta
            .get("candidatesTokenCount")
            .and_then(Value::as_u64)
            .map(|v| v as u32);
    }

    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sse_parser_handles_split_chunks_and_crlf() {
        let mut parser = SseParser::default();
        assert!(parser.push("data: {\"a\":").is_empty());
        let events = parser.push(" 1}\r\n\r\ndata: [DONE]\n\n");
        assert_eq!(events, vec!["{\"a\": 1}", "[DONE]"]);
    }

    #[test]
    fn parses_openai_text_reasoning_and_done() {
        let reasoning = parse_openai_sse_data(
            r#"{"choices":[{"delta":{"reasoning_content":"Analizando corte"}}]}"#,
        )
        .unwrap();
        assert_eq!(reasoning.reasoning.as_deref(), Some("Analizando corte"));

        let text = parse_openai_sse_data(
            r#"{"choices":[{"delta":{"content":"Hola "},"finish_reason":null}]}"#,
        )
        .unwrap();
        assert_eq!(text.text.as_deref(), Some("Hola "));

        let done = parse_openai_sse_data("[DONE]").unwrap();
        assert!(done.done);
    }

    #[test]
    fn parses_anthropic_thinking_and_text_deltas() {
        let thinking = parse_anthropic_sse_data(
            r#"{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"Verificando ritmo"}}"#,
        )
        .unwrap();
        assert_eq!(thinking.reasoning.as_deref(), Some("Verificando ritmo"));

        let text = parse_anthropic_sse_data(
            r#"{"type":"content_block_delta","delta":{"type":"text_delta","text":"Propuesta lista"}}"#,
        )
        .unwrap();
        assert_eq!(text.text.as_deref(), Some("Propuesta lista"));

        let stop = parse_anthropic_sse_data(r#"{"type":"message_stop"}"#).unwrap();
        assert!(stop.done);
    }

    #[test]
    fn parses_gemini_thought_and_text_parts() {
        let delta = parse_gemini_sse_data(
            r#"{"candidates":[{"content":{"parts":[{"thought":true,"text":"Paso 1"},{"text":"Resultado"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":120,"candidatesTokenCount":45}}"#,
        )
        .unwrap();
        assert_eq!(delta.reasoning.as_deref(), Some("Paso 1"));
        assert_eq!(delta.text.as_deref(), Some("Resultado"));
        assert_eq!(delta.finish_reason.as_deref(), Some("STOP"));
        assert_eq!(delta.input_tokens, Some(120));
        assert_eq!(delta.output_tokens, Some(45));
    }
}
