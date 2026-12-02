use dashmap::DashMap;
use reqwest::Client;
use sparta_ai::build_http_client;
use tokio_util::sync::CancellationToken;

pub struct AppState {
    pub http: Client,
    pub cancels: DashMap<String, CancellationToken>,
}

impl AppState {
    pub fn new() -> Self {
        let http = build_http_client(env!("CARGO_PKG_VERSION"))
            .expect("failed to initialize shared HTTP client");
        Self {
            http,
            cancels: DashMap::new(),
        }
    }
}
