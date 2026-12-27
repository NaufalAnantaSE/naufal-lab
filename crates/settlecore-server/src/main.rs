use std::env;
use std::path::PathBuf;

use settlecore_server::{spawn_servers, AppState};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let rest_addr = env::var("REST_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into());
    let grpc_addr = env::var("GRPC_ADDR").unwrap_or_else(|_| "127.0.0.1:50051".into());
    let wal_path = env::var("WAL_PATH").ok().map(PathBuf::from);
    let accounts: u64 = env::var("ACCOUNTS")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(1_000);

    let state = AppState::new(accounts, 10_000_000, wal_path.as_deref())?;
    let handle = spawn_servers(state, &rest_addr, &grpc_addr).await?;

    println!("SettleCore v2 server listening:");
    println!("  REST Gateway + SSE : http://{}", handle.rest_addr);
    println!("  gRPC Batch Core    : http://{}", handle.grpc_addr);
    println!("  SSE Live Stream    : http://{}/v1/events", handle.rest_addr);

    tokio::signal::ctrl_c().await?;
    handle.abort();
    Ok(())
}
