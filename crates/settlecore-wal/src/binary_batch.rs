#[cfg(feature = "fs")]
use std::fs::{File, OpenOptions};
#[cfg(feature = "fs")]
use std::io::{Read, Seek, SeekFrom, Write};
#[cfg(feature = "fs")]
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use settlecore_core::Currency;
use sha2::{Digest, Sha256};

use crate::frame::{WalError, TRAILER_SIZE};

pub const FIXED_BATCH_MAGIC: [u8; 4] = *b"SCFB";
pub const FIXED_BATCH_VERSION: u16 = 1;
/// [0..4]   MAGIC       (b"SCFB")
/// [4..6]   VERSION     (u16 LE)
/// [6..10]  COUNT       (u32 LE)
/// [10..18] FIRST_LSN   (u64 LE)
/// [18..50] PREV_HASH   ([u8; 32])
/// [50..82] BATCH_HASH  ([u8; 32]) = SHA-256(bytes[0..50] || body)
pub const FIXED_BATCH_HEADER_SIZE: usize = 82;
/// Fixed little-endian record (48 bytes):
/// [0..8]   debit_account  (u64 LE)
/// [8..16]  credit_account (u64 LE)
/// [16..32] amount         (i128 LE)
/// [32]     currency       (u8)
/// [33]     flags          (u8)
/// [34..40] reserved       ([u8; 6])
/// [40..48] timestamp_ms   (u64 LE)
pub const FIXED_RECORD_SIZE: usize = 48;
pub const FIXED_FLAG_POSTED: u8 = 0x01;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct FixedTransferRecord {
    pub debit_account: u64,
    pub credit_account: u64,
    pub amount: i128,
    pub currency: Currency,
    pub flags: u8,
    pub timestamp_ms: u64,
}

impl FixedTransferRecord {
    pub fn posted(
        debit_account: u64,
        credit_account: u64,
        amount: i128,
        currency: Currency,
        timestamp_ms: u64,
    ) -> Self {
        Self {
            debit_account,
            credit_account,
            amount,
            currency,
            flags: FIXED_FLAG_POSTED,
            timestamp_ms,
        }
    }

    pub fn encode_into(&self, out: &mut Vec<u8>) {
        let cur_byte = match self.currency {
            Currency::USD => 0u8,
            Currency::IDR => 1u8,
            Currency::EUR => 2u8,
        };
        out.extend_from_slice(&self.debit_account.to_le_bytes());
        out.extend_from_slice(&self.credit_account.to_le_bytes());
        out.extend_from_slice(&self.amount.to_le_bytes());
        out.push(cur_byte);
        out.push(self.flags);
        out.extend_from_slice(&[0u8; 6]);
        out.extend_from_slice(&self.timestamp_ms.to_le_bytes());
    }

    pub fn decode_from(slice: &[u8], lsn: u64, byte_offset: usize) -> Result<Self, WalError> {
        if slice.len() != FIXED_RECORD_SIZE {
            return Err(WalError::Truncated {
                offset: byte_offset,
                needed: FIXED_RECORD_SIZE,
                available: slice.len(),
            });
        }
        let debit_account = u64::from_le_bytes([
            slice[0], slice[1], slice[2], slice[3], slice[4], slice[5], slice[6], slice[7],
        ]);
        let credit_account = u64::from_le_bytes([
            slice[8], slice[9], slice[10], slice[11], slice[12], slice[13], slice[14], slice[15],
        ]);
        let amount = i128::from_le_bytes([
            slice[16], slice[17], slice[18], slice[19], slice[20], slice[21], slice[22], slice[23],
            slice[24], slice[25], slice[26], slice[27], slice[28], slice[29], slice[30], slice[31],
        ]);
        let currency = match slice[32] {
            0 => Currency::USD,
            1 => Currency::IDR,
            2 => Currency::EUR,
            other => {
                return Err(WalError::TamperDetected {
                    lsn,
                    byte_offset: byte_offset + 32,
                    reason: format!("invalid currency byte: {other}"),
                    expected_hex: "00|01|02".to_string(),
                    actual_hex: format!("{other:02x}"),
                });
            }
        };
        let flags = slice[33];
        let timestamp_ms = u64::from_le_bytes([
            slice[40], slice[41], slice[42], slice[43], slice[44], slice[45], slice[46], slice[47],
        ]);
        Ok(Self {
            debit_account,
            credit_account,
            amount,
            currency,
            flags,
            timestamp_ms,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodedFixedBatch {
    pub first_lsn: u64,
    pub prev_hash: [u8; 32],
    pub batch_hash: [u8; 32],
    pub records: Vec<FixedTransferRecord>,
    pub byte_offset: usize,
    pub total_len: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FixedRecoveryResult {
    pub valid_batches: usize,
    pub valid_records: usize,
    pub valid_bytes: usize,
    pub truncated_bytes: usize,
    pub last_valid_lsn: u64,
    pub had_torn_tail: bool,
}

fn compute_batch_hash(prefix_50: &[u8], body: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(prefix_50);
    hasher.update(body);
    hasher.finalize().into()
}

pub fn encode_fixed_batch(
    first_lsn: u64,
    prev_hash: [u8; 32],
    records: &[FixedTransferRecord],
) -> Result<(Vec<u8>, [u8; 32]), WalError> {
    let count = u32::try_from(records.len())
        .map_err(|_| WalError::Serialization("batch count exceeds u32::MAX".to_string()))?;
    let body_len = records
        .len()
        .checked_mul(FIXED_RECORD_SIZE)
        .ok_or_else(|| WalError::Serialization("batch byte size overflow".to_string()))?;
    let total_len = FIXED_BATCH_HEADER_SIZE + body_len + TRAILER_SIZE;

    let mut body = Vec::with_capacity(body_len);
    for rec in records {
        rec.encode_into(&mut body);
    }

    let mut buf = Vec::with_capacity(total_len);
    buf.extend_from_slice(&FIXED_BATCH_MAGIC);
    buf.extend_from_slice(&FIXED_BATCH_VERSION.to_le_bytes());
    buf.extend_from_slice(&count.to_le_bytes());
    buf.extend_from_slice(&first_lsn.to_le_bytes());
    buf.extend_from_slice(&prev_hash);

    let batch_hash = compute_batch_hash(&buf[0..50], &body);
    buf.extend_from_slice(&batch_hash);
    buf.extend_from_slice(&body);

    let crc = crc32c::crc32c(&buf);
    buf.extend_from_slice(&crc.to_le_bytes());

    Ok((buf, batch_hash))
}

pub fn decode_fixed_batch_at(
    bytes: &[u8],
    offset: usize,
    expected_first_lsn: u64,
    expected_prev_hash: [u8; 32],
) -> Result<DecodedFixedBatch, WalError> {
    let available = bytes.len().saturating_sub(offset);
    if available < FIXED_BATCH_HEADER_SIZE + TRAILER_SIZE {
        return Err(WalError::Truncated {
            offset,
            needed: FIXED_BATCH_HEADER_SIZE + TRAILER_SIZE,
            available,
        });
    }

    let head = &bytes[offset..offset + FIXED_BATCH_HEADER_SIZE];
    if head[0..4] != FIXED_BATCH_MAGIC {
        return Err(WalError::InvalidMagic {
            offset,
            got_hex: hex::encode(&head[0..4]),
        });
    }
    let version = u16::from_le_bytes([head[4], head[5]]);
    if version != FIXED_BATCH_VERSION {
        return Err(WalError::UnsupportedVersion { offset, version });
    }
    let count = u32::from_le_bytes([head[6], head[7], head[8], head[9]]) as usize;
    let first_lsn = u64::from_le_bytes([
        head[10], head[11], head[12], head[13], head[14], head[15], head[16], head[17],
    ]);

    let mut prev_hash = [0u8; 32];
    prev_hash.copy_from_slice(&head[18..50]);

    let mut stored_hash = [0u8; 32];
    stored_hash.copy_from_slice(&head[50..82]);

    let body_len = count
        .checked_mul(FIXED_RECORD_SIZE)
        .ok_or_else(|| WalError::TamperDetected {
            lsn: first_lsn,
            byte_offset: offset + 6,
            reason: "corrupted batch count overflow".to_string(),
            expected_hex: "valid u32".to_string(),
            actual_hex: format!("{count:x}"),
        })?;
    let total_len = FIXED_BATCH_HEADER_SIZE + body_len + TRAILER_SIZE;
    if available < total_len {
        return Err(WalError::Truncated {
            offset,
            needed: total_len,
            available,
        });
    }

    let body_start = offset + FIXED_BATCH_HEADER_SIZE;
    let body_end = body_start + body_len;

    let stored_crc = u32::from_le_bytes([
        bytes[body_end],
        bytes[body_end + 1],
        bytes[body_end + 2],
        bytes[body_end + 3],
    ]);
    let computed_crc = crc32c::crc32c(&bytes[offset..body_end]);

    if first_lsn != expected_first_lsn {
        return Err(WalError::LsnMismatch {
            offset,
            expected: expected_first_lsn,
            got: first_lsn,
        });
    }
    if stored_crc != computed_crc {
        return Err(WalError::TamperDetected {
            lsn: first_lsn,
            byte_offset: body_end,
            reason: "fixed batch CRC32C mismatch".to_string(),
            expected_hex: format!("{computed_crc:08x}"),
            actual_hex: format!("{stored_crc:08x}"),
        });
    }
    if prev_hash != expected_prev_hash {
        return Err(WalError::TamperDetected {
            lsn: first_lsn,
            byte_offset: offset + 18,
            reason: "fixed batch PREV_HASH chain broken".to_string(),
            expected_hex: hex::encode(expected_prev_hash),
            actual_hex: hex::encode(prev_hash),
        });
    }

    let body = &bytes[body_start..body_end];
    let computed_hash = compute_batch_hash(&bytes[offset..offset + 50], body);
    if computed_hash != stored_hash {
        return Err(WalError::TamperDetected {
            lsn: first_lsn,
            byte_offset: offset + 50,
            reason: "fixed batch SHA-256 BATCH_HASH mismatch".to_string(),
            expected_hex: hex::encode(computed_hash),
            actual_hex: hex::encode(stored_hash),
        });
    }

    let mut records = Vec::with_capacity(count);
    for i in 0..count {
        let rec_off = body_start + i * FIXED_RECORD_SIZE;
        let rec = FixedTransferRecord::decode_from(
            &bytes[rec_off..rec_off + FIXED_RECORD_SIZE],
            first_lsn + i as u64,
            rec_off,
        )?;
        records.push(rec);
    }

    Ok(DecodedFixedBatch {
        first_lsn,
        prev_hash,
        batch_hash: stored_hash,
        records,
        byte_offset: offset,
        total_len,
    })
}

fn has_subsequent_batch_magic(bytes: &[u8], start_search: usize) -> bool {
    if start_search + FIXED_BATCH_HEADER_SIZE > bytes.len() {
        return false;
    }
    bytes[start_search..]
        .windows(4)
        .any(|w| w == FIXED_BATCH_MAGIC)
}

pub fn recover_fixed_wal(
    bytes: &[u8],
) -> Result<(Vec<DecodedFixedBatch>, FixedRecoveryResult), WalError> {
    let mut batches = Vec::new();
    let mut offset = 0usize;
    let mut expected_lsn = 1u64;
    let mut expected_prev_hash = [0u8; 32];
    let mut valid_records = 0usize;
    let mut truncated_bytes = 0usize;
    let mut had_torn_tail = false;

    while offset < bytes.len() {
        match decode_fixed_batch_at(bytes, offset, expected_lsn, expected_prev_hash) {
            Ok(batch) => {
                offset += batch.total_len;
                valid_records += batch.records.len();
                expected_lsn = batch.first_lsn + batch.records.len() as u64;
                expected_prev_hash = batch.batch_hash;
                batches.push(batch);
            }
            Err(WalError::Truncated { .. }) => {
                truncated_bytes = bytes.len() - offset;
                had_torn_tail = true;
                break;
            }
            Err(err @ WalError::TamperDetected { .. }) => {
                if !has_subsequent_batch_magic(bytes, offset + 4) {
                    truncated_bytes = bytes.len() - offset;
                    had_torn_tail = true;
                    break;
                }
                return Err(err);
            }
            Err(err) => return Err(err),
        }
    }

    let last_valid_lsn = expected_lsn.saturating_sub(1);
    let valid_batches = batches.len();
    Ok((
        batches,
        FixedRecoveryResult {
            valid_batches,
            valid_records,
            valid_bytes: offset,
            truncated_bytes,
            last_valid_lsn,
            had_torn_tail,
        },
    ))
}

#[cfg(feature = "fs")]
pub struct FixedBinaryWal {
    path: PathBuf,
    file: File,
    next_lsn: u64,
    last_hash: [u8; 32],
    valid_bytes: usize,
}

#[cfg(feature = "fs")]
impl FixedBinaryWal {
    pub fn open(
        path: impl AsRef<Path>,
    ) -> Result<(Self, Vec<DecodedFixedBatch>, FixedRecoveryResult), WalError> {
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

        let (batches, recovery) = recover_fixed_wal(&existing)?;
        if recovery.had_torn_tail {
            file.set_len(recovery.valid_bytes as u64)
                .map_err(|e| WalError::Io(e.to_string()))?;
            file.sync_data().map_err(|e| WalError::Io(e.to_string()))?;
        }
        file.seek(SeekFrom::Start(recovery.valid_bytes as u64))
            .map_err(|e| WalError::Io(e.to_string()))?;

        let last_hash = batches.last().map(|b| b.batch_hash).unwrap_or([0u8; 32]);
        Ok((
            Self {
                path,
                file,
                next_lsn: recovery.last_valid_lsn + 1,
                last_hash,
                valid_bytes: recovery.valid_bytes,
            },
            batches,
            recovery,
        ))
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn append_batch_records(
        &mut self,
        records: &[FixedTransferRecord],
        sync: bool,
    ) -> Result<u64, WalError> {
        if records.is_empty() {
            return Ok(self.next_lsn.saturating_sub(1));
        }
        let first_lsn = self.next_lsn;
        let (frame_bytes, batch_hash) = encode_fixed_batch(first_lsn, self.last_hash, records)?;
        self.file
            .write_all(&frame_bytes)
            .map_err(|e| WalError::Io(e.to_string()))?;
        if sync {
            self.file
                .sync_data()
                .map_err(|e| WalError::Io(e.to_string()))?;
        }
        self.next_lsn = first_lsn + records.len() as u64;
        self.last_hash = batch_hash;
        self.valid_bytes += frame_bytes.len();
        Ok(self.next_lsn - 1)
    }

    pub fn last_lsn(&self) -> u64 {
        self.next_lsn.saturating_sub(1)
    }

    pub fn bytes_written(&self) -> usize {
        self.valid_bytes
    }
}
