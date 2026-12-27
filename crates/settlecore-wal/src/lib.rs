#![forbid(unsafe_code)]

pub mod binary_batch;
pub mod frame;
pub mod recovery;
pub mod snapshot;

#[cfg(feature = "fs")]
pub use binary_batch::FixedBinaryWal;
pub use binary_batch::{
    decode_fixed_batch_at, encode_fixed_batch, recover_fixed_wal, DecodedFixedBatch,
    FixedRecoveryResult, FixedTransferRecord, FIXED_BATCH_HEADER_SIZE, FIXED_BATCH_MAGIC,
    FIXED_BATCH_VERSION, FIXED_FLAG_POSTED, FIXED_RECORD_SIZE,
};
pub use frame::{
    decode_frame_at, encode_frame, inspect_frame_bytes, FrameSegment, InspectedFrame, WalError,
    WalFrame, WalRecord, FLAG_COMMAND, FLAG_SNAPSHOT_MARKER, HEADER_SIZE, MAGIC, TRAILER_SIZE,
    VERSION,
};
#[cfg(feature = "fs")]
pub use recovery::FileWal;
pub use recovery::{recover_wal, verify_strict, RecoveryResult, WalBuffer};
pub use snapshot::{replay_from_snapshot, Snapshot};
