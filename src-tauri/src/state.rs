use dashmap::DashMap;
use reqwest::Client;
use sparta_ai::build_http_client;
use sparta_media::ThumbService;
use std::sync::Arc;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

pub struct AppState {
    pub http: Client,
    pub cancels: DashMap<String, CancellationToken>,
    pub thumbs: ThumbService,
    pub image_jobs: Arc<Semaphore>,
    pub render_jobs: Arc<Semaphore>,
}

impl AppState {
    pub fn new() -> Self {
        let http = build_http_client(env!("CARGO_PKG_VERSION"))
            .expect("failed to initialize shared HTTP client");
        Self {
            http,
            cancels: DashMap::new(),
            thumbs: ThumbService::default_cache(),
            image_jobs: Arc::new(Semaphore::new(2)),
            render_jobs: Arc::new(Semaphore::new(1)),
        }
    }
}
