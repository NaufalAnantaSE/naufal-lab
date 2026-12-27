use serde::{Deserialize, Serialize};
use settlecore_core::LedgerCommand;
use sha2::{Digest, Sha256};
use thiserror::Error;

pub const MAGIC: [u8; 4] = *b"SCWL";
pub const VERSION: u16 = 1;
pub const FLAG_COMMAND: u16 = 0x01;
pub const FLAG_SNAPSHOT_MARKER: u16 = 0x02;

/// Binary frame header layout (little-endian):
/// [0..4]   MAGIC       (b"SCWL")
/// [4..6]   VERSION     (u16 LE)
/// [6..8]   FLAGS       (u16 LE)
/// [8..16]  LSN         (u64 LE)
/// [16..20] PAYLOAD_LEN (u32 LE)
/// [20..52] PREV_HASH   ([u8; 32])
/// [52..84] FRAME_HASH  ([u8; 32]) = SHA-256(bytes[0..52] || payload)
/// [84..84+N] PAYLOAD   (canonical JSON)
/// [84+N..88+N] CRC32C  (u32 LE over bytes[0..84+N])
pub const HEADER_SIZE: usize = 84;
pub const TRAILER_SIZE: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum WalError {
    #[error("truncated WAL frame at offset {offset} (needed {needed} bytes, have {available})")]
    Truncated {
        offset: usize,
        needed: usize,
        available: usize,
    },

    #[error("invalid WAL magic at offset {offset}: expected SCWL, got {got_hex}")]
    InvalidMagic { offset: usize, got_hex: String },

    #[error("unsupported WAL version {version} at offset {offset}")]
    UnsupportedVersion { offset: usize, version: u16 },

    #[error("LSN discontinuity at offset {offset}: expected {expected}, got {got}")]
    LsnMismatch {
        offset: usize,
        expected: u64,
        got: u64,
    },

    #[error("tamper or corruption detected at LSN {lsn} (byte offset {byte_offset}): {reason}")]
    TamperDetected {
        lsn: u64,
        byte_offset: usize,
        reason: String,
        expected_hex: String,
        actual_hex: String,
    },

    #[error("failed to serialize WAL record: {0}")]
    Serialization(String),

    #[error("I/O error: {0}")]
    Io(String),

    #[error("snapshot error: {0}")]
    Snapshot(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WalRecord {
    Command {
        command: LedgerCommand,
    },
    SnapshotMarker {
        snapshot_lsn: u64,
        state_hash_hex: String,
    },
}

impl WalRecord {
    pub fn flags(&self) -> u16 {
        match self {
            Self::Command { .. } => FLAG_COMMAND,
            Self::SnapshotMarker { .. } => FLAG_SNAPSHOT_MARKER,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalFrame {
    pub lsn: u64,
    pub flags: u16,
    pub prev_hash: [u8; 32],
    pub frame_hash: [u8; 32],
    pub payload: Vec<u8>,
    pub crc32c: u32,
    pub record: WalRecord,
    pub byte_offset: usize,
    pub total_len: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FrameSegment {
    pub name: String,
    pub offset: usize,
    pub len: usize,
    pub hex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InspectedFrame {
    pub magic: String,
    pub version: u16,
    pub flags: u16,
    pub lsn: u64,
    pub payload_len: u32,
    pub prev_hash_hex: String,
    pub frame_hash_hex: String,
    pub crc32c_hex: String,
    pub crc_valid: bool,
    pub hash_valid: bool,
    pub byte_offset: usize,
    pub total_len: usize,
    pub payload_json: String,
    pub segments: Vec<FrameSegment>,
}

fn compute_frame_hash(header_prefix_52: &[u8], payload: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(header_prefix_52);
    hasher.update(payload);
    hasher.finalize().into()
}

pub fn encode_frame(
    lsn: u64,
    prev_hash: [u8; 32],
    record: &WalRecord,
) -> Result<(Vec<u8>, [u8; 32]), WalError> {
    let payload =
        serde_json::to_vec(record).map_err(|e| WalError::Serialization(e.to_string()))?;
    let payload_len = u32::try_from(payload.len())
        .map_err(|_| WalError::Serialization("payload exceeds u32::MAX bytes".to_string()))?;

    let total_len = HEADER_SIZE + payload.len() + TRAILER_SIZE;
    let mut buf = Vec::with_capacity(total_len);
    buf.extend_from_slice(&MAGIC);
    buf.extend_from_slice(&VERSION.to_le_bytes());
    buf.extend_from_slice(&record.flags().to_le_bytes());
    buf.extend_from_slice(&lsn.to_le_bytes());
    buf.extend_from_slice(&payload_len.to_le_bytes());
    buf.extend_from_slice(&prev_hash);

    let frame_hash = compute_frame_hash(&buf[0..52], &payload);
    buf.extend_from_slice(&frame_hash);
    buf.extend_from_slice(&payload);

    let crc = crc32c::crc32c(&buf);
    buf.extend_from_slice(&crc.to_le_bytes());

    Ok((buf, frame_hash))
}

pub fn decode_frame_at(
    bytes: &[u8],
    offset: usize,
    expected_lsn: u64,
    expected_prev_hash: [u8; 32],
) -> Result<WalFrame, WalError> {
    let available = bytes.len().saturating_sub(offset);
    if available < HEADER_SIZE + TRAILER_SIZE {
        return Err(WalError::Truncated {
            offset,
            needed: HEADER_SIZE + TRAILER_SIZE,
            available,
        });
    }

    let head = &bytes[offset..offset + HEADER_SIZE];
    if head[0..4] != MAGIC {
        return Err(WalError::InvalidMagic {
            offset,
            got_hex: hex::encode(&head[0..4]),
        });
    }

    let version = u16::from_le_bytes([head[4], head[5]]);
    if version != VERSION {
        return Err(WalError::UnsupportedVersion { offset, version });
    }

    let flags = u16::from_le_bytes([head[6], head[7]]);
    let lsn = u64::from_le_bytes([
        head[8], head[9], head[10], head[11], head[12], head[13], head[14], head[15],
    ]);
    let payload_len = u32::from_le_bytes([head[16], head[17], head[18], head[19]]);

    let mut prev_hash = [0u8; 32];
    prev_hash.copy_from_slice(&head[20..52]);

    let mut stored_frame_hash = [0u8; 32];
    stored_frame_hash.copy_from_slice(&head[52..84]);

    let total_len = HEADER_SIZE + payload_len as usize + TRAILER_SIZE;
    if available < total_len {
        return Err(WalError::Truncated {
            offset,
            needed: total_len,
            available,
        });
    }

    let payload_start = offset + HEADER_SIZE;
    let payload_end = payload_start + payload_len as usize;
    let crc_end = payload_end + TRAILER_SIZE;

    let frame_body = &bytes[offset..payload_end];
    let payload = &bytes[payload_start..payload_end];
    let stored_crc = u32::from_le_bytes([
        bytes[payload_end],
        bytes[payload_end + 1],
        bytes[payload_end + 2],
        bytes[payload_end + 3],
    ]);
    let computed_crc = crc32c::crc32c(frame_body);

    if lsn != expected_lsn {
        return Err(WalError::LsnMismatch {
            offset,
            expected: expected_lsn,
            got: lsn,
        });
    }

    if stored_crc != computed_crc {
        return Err(WalError::TamperDetected {
            lsn,
            byte_offset: payload_end,
            reason: "CRC32C checksum mismatch".to_string(),
            expected_hex: format!("{computed_crc:08x}"),
            actual_hex: format!("{stored_crc:08x}"),
        });
    }

    if prev_hash != expected_prev_hash {
        return Err(WalError::TamperDetected {
            lsn,
            byte_offset: offset + 20,
            reason: "PREV_HASH chain linkage broken".to_string(),
            expected_hex: hex::encode(expected_prev_hash),
            actual_hex: hex::encode(prev_hash),
        });
    }

    let computed_hash = compute_frame_hash(&bytes[offset..offset + 52], payload);
    if computed_hash != stored_frame_hash {
        return Err(WalError::TamperDetected {
            lsn,
            byte_offset: offset + 52,
            reason: "SHA-256 FRAME_HASH mismatch".to_string(),
            expected_hex: hex::encode(computed_hash),
            actual_hex: hex::encode(stored_frame_hash),
        });
    }

    let record: WalRecord = serde_json::from_slice(payload).map_err(|e| {
        WalError::TamperDetected {
            lsn,
            byte_offset: payload_start,
            reason: format!("corrupted payload JSON: {e}"),
            expected_hex: "valid json".to_string(),
            actual_hex: hex::encode(&payload[..payload.len().min(16)]),
        }
    })?;

    debug_assert_eq!(crc_end - offset, total_len);

    Ok(WalFrame {
        lsn,
        flags,
        prev_hash,
        frame_hash: stored_frame_hash,
        payload: payload.to_vec(),
        crc32c: stored_crc,
        record,
        byte_offset: offset,
        total_len,
    })
}

pub fn inspect_frame_bytes(bytes: &[u8], offset: usize) -> Result<InspectedFrame, WalError> {
    let available = bytes.len().saturating_sub(offset);
    if available < HEADER_SIZE + TRAILER_SIZE {
        return Err(WalError::Truncated {
            offset,
            needed: HEADER_SIZE + TRAILER_SIZE,
            available,
        });
    }

    let head = &bytes[offset..offset + HEADER_SIZE];
    let magic = String::from_utf8_lossy(&head[0..4]).to_string();
    let version = u16::from_le_bytes([head[4], head[5]]);
    let flags = u16::from_le_bytes([head[6], head[7]]);
    let lsn = u64::from_le_bytes([
        head[8], head[9], head[10], head[11], head[12], head[13], head[14], head[15],
    ]);
    let payload_len = u32::from_le_bytes([head[16], head[17], head[18], head[19]]);
    let total_len = HEADER_SIZE + payload_len as usize + TRAILER_SIZE;
    if available < total_len {
        return Err(WalError::Truncated {
            offset,
            needed: total_len,
            available,
        });
    }

    let payload_start = offset + HEADER_SIZE;
    let payload_end = payload_start + payload_len as usize;
    let crc_end = payload_end + TRAILER_SIZE;

    let stored_prev = &head[20..52];
    let stored_hash = &head[52..84];
    let payload = &bytes[payload_start..payload_end];
    let crc_bytes = &bytes[payload_end..crc_end];

    let computed_crc = crc32c::crc32c(&bytes[offset..payload_end]);
    let stored_crc = u32::from_le_bytes([crc_bytes[0], crc_bytes[1], crc_bytes[2], crc_bytes[3]]);
    let computed_hash = compute_frame_hash(&bytes[offset..offset + 52], payload);

    let segments = vec![
        FrameSegment {
            name: "MAGIC".to_string(),
            offset,
            len: 4,
            hex: hex::encode(&head[0..4]),
        },
        FrameSegment {
            name: "VERSION".to_string(),
            offset: offset + 4,
            len: 2,
            hex: hex::encode(&head[4..6]),
        },
        FrameSegment {
            name: "FLAGS".to_string(),
            offset: offset + 6,
            len: 2,
            hex: hex::encode(&head[6..8]),
        },
        FrameSegment {
            name: "LSN".to_string(),
            offset: offset + 8,
            len: 8,
            hex: hex::encode(&head[8..16]),
        },
        FrameSegment {
            name: "PAYLOAD_LEN".to_string(),
            offset: offset + 16,
            len: 4,
            hex: hex::encode(&head[16..20]),
        },
        FrameSegment {
            name: "PREV_HASH".to_string(),
            offset: offset + 20,
            len: 32,
            hex: hex::encode(stored_prev),
        },
        FrameSegment {
            name: "FRAME_HASH".to_string(),
            offset: offset + 52,
            len: 32,
            hex: hex::encode(stored_hash),
        },
        FrameSegment {
            name: "PAYLOAD".to_string(),
            offset: payload_start,
            len: payload_len as usize,
            hex: hex::encode(payload),
        },
        FrameSegment {
            name: "CRC32C".to_string(),
            offset: payload_end,
            len: 4,
            hex: hex::encode(crc_bytes),
        },
    ];

    Ok(InspectedFrame {
        magic,
        version,
        flags,
        lsn,
        payload_len,
        prev_hash_hex: hex::encode(stored_prev),
        frame_hash_hex: hex::encode(stored_hash),
        crc32c_hex: format!("{stored_crc:08x}"),
        crc_valid: stored_crc == computed_crc,
        hash_valid: computed_hash.as_slice() == stored_hash,
        byte_offset: offset,
        total_len,
        payload_json: String::from_utf8_lossy(payload).to_string(),
        segments,
    })
}
