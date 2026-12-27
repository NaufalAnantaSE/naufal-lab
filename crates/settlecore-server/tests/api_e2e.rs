use futures_util::StreamExt;
use settlecore_server::pb::settle_core_service_client::SettleCoreServiceClient;
use settlecore_server::pb::{TransferBatchRequest, TransferRequest};
use settlecore_server::{spawn_servers, AppState};

#[tokio::test]
async fn rest_idempotency_sse_and_grpc_batch_work_end_to_end() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let wal_path = tmp.path().join("server.scfb");
    let state = AppState::new(20, 100_000, Some(&wal_path)).expect("state");
    let handle = spawn_servers(state, "127.0.0.1:0", "127.0.0.1:0")
        .await
        .expect("spawn");

    let base_http = format!("http://{}", handle.rest_addr);
    let grpc_url = format!("http://{}", handle.grpc_addr);
    let client = reqwest::Client::new();

    // Subscribe to SSE /v1/events before sending transfer.
    let sse_resp = client
        .get(format!("{base_http}/v1/events"))
        .send()
        .await
        .expect("sse connect");
    assert_eq!(sse_resp.status(), 200);
    let mut sse_stream = sse_resp.bytes_stream();

    // 1. REST POST /v1/transfers -> 201 Created
    let r1 = client
        .post(format!("{base_http}/v1/transfers"))
        .header("Idempotency-Key", "e2e-1")
        .json(&serde_json::json!({
            "tenant_id": "t1",
            "debit_account": 1,
            "credit_account": 2,
            "currency": "USD",
            "amount_minor": "2500",
            "memo": "order-1"
        }))
        .send()
        .await
        .expect("r1");
    assert_eq!(r1.status(), 201);
    let j1: serde_json::Value = r1.json().await.expect("j1");
    assert_eq!(j1["idempotent_replay"], false);

    // Confirm SSE event streamed live.
    let chunk = tokio::time::timeout(std::time::Duration::from_secs(3), sse_stream.next())
        .await
        .expect("sse timeout")
        .expect("sse item")
        .expect("sse bytes");
    let sse_text = String::from_utf8_lossy(&chunk);
    assert!(sse_text.contains("2500"), "unexpected SSE payload: {sse_text}");

    // 2. Exact replay -> 200 OK with idempotent_replay: true
    let r2 = client
        .post(format!("{base_http}/v1/transfers"))
        .header("Idempotency-Key", "e2e-1")
        .json(&serde_json::json!({
            "tenant_id": "t1",
            "debit_account": 1,
            "credit_account": 2,
            "currency": "USD",
            "amount_minor": "2500",
            "memo": "order-1"
        }))
        .send()
        .await
        .expect("r2");
    assert_eq!(r2.status(), 200);
    let j2: serde_json::Value = r2.json().await.expect("j2");
    assert_eq!(j2["idempotent_replay"], true);

    // 3. Mutated amount with same key -> 409 Conflict
    let r3 = client
        .post(format!("{base_http}/v1/transfers"))
        .header("Idempotency-Key", "e2e-1")
        .json(&serde_json::json!({
            "tenant_id": "t1",
            "debit_account": 1,
            "credit_account": 2,
            "currency": "USD",
            "amount_minor": "3000",
            "memo": "order-1"
        }))
        .send()
        .await
        .expect("r3");
    assert_eq!(r3.status(), 409);

    // 4. gRPC TransferBatch of 256 transfers in 1 RPC + disk sync.
    let mut grpc = SettleCoreServiceClient::connect(grpc_url)
        .await
        .expect("grpc connect");
    let batch: Vec<TransferRequest> = (0..256u64)
        .map(|i| TransferRequest {
            tenant_id: "g1".into(),
            idempotency_key: String::new(),
            debit_account: (i % 10) + 1,
            credit_account: (i % 10) + 11,
            currency: "USD".into(),
            amount_minor: "10".into(),
            memo: "batch".into(),
        })
        .collect();
    let reply = grpc
        .transfer_batch(TransferBatchRequest {
            transfers: batch,
            sync_wal: true,
        })
        .await
        .expect("grpc batch")
        .into_inner();
    assert_eq!(reply.committed, 256);
    assert_eq!(reply.rejected, 0);
    assert!(reply.conservation_ok);

    // 5. Health endpoint confirms global conservation invariant.
    let health: serde_json::Value = client
        .get(format!("{base_http}/health"))
        .send()
        .await
        .expect("health")
        .json()
        .await
        .expect("health json");
    assert_eq!(health["conservation_ok"], true);
    assert!(std::fs::metadata(&wal_path).expect("wal meta").len() > 0);

    handle.abort();
}
