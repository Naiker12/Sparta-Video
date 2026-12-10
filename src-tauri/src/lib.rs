mod commands;
mod secrets;
mod state;

use commands::chat::{chat_cancel, chat_stream, chat_with_provider, run_agent};
use commands::generation::{
    generate_ai_image, generate_ai_image_asset, generate_ai_video_asset, generate_elevenlabs_audio,
    generate_gemini_tts, generate_tts_asset, list_elevenlabs_voices,
};
use commands::media::{
    check_media_paths_exist, clear_media_cache, detect_scenes, detect_silence, ensure_thumbnail,
    get_media_cache_stats, make_filmstrip, make_proxy, probe_media, prune_media_cache,
    waveform_peaks,
};
use commands::providers::list_provider_models;
use secrets::{delete_provider_api_key, provider_api_key_configured, store_provider_api_key};
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_| {
            std::thread::spawn(sparta_media::cache::startup_maintenance);
            Ok(())
        })
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            list_provider_models,
            list_elevenlabs_voices,
            generate_elevenlabs_audio,
            generate_ai_image,
            generate_ai_image_asset,
            generate_ai_video_asset,
            generate_gemini_tts,
            generate_tts_asset,
            chat_with_provider,
            chat_stream,
            run_agent,
            chat_cancel,
            check_media_paths_exist,
            probe_media,
            waveform_peaks,
            detect_silence,
            make_filmstrip,
            make_proxy,
            detect_scenes,
            ensure_thumbnail,
            get_media_cache_stats,
            prune_media_cache,
            clear_media_cache,
            store_provider_api_key,
            delete_provider_api_key,
            provider_api_key_configured
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sparta Video");
}
