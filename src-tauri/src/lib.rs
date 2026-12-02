mod commands;
mod secrets;
mod state;

use commands::chat::{chat_cancel, chat_stream, chat_with_provider};
use commands::generation::{
    generate_ai_image, generate_elevenlabs_audio, generate_gemini_tts, list_elevenlabs_voices,
};
use commands::media::{detect_scenes, detect_silence, make_filmstrip, probe_media, waveform_peaks};
use commands::providers::list_provider_models;
use secrets::{delete_provider_api_key, provider_api_key_configured, store_provider_api_key};
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            list_provider_models,
            list_elevenlabs_voices,
            generate_elevenlabs_audio,
            generate_ai_image,
            generate_gemini_tts,
            chat_with_provider,
            chat_stream,
            chat_cancel,
            probe_media,
            waveform_peaks,
            detect_silence,
            make_filmstrip,
            detect_scenes,
            store_provider_api_key,
            delete_provider_api_key,
            provider_api_key_configured
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sparta Video");
}
