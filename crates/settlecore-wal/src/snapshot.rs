use serde::{Deserialize, Serialize};
use settlecore_core::Ledger;

use crate::frame::{WalError, WalFrame, WalRecord};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub snapshot_lsn: u64,
    pub state_hash_hex: String,
    pub ledger_json: Vec<u8>,
    pub crc32c: u32,
}

impl Snapshot {
    pub fn capture(ledger: &Ledger) -> Result<Self, WalError> {
        let ledger_json =
            serde_json::to_vec(ledger).map_err(|e| WalError::Serialization(e.to_string()))?;
        let crc32c = crc32c::crc32c(&ledger_json);
        Ok(Self {
            snapshot_lsn: ledger.last_lsn(),
            state_hash_hex: ledger.state_hash_hex(),
            ledger_json,
            crc32c,
        })
    }

    pub fn verify_and_restore(&self) -> Result<Ledger, WalError> {
        let computed = crc32c::crc32c(&self.ledger_json);
        if computed != self.crc32c {
            return Err(WalError::TamperDetected {
                lsn: self.snapshot_lsn,
                byte_offset: 0,
                reason: "snapshot CRC32C mismatch".to_string(),
                expected_hex: format!("{computed:08x}"),
                actual_hex: format!("{:08x}", self.crc32c),
            });
        }
        let ledger: Ledger = serde_json::from_slice(&self.ledger_json)
            .map_err(|e| WalError::Snapshot(e.to_string()))?;
        let actual_hash = ledger.state_hash_hex();
        if actual_hash != self.state_hash_hex {
            return Err(WalError::TamperDetected {
                lsn: self.snapshot_lsn,
                byte_offset: 0,
                reason: "snapshot state_hash mismatch".to_string(),
                expected_hex: actual_hash,
                actual_hex: self.state_hash_hex.clone(),
            });
        }
        Ok(ledger)
    }
}

/// Restores a snapshot and applies only WAL frames with `lsn > snapshot.snapshot_lsn`.
pub fn replay_from_snapshot(snapshot: &Snapshot, wal_frames: &[WalFrame]) -> Result<Ledger, WalError> {
    let mut ledger = snapshot.verify_and_restore()?;
    for frame in wal_frames {
        if frame.lsn <= snapshot.snapshot_lsn {
            continue;
        }
        if let WalRecord::Command { command } = &frame.record {
            ledger
                .apply(command.clone())
                .map_err(|e| WalError::Snapshot(format!("tail replay LSN {}: {e}", frame.lsn)))?;
        }
    }
    Ok(ledger)
}
