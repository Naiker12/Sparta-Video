use keyring::Entry;
use sparta_core::{validate_profile_id, AppError};

const KEYRING_SERVICE: &str = "com.sparta.video.ai-provider";

fn keyring_entry(profile_id: &str) -> Result<Entry, AppError> {
    validate_profile_id(profile_id)?;
    Entry::new(KEYRING_SERVICE, profile_id)
        .map_err(|_| AppError::Io("No se pudo abrir el llavero de Windows.".to_string()))
}

pub fn api_key_for(profile_id: &str, supplied: Option<String>) -> Result<String, AppError> {
    if let Some(key) = supplied.filter(|key| !key.trim().is_empty()) {
        return Ok(key);
    }
    match keyring_entry(profile_id)?.get_password() {
        Ok(key) => Ok(key),
        Err(keyring::Error::NoEntry) => Ok(String::new()),
        Err(_) => Err(AppError::Io(
            "No se pudo leer la credencial guardada en el llavero.".to_string(),
        )),
    }
}

pub fn required_api_key(profile_id: &str) -> Result<String, AppError> {
    let key = api_key_for(profile_id, None)?;
    if key.is_empty() {
        return Err(AppError::MissingKey);
    }
    Ok(key)
}

#[tauri::command]
pub fn store_provider_api_key(profile_id: String, api_key: String) -> Result<(), String> {
    if profile_id.trim().is_empty() || api_key.trim().is_empty() {
        return Err("El perfil y la clave API son obligatorios.".to_string());
    }
    if api_key.len() > 4096 || api_key.chars().any(char::is_control) {
        return Err(
            "La clave API contiene caracteres no válidos o es demasiado larga.".to_string(),
        );
    }
    keyring_entry(&profile_id)
        .map_err(String::from)?
        .set_password(api_key.trim())
        .map_err(|_| "No se pudo guardar la clave en el llavero de Windows.".to_string())
}

#[tauri::command]
pub fn delete_provider_api_key(profile_id: String) -> Result<(), String> {
    match keyring_entry(&profile_id)
        .map_err(String::from)?
        .delete_credential()
    {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("No se pudo quitar la clave del llavero de Windows.".to_string()),
    }
}

#[tauri::command]
pub fn provider_api_key_configured(profile_id: String) -> Result<bool, String> {
    match keyring_entry(&profile_id)
        .map_err(String::from)?
        .get_password()
    {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(_) => Err("No se pudo consultar el llavero de Windows.".to_string()),
    }
}
