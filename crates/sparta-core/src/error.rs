use serde::Serialize;

#[derive(Debug, thiserror::Error, Serialize, Clone, PartialEq, Eq)]
#[serde(tag = "code", content = "message", rename_all = "camelCase")]
pub enum AppError {
    #[error("{0}")]
    InvalidRequest(String),
    #[error("No hay una clave guardada para este proveedor.")]
    MissingKey,
    #[error("{0}")]
    Provider(String),
    #[error("Se canceló la operación.")]
    Cancelled,
    #[error("{0}")]
    Io(String),
    #[error("{0}")]
    Media(String),
}

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidRequest(_) => "invalidRequest",
            Self::MissingKey => "missingKey",
            Self::Provider(_) => "provider",
            Self::Cancelled => "cancelled",
            Self::Io(_) => "io",
            Self::Media(_) => "media",
        }
    }
}

impl From<AppError> for String {
    fn from(value: AppError) -> Self {
        value.to_string()
    }
}
