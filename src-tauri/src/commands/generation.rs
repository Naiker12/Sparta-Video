use crate::secrets::{api_key_for, required_api_key};
use crate::state::AppState;
use sparta_core::{
    AudioGenerationRequest, ElevenLabsVoice, GeminiTtsRequest, GeneratedMediaResult,
    ImageGenerationRequest,
};
use tauri::State;

#[tauri::command]
pub async fn list_elevenlabs_voices(
    state: State<'_, AppState>,
    profile_id: String,
    base_url: String,
) -> Result<Vec<ElevenLabsVoice>, String> {
    let key = required_api_key(&profile_id).map_err(String::from)?;
    sparta_ai::list_elevenlabs_voices(&state.http, &base_url, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_elevenlabs_audio(
    state: State<'_, AppState>,
    request: AudioGenerationRequest,
) -> Result<String, String> {
    let key = required_api_key(&request.profile_id).map_err(String::from)?;
    sparta_ai::generate_elevenlabs_audio(&state.http, &request, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_ai_image(
    state: State<'_, AppState>,
    request: ImageGenerationRequest,
) -> Result<GeneratedMediaResult, String> {
    let key = api_key_for(&request.profile_id, None).map_err(String::from)?;
    sparta_ai::generate_image(&state.http, &request, &key)
        .await
        .map_err(String::from)
}

#[tauri::command]
pub async fn generate_gemini_tts(
    state: State<'_, AppState>,
    request: GeminiTtsRequest,
) -> Result<GeneratedMediaResult, String> {
    let key = required_api_key(&request.profile_id).map_err(String::from)?;
    sparta_ai::generate_gemini_tts(&state.http, &request, &key)
        .await
        .map_err(String::from)
}
