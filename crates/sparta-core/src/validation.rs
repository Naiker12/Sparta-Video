use crate::error::AppError;
use http::StatusCode;
use serde_json::Value;
use url::Url;

const MAX_PROVIDER_MESSAGE_CHARS: usize = 220;

pub fn validate_profile_id(profile_id: &str) -> Result<(), AppError> {
    let valid = !profile_id.is_empty()
        && profile_id.len() <= 128
        && profile_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'));
    if valid {
        Ok(())
    } else {
        Err(AppError::InvalidRequest(
            "El identificador del proveedor no es válido.".to_string(),
        ))
    }
}

pub fn checked_url(base_url: &str) -> Result<String, AppError> {
    let parsed = Url::parse(base_url.trim())
        .map_err(|_| AppError::InvalidRequest("La URL base no es válida.".to_string()))?;
    if !matches!(parsed.scheme(), "https" | "http")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(AppError::InvalidRequest(
            "La URL debe usar HTTP o HTTPS, sin credenciales, parámetros ni fragmentos."
                .to_string(),
        ));
    }
    Ok(base_url.trim().trim_end_matches('/').to_string())
}

/// Extracts the provider's own message across the common error shapes
/// (OpenAI/Anthropic/Gemini `error.message`, ElevenLabs `detail`, generic `message`).
pub fn provider_message(body: &Value) -> Option<String> {
    let raw = body
        .pointer("/error/message")
        .or_else(|| body.pointer("/detail/message"))
        .or_else(|| body.get("detail").filter(|value| value.is_string()))
        .or_else(|| body.get("message"))
        .or_else(|| body.get("error").filter(|value| value.is_string()))
        .and_then(Value::as_str)?;
    let clean: String = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return None;
    }
    // Never echo anything that looks like a credential back to the UI.
    let lower = clean.to_ascii_lowercase();
    if lower.contains("sk-")
        || lower.contains("aiza")
        || lower.contains("bearer ")
        || lower.contains("xi-api-key")
        || lower.contains("x-api-key")
        || lower.contains("x-goog-api-key")
    {
        return None;
    }
    Some(if clean.chars().count() > MAX_PROVIDER_MESSAGE_CHARS {
        format!(
            "{}…",
            clean
                .chars()
                .take(MAX_PROVIDER_MESSAGE_CHARS)
                .collect::<String>()
        )
    } else {
        clean
    })
}

pub fn provider_error(status: StatusCode, body: &Value) -> String {
    let detail = provider_message(body);
    let lower = detail.as_deref().unwrap_or("").to_ascii_lowercase();
    let summary = match status {
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            "El proveedor rechazó la clave o la cuenta no tiene permiso para esta operación."
        }
        _ if lower.contains("api key") || lower.contains("authentication") => {
            "El proveedor rechazó la clave o la cuenta no tiene permiso para esta operación."
        }
        StatusCode::TOO_MANY_REQUESTS => {
            "Límite de uso alcanzado o cuota agotada. Espera un momento o revisa tu plan."
        }
        StatusCode::NOT_FOUND => "El modelo o el recurso solicitado no existe en este proveedor.",
        StatusCode::PAYLOAD_TOO_LARGE => "La solicitud es demasiado grande para el proveedor.",
        StatusCode::REQUEST_TIMEOUT | StatusCode::GATEWAY_TIMEOUT => {
            "El proveedor tardó demasiado en responder."
        }
        StatusCode::BAD_REQUEST | StatusCode::UNPROCESSABLE_ENTITY => {
            "El proveedor rechazó la solicitud."
        }
        status if status.is_server_error() => {
            "El proveedor no está disponible en este momento. Inténtalo más tarde."
        }
        _ => "",
    };
    match (summary.is_empty(), detail) {
        (true, Some(detail)) => {
            format!("El proveedor respondió con HTTP {}: {detail}", status.as_u16())
        }
        (true, None) => format!("El proveedor respondió con HTTP {}.", status.as_u16()),
        (false, Some(detail)) => format!("{summary} ({detail})"),
        (false, None) => summary.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn checked_url_accepts_http_and_trims_trailing_slash() {
        assert_eq!(
            checked_url(" https://api.openai.com/v1/ ").unwrap(),
            "https://api.openai.com/v1"
        );
        assert_eq!(
            checked_url("http://localhost:11434/v1").unwrap(),
            "http://localhost:11434/v1"
        );
    }

    #[test]
    fn checked_url_rejects_unsafe_urls() {
        for url in [
            "ftp://example.com",
            "https://user:pass@example.com",
            "https://example.com/v1?key=1",
            "not a url",
            "file:///etc/passwd",
        ] {
            assert!(checked_url(url).is_err(), "{url} should be rejected");
        }
    }

    #[test]
    fn profile_ids_are_validated() {
        assert!(validate_profile_id("provider-abc_123").is_ok());
        assert!(validate_profile_id("").is_err());
        assert!(validate_profile_id("bad id").is_err());
        assert!(validate_profile_id(&"x".repeat(129)).is_err());
    }

    #[test]
    fn provider_error_maps_common_statuses() {
        assert!(provider_error(StatusCode::UNAUTHORIZED, &Value::Null).contains("clave"));
        assert!(provider_error(StatusCode::TOO_MANY_REQUESTS, &Value::Null).contains("Límite"));
        assert!(provider_error(StatusCode::NOT_FOUND, &Value::Null).contains("no existe"));
        assert!(provider_error(StatusCode::BAD_GATEWAY, &Value::Null).contains("no está disponible"));
        assert_eq!(
            provider_error(StatusCode::IM_A_TEAPOT, &Value::Null),
            "El proveedor respondió con HTTP 418."
        );
    }

    #[test]
    fn provider_error_never_leaks_api_keys() {
        let openai = json!({"error": {"message": "The model `gpt-x` does not exist"}});
        assert!(provider_error(StatusCode::NOT_FOUND, &openai).contains("gpt-x"));
        let eleven = json!({"detail": {"message": "Quota   exceeded"}});
        assert!(provider_error(StatusCode::TOO_MANY_REQUESTS, &eleven).contains("(Quota exceeded)"));

        for leaky in [
            json!({"error": {"message": "Incorrect API key provided: sk-abc123456"}}),
            json!({"error": {"message": "Invalid key AIzaSyD-secret-token-999"}}),
            json!({"error": {"message": "Unauthorized Bearer secret-token-xyz"}}),
        ] {
            let msg = provider_error(StatusCode::UNAUTHORIZED, &leaky);
            assert!(!msg.contains("sk-"), "leaked sk-: {msg}");
            assert!(!msg.contains("AIza"), "leaked AIza: {msg}");
            assert!(!msg.contains("secret-token"), "leaked bearer: {msg}");
        }
    }
}
