#![forbid(unsafe_code)]

pub mod frame;
pub mod recovery;
pub mod snapshot;

pub use frame::{
    decode_frame_at, encode_frame, inspect_frame_bytes, FrameSegment, InspectedFrame, WalError,
    WalFrame, WalRecord, FLAG_COMMAND, FLAG_SNAPSHOT_MARKER, HEADER_SIZE, MAGIC, TRAILER_SIZE,
    VERSION,
};
#[cfg(feature = "fs")]
pub use recovery::FileWal;
pub use recovery::{recover_wal, verify_strict, RecoveryResult, WalBuffer};
pub use snapshot::{replay_from_snapshot, Snapshot};
