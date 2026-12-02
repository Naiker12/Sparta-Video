use crate::secrets::api_key_for;
use crate::state::AppState;
use sparta_core::{ProviderModel, ProviderRequest};
use tauri::State;

#[tauri::command]
pub async fn list_provider_models(
    state: State<'_, AppState>,
    request: ProviderRequest,
) -> Result<Vec<ProviderModel>, String> {
    let api_key = api_key_for(&request.profile_id, request.api_key.clone()).map_err(String::from)?;
    sparta_ai::list_models(&state.http, &request, &api_key)
        .await
        .map_err(String::from)
}
