use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderRequest {
    pub profile_id: String,
    pub kind: String,
    pub base_url: String,
    pub api_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderModel {
    pub id: String,
    pub name: String,
    pub capabilities: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioGenerationRequest {
    pub profile_id: String,
    pub base_url: String,
    pub model_id: String,
    pub task: String,
    pub text: String,
    pub voice_id: Option<String>,
    pub duration_seconds: Option<f32>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ElevenLabsVoice {
    pub id: String,
    pub name: String,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRequest {
    pub request_id: Option<String>,
    pub profile_id: String,
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
    pub messages: Vec<ChatMessage>,
    pub project_context: String,
    pub mode: String,
    pub depth: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceImage {
    pub mime_type: String,
    pub data_base64: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageGenerationRequest {
    pub profile_id: String,
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
    pub prompt: String,
    pub aspect_ratio: String,
    #[serde(default)]
    pub reference_images: Vec<ReferenceImage>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoGenerationRequest {
    pub request_id: Option<String>,
    pub profile_id: String,
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
    pub prompt: String,
    pub aspect_ratio: String,
    pub duration_seconds: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskVideoAssetResult {
    pub asset_id: String,
    pub video_path: String,
    pub mime_type: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeminiTtsRequest {
    pub profile_id: String,
    pub base_url: String,
    pub model_id: String,
    pub text: String,
    pub voice_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedMediaResult {
    pub data_base64: String,
    pub mime_type: String,
    pub extension: String,
}
