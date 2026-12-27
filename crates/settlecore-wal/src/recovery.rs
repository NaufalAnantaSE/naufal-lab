#[cfg(feature = "fs")]
use std::fs::{File, OpenOptions};
#[cfg(feature = "fs")]
use std::io::{Read, Seek, SeekFrom, Write};
#[cfg(feature = "fs")]
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use settlecore_core::{Ledger, LedgerCommand};

use crate::frame::{
    decode_frame_at, encode_frame, inspect_frame_bytes, InspectedFrame, WalError, WalFrame,
    WalRecord, HEADER_SIZE, MAGIC,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecoveryResult {
    pub valid_frames: usize,
    pub valid_bytes: usize,
    pub truncated_bytes: usize,
    pub last_valid_lsn: u64,
    pub last_hash_hex: String,
    pub had_torn_tail: bool,
}

#[derive(Debug, Clone, Default)]
pub struct WalBuffer {
    bytes: Vec<u8>,
    frame_offsets: Vec<(u64, usize)>,
    next_lsn: u64,
    last_hash: [u8; 32],
}

impl WalBuffer {
    pub fn new() -> Self {
        Self {
            bytes: Vec::new(),
            frame_offsets: Vec::new(),
            next_lsn: 1,
            last_hash: [0u8; 32],
        }
    }

    pub fn append_command(&mut self, command: LedgerCommand) -> Result<u64, WalError> {
        let record = WalRecord::Command { command };
        self.append_record(&record)
    }

    pub fn append_record(&mut self, record: &WalRecord) -> Result<u64, WalError> {
        let lsn = self.next_lsn;
        let offset = self.bytes.len();
        let (frame_bytes, frame_hash) = encode_frame(lsn, self.last_hash, record)?;
        self.bytes.extend_from_slice(&frame_bytes);
        self.frame_offsets.push((lsn, offset));
        self.next_lsn = lsn + 1;
        self.last_hash = frame_hash;
        Ok(lsn)
    }

    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub fn bytes_mut(&mut self) -> &mut Vec<u8> {
        &mut self.bytes
    }

    pub fn truncate_bytes(&mut self, new_len: usize) {
        let clamped = new_len.min(self.bytes.len());
        self.bytes.truncate(clamped);
    }

    pub fn frame_offsets(&self) -> &[(u64, usize)] {
        &self.frame_offsets
    }

    pub fn last_lsn(&self) -> u64 {
        self.next_lsn.saturating_sub(1)
    }

    pub fn last_hash(&self) -> [u8; 32] {
        self.last_hash
    }

    pub fn inspect_lsn(&self, lsn: u64) -> Result<InspectedFrame, WalError> {
        let (_, offset) = self
            .frame_offsets
            .iter()
            .copied()
            .find(|(id, _)| *id == lsn)
            .ok_or(WalError::Truncated {
                offset: 0,
                needed: 1,
                available: 0,
            })?;
        inspect_frame_bytes(&self.bytes, offset)
    }

    pub fn recover_in_place(&mut self) -> Result<RecoveryResult, WalError> {
        let (frames, res) = recover_wal(&self.bytes)?;
        self.bytes.truncate(res.valid_bytes);
        self.frame_offsets = frames.iter().map(|f| (f.lsn, f.byte_offset)).collect();
        self.next_lsn = res.last_valid_lsn + 1;
        self.last_hash = frames.last().map(|f| f.frame_hash).unwrap_or([0u8; 32]);
        Ok(res)
    }

    pub fn replay_into_ledger(&self) -> Result<Ledger, WalError> {
        let frames = verify_strict(&self.bytes)?;
        let mut ledger = Ledger::new();
        for frame in frames {
            if let WalRecord::Command { command } = frame.record {
                ledger
                    .apply(command)
                    .map_err(|e| WalError::Snapshot(format!("replay LSN {} failed: {e}", frame.lsn)))?;
            }
        }
        Ok(ledger)
    }
}

/// Checks whether a valid frame magic exists after `offset` (distinguishes mid-log corruption from torn tail).
fn has_subsequent_magic(bytes: &[u8], start_search: usize) -> bool {
    if start_search + HEADER_SIZE > bytes.len() {
        return false;
    }
    bytes[start_search..]
        .windows(4)
        .any(|w| w == MAGIC)
}

/// Recovers a binary WAL buffer:
/// - **Torn tail at EOF** (truncated header/payload/CRC or corrupted final frame): truncates cleanly to last valid LSN.
/// - **Mid-log tamper** (corrupt frame followed by subsequent frames): fails closed with `WalError::TamperDetected`.
pub fn recover_wal(bytes: &[u8]) -> Result<(Vec<WalFrame>, RecoveryResult), WalError> {
    let mut frames = Vec::new();
    let mut offset = 0usize;
    let mut expected_lsn = 1u64;
    let mut expected_prev_hash = [0u8; 32];
    let mut truncated_bytes = 0usize;
    let mut had_torn_tail = false;

    while offset < bytes.len() {
        match decode_frame_at(bytes, offset, expected_lsn, expected_prev_hash) {
            Ok(frame) => {
                offset += frame.total_len;
                expected_lsn = frame.lsn + 1;
                expected_prev_hash = frame.frame_hash;
                frames.push(frame);
            }
            Err(WalError::Truncated { .. }) => {
                truncated_bytes = bytes.len() - offset;
                had_torn_tail = true;
                break;
            }
            Err(err @ WalError::TamperDetected { .. }) => {
                // Only treat as torn tail if no subsequent SCWL magic marker exists.
                if !has_subsequent_magic(bytes, offset + 4) {
                    truncated_bytes = bytes.len() - offset;
                    had_torn_tail = true;
                    break;
                }
                return Err(err);
            }
            Err(err) => return Err(err),
        }
    }

    let last_valid_lsn = frames.last().map(|f| f.lsn).unwrap_or(0);
    let last_hash = frames.last().map(|f| f.frame_hash).unwrap_or([0u8; 32]);
    let res = RecoveryResult {
        valid_frames: frames.len(),
        valid_bytes: offset,
        truncated_bytes,
        last_valid_lsn,
        last_hash_hex: hex::encode(last_hash),
        had_torn_tail,
    };
    Ok((frames, res))
}

/// Strict full-chain audit: fails closed on ANY truncation, CRC32C error, or SHA-256 chain mismatch.
pub fn verify_strict(bytes: &[u8]) -> Result<Vec<WalFrame>, WalError> {
    let mut frames = Vec::new();
    let mut offset = 0usize;
    let mut expected_lsn = 1u64;
    let mut expected_prev_hash = [0u8; 32];

    while offset < bytes.len() {
        let frame = decode_frame_at(bytes, offset, expected_lsn, expected_prev_hash)?;
        offset += frame.total_len;
        expected_lsn = frame.lsn + 1;
        expected_prev_hash = frame.frame_hash;
        frames.push(frame);
    }

    Ok(frames)
}

#[cfg(feature = "fs")]
pub struct FileWal {
    path: PathBuf,
    file: File,
    next_lsn: u64,
    last_hash: [u8; 32],
    valid_bytes: usize,
}

#[cfg(feature = "fs")]
impl FileWal {
    pub fn open(path: impl AsRef<Path>) -> Result<(Self, Vec<WalFrame>, RecoveryResult), WalError> {
        let path = path.as_ref().to_path_buf();
        let mut file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .truncate(false)
            .open(&path)
            .map_err(|e| WalError::Io(e.to_string()))?;

        let mut existing = Vec::new();
        file.read_to_end(&mut existing)
            .map_err(|e| WalError::Io(e.to_string()))?;

        let (frames, recovery) = recover_wal(&existing)?;
        if recovery.had_torn_tail {
            file.set_len(recovery.valid_bytes as u64)
                .map_err(|e| WalError::Io(e.to_string()))?;
            file.sync_data().map_err(|e| WalError::Io(e.to_string()))?;
        }
        file.seek(SeekFrom::Start(recovery.valid_bytes as u64))
            .map_err(|e| WalError::Io(e.to_string()))?;

        let last_hash = frames.last().map(|f| f.frame_hash).unwrap_or([0u8; 32]);
        let wal = Self {
            path,
            file,
            next_lsn: recovery.last_valid_lsn + 1,
            last_hash,
            valid_bytes: recovery.valid_bytes,
        };
        Ok((wal, frames, recovery))
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn append_batch(&mut self, records: &[WalRecord], sync: bool) -> Result<Vec<u64>, WalError> {
        let mut lsns = Vec::with_capacity(records.len());
        let mut staging = Vec::new();
        let mut cur_lsn = self.next_lsn;
        let mut cur_hash = self.last_hash;

        for rec in records {
            let (frame_bytes, frame_hash) = encode_frame(cur_lsn, cur_hash, rec)?;
            staging.extend_from_slice(&frame_bytes);
            lsns.push(cur_lsn);
            cur_lsn += 1;
            cur_hash = frame_hash;
        }

        self.file
            .write_all(&staging)
            .map_err(|e| WalError::Io(e.to_string()))?;
        if sync {
            self.file
                .sync_data()
                .map_err(|e| WalError::Io(e.to_string()))?;
        }

        self.next_lsn = cur_lsn;
        self.last_hash = cur_hash;
        self.valid_bytes += staging.len();
        Ok(lsns)
    }

    pub fn append_command(&mut self, command: LedgerCommand, sync: bool) -> Result<u64, WalError> {
        let rec = WalRecord::Command { command };
        let lsns = self.append_batch(std::slice::from_ref(&rec), sync)?;
        lsns.first()
            .copied()
            .ok_or_else(|| WalError::Io("empty batch result".to_string()))
    }

    pub fn sync(&self) -> Result<(), WalError> {
        self.file
            .sync_data()
            .map_err(|e| WalError::Io(e.to_string()))
    }

    pub fn last_lsn(&self) -> u64 {
        self.next_lsn.saturating_sub(1)
    }
}
