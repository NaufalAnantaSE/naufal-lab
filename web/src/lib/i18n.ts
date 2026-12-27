export type Locale = "en" | "id";

export interface Messages {
  header: {
    navLabel: string;
    index: string;
    settleCore: string;
    jumpPlaceholder: string;
    openPaletteAria: string;
    openSandbox: string;
    themeAria: string;
    dark: string;
    light: string;
    langAria: string;
  };
  palette: {
    dialogAria: string;
    filterPlaceholder: string;
    filterAria: string;
    closeAria: string;
    emptyPrefix: string;
    footerHint: string;
    groups: {
      navigation: string;
      proofs: string;
      system: string;
    };
    commands: {
      navIndex: string;
      navSandbox: string;
      navXray: string;
      navBench: string;
      navRigor: string;
      proofBurst: string;
      proofDouble: string;
      proofTwoPhase: string;
      proofIdem: string;
      proofTorn: string;
      proofTamper: string;
      proofReset: string;
      sysTheme: string;
      sysLang: string;
      sysGithub: string;
      sysPortfolio: string;
      sysCv: string;
    };
  };
  footer: {
    indexCredit: string;
    workbenchCredit: string;
  };
  index: {
    eyebrow: string;
    heroTitle: string;
    heroLede: string;
    ctaPrimary: string;
    ctaSecondary: string;
    ctaPortfolio: string;
    wireAria: string;
    wireStatus: string;
    wireCaptionLeft: string;
    statsAria: string;
    stats: {
      orderedLabel: string;
      orderedSub: string;
      scfbLabel: string;
      scfbSub: string;
      grpcLabel: string;
      grpcSub: string;
      sqliteLabel: string;
      sqliteUnit: string;
      sqliteSubPrefix: string;
      sqliteSubSuffix: string;
    };
    flagshipEyebrow: string;
    flagshipPitch: {
      prefix: string;
      mid1: string;
      mid2: string;
      mid3: string;
      suffix: string;
    };
    benchHostLabel: string;
    launchWorkbench: string;
    runVerb: string;
    scenarios: {
      run_burst: { title: string; detail: string };
      scenario_double_spend: { title: string; detail: string };
      scenario_two_phase: { title: string; detail: string };
      scenario_idempotency: { title: string; detail: string };
      scenario_torn_wal: { title: string; detail: string };
      scenario_tamper_flip: { title: string; detail: string };
    };
    workspaceEyebrow: string;
    workspaceTitle: string;
    workspaceHeaders: {
      crate: string;
      responsibility: string;
      runtime: string;
      status: string;
      action: string;
    };
    statusVerified: string;
    actionInspect: string;
    workspaceCrates: {
      core: string;
      wal: string;
      engine: string;
      server: string;
      bench: string;
      wasm: string;
    };
  };
  workbench: {
    eyebrow: string;
    subtitlePrefix: string;
    subtitleSuffix: string;
    stateHashLabel: string;
    stateHashTitle: string;
    tabsAria: string;
    tabs: {
      sandbox: string;
      xray: string;
      benchmarks: string;
      rigor: string;
    };
    conservationPrefix: string;
    walValid: string;
    walTampered: string;
    resetLedger: string;
    wasmInitError: string;
    dockTitle: string;
    dockSub: string;
    burstCountAria: string;
    burstDistAria: string;
    txSuffix: string;
    distUniform: string;
    distZipf: string;
    running: string;
    runMeta: string;
    breakMeta: string;
    scenarioTitles: Record<string, string>;
    scenarios: {
      run_burst: { name: string; desc: (count: string) => string };
      scenario_double_spend: { name: string; desc: string };
      scenario_two_phase: { name: string; desc: string };
      scenario_idempotency: { name: string; desc: string };
      scenario_torn_wal: { name: string; desc: string };
      scenario_tamper_flip: { name: string; desc: string };
    };
    idlePrompt: string;
    idleHintPrefix: string;
    idleHintSuffix: string;
    accountsTitle: string;
    accountsMeta: (shown: number, bytes: number) => string;
    filterAll: string;
    accountHeaders: {
      account: string;
      ccy: string;
      posted: string;
      pendingOut: string;
      available: string;
    };
    pendingTitle: (n: number) => string;
    advanceClock: string;
    postFull: string;
    voidHold: string;
    consoleTitle: string;
    consoleSub: string;
    presetsLabel: string;
    presetAliceBob: string;
    presetRetry: string;
    modeSingle: string;
    modePending: string;
    labelCurrency: string;
    labelAmount: string;
    labelDebit: string;
    labelCredit: string;
    labelIdem: string;
    labelTtl: string;
    labelMemo: string;
    submitSingle: string;
    submitPending: string;
    invalidAmountTitle: string;
    invalidAmountDetail: string;
    receiptReplay: string;
    receiptPending: string;
    receiptPosted: string;
    receiptRejected: string;
    receiptCommitted: (action: string) => string;
    receiptFailed: (action: string) => string;
    receiptTxId: string;
    receiptStatus: string;
    journalTitle: string;
    journalSub: string;
    journalEntries: (n: number) => string;
    journalHeaders: {
      txLsn: string;
      kind: string;
      flow: string;
      amount: string;
      memo: string;
      actions: string;
    };
    actionReverse: string;
    actionInspectWal: string;
  };
  proofs: {
    statusTamper: string;
    statusPass: string;
    statusRejected: string;
    wasmWall: string;
    rawJson: string;
    burstCommitted: string;
    burstRejectedSuffix: string;
    burstThroughput: string;
    burstWorkerNote: string;
    burstDist: string;
    burstAccountsNote: string;
    burstConservation: string;
    doubleTitle: (total: number) => string;
    doubleFinalBalance: string;
    doubleCommitted: (n: number) => string;
    doubleRejected: (n: number) => string;
    doubleViolations: string;
    twoPhase01: string;
    twoPhase01Sub: string;
    twoPhase02: string;
    twoPhase02Sub: string;
    twoPhase03: string;
    twoPhase03Sub: string;
    idemStep1: string;
    idemStep1Status: string;
    idemStep2: string;
    idemStep2Replay: string;
    idemStep2Checked: string;
    idemStep3: string;
    idemStep3Status: string;
    tornBefore: string;
    tornTruncated: string;
    tornTrimmedSuffix: string;
    tornRecovered: string;
    tornValidFramesSuffix: string;
    tornExpectedHash: string;
    tornRecoveredHash: string;
    tornMatch: string;
    tornMismatch: string;
    tamperAlarmTitle: (lsn: number | null, offset: number | null) => string;
    tamperOffsetWord: string;
    tamperDefaultReason: string;
    inspectCorrupted: string;
  };
  xray: {
    pipelineTitle: string;
    pipelineSub: string;
    lastStageLabel: string;
    badgeAlarm: string;
    badgeActive: string;
    moduleLabel: (num: string) => string;
    invariantLabel: string;
    failureLabel: string;
    stages: {
      api: { title: string; sub: string; invariant: string; failure: string };
      idempotency: { title: string; sub: string; invariant: string; failure: string };
      concurrency: { title: string; sub: string; invariant: string; failure: string };
      core: { title: string; sub: string; invariant: string; failure: string };
      wal: { title: string; sub: string; invariant: string; failure: string };
    };
    walTitle: string;
    walSub: string;
    readBtn: string;
    emptyFrame: string;
    metaMagic: string;
    metaLsn: string;
    metaSize: string;
    metaIntegrity: string;
    integrityOk: string;
    integrityTampered: string;
    byteMapTitle: string;
    clearFilter: (seg: string) => string;
    byteMapIdle: string;
    tableHeaders: {
      field: string;
      offset: string;
      len: string;
      rawHex: string;
    };
    decodedTitle: (lsn: number) => string;
    copy: string;
    copied: string;
    segments: Record<string, string>;
    serverTitle: string;
    serverSub: string;
    layers: {
      l1Title: string;
      l1Detail: string;
      l2Title: string;
      l2Detail: string;
      l3Title: string;
      l3Detail: string;
    };
    snippetTabs: {
      start: string;
      rest: string;
      sse: string;
    };
    concurrencyTitle: string;
    concurrencySub: string;
    concurrencyHeaders: {
      strategy: string;
      locking: string;
      zipfTps: string;
      strength: string;
      tradeoff: string;
    };
    concurrencyRows: {
      mutex: { locking: string; strength: string; tradeoff: string };
      ordered: { locking: string; strength: string; tradeoff: string };
      actor: { locking: string; strength: string; tradeoff: string };
    };
  };
  benchmarks: {
    peakMem: string;
    peakDisk: string;
    peakNet: string;
    vsSqliteFull: string;
    batchP99Prefix: string;
    rpcP99Prefix: string;
    rpcSubSuffix: string;
    matrixTitle: string;
    matrixSubPrefix: string;
    matrixSubMid: string;
    matrixSubOn: string;
    uniformLabel: string;
    zipfLabel: string;
    logLabel: string;
    linearLabel: string;
    filters: {
      all: string;
      memory: string;
      disk: string;
      network: string;
    };
    legendMem: string;
    legendDisk: string;
    legendNet: string;
    headers: {
      engine: string;
      tps: string;
      p50: string;
      p99: string;
      p999: string;
      vsSqlite: string;
      check: string;
    };
    footnote: string;
    physicsTitle: string;
    physicsBody: {
      p1: string;
      p2: string;
      p3: string;
      p4: string;
      p5: string;
      p6: string;
      p7: string;
      p8: string;
    };
    hardwareTitle: string;
    hardwareThreads: string;
    hardwareOs: string;
    copy: string;
    copied: string;
  };
  rigor: {
    matrixTitle: string;
    matrixHeaders: {
      layer: string;
      scope: string;
      status: string;
    };
    proofRows: [string, string, string][];
    reviewTitle: string;
    reviewSub: string;
    categoryLabels: Record<string, string>;
    fieldDraft: string;
    fieldDefect: string;
    fieldFix: string;
    adrTitle: string;
    adrListAria: string;
    adrStatusAccepted: string;
    adrContext: string;
    adrDecision: string;
    adrConsequences: string;
  };
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    header: {
      navLabel: "Primary navigation",
      index: "Index",
      settleCore: "SettleCore",
      jumpPlaceholder: "Jump or run...",
      openPaletteAria: "Open command palette",
      openSandbox: "Open Sandbox",
      themeAria: "Toggle light and dark theme",
      dark: "Dark",
      light: "Light",
      langAria: "Toggle language between English and Indonesian",
    },
    palette: {
      dialogAria: "Command palette",
      filterPlaceholder: "Jump to view, run a WASM proof, or switch theme...",
      filterAria: "Filter commands",
      closeAria: "Close command palette",
      emptyPrefix: "No matching commands for",
      footerHint: "↑↓ navigate · enter run · esc close",
      groups: {
        navigation: "Navigation",
        proofs: "Live SettleCore Proofs",
        system: "System",
      },
      commands: {
        navIndex: "Lab Index",
        navSandbox: "SettleCore Sandbox",
        navXray: "Architecture & WAL X-Ray",
        navBench: "Native 9-Way Benchmarks",
        navRigor: "Rigor, ADRs & AI Review Log",
        proofBurst: "Run Burst Load (10k Zipf)",
        proofDouble: "Run Double-Spend Race (100x)",
        proofTwoPhase: "Run Two-Phase Holds",
        proofIdem: "Run Idempotency 409 Conflict",
        proofTorn: "Run Torn-WAL Recovery",
        proofTamper: "Run 1-Byte Tamper Flip",
        proofReset: "Reset Ledger State",
        sysTheme: "Toggle Light / Dark Theme",
        sysLang: "Switch Language (Bahasa Indonesia)",
        sysGithub: "Open GitHub Repository",
        sysPortfolio: "Open Main Portfolio",
        sysCv: "Open Curriculum Vitae",
      },
    },
    footer: {
      indexCredit: "Naufal Ananta · S.Kom. · naufalananta.org",
      workbenchCredit: "Naufal Ananta · SettleCore v2 · naufalananta.org",
    },
    index: {
      eyebrow: "Naufal Ananta · Systems Lab",
      heroTitle: "Core systems you can break in-browser.",
      heroLede:
        "Executable Rust infrastructure compiled to WebAssembly, paired with native NVMe benchmarks, Architecture Decision Records, and honest AI-assisted defect reviews.",
      ctaPrimary: "Open SettleCore",
      ctaSecondary: "Inspect Benchmarks & ADRs",
      ctaPortfolio: "Portfolio",
      wireAria: "SettleCore wire transfer and committed SCFB receipt example",
      wireStatus: "201 CREATED · SCFB 48B",
      wireCaptionLeft: "Proptest 256-case PASS",
      statsAria: "Verified native benchmark metrics",
      stats: {
        orderedLabel: "Ordered Locks · RAM",
        orderedSub: "6-core uniform · p99",
        scfbLabel: "SCFB 48B Batch WAL",
        scfbSub: "Zipf 80/20 · disk fsync (256/batch)",
        grpcLabel: "gRPC HTTP/2 Batch",
        grpcSub: "Loopback Protobuf + sync_data",
        sqliteLabel: "vs SQLite ACID FULL",
        sqliteUnit: "faster",
        sqliteSubPrefix: "Baseline",
        sqliteSubSuffix: "Zipf",
      },
      flagshipEyebrow: "System #01 · Live Flagship",
      flagshipPitch: {
        prefix: "Deterministic double-entry banking core with fixed-point",
        mid1: "minor units, two-phase authorization holds, payload-fingerprinted",
        mid2: "idempotency, and dual",
        mid3: "/",
        suffix: "binary WAL recovery running off-thread inside a Web Worker.",
      },
      benchHostLabel: "Bench host",
      launchWorkbench: "Launch Full Workbench",
      runVerb: "Run →",
      scenarios: {
        run_burst: {
          title: "Burst Load (1k / 10k / 50k)",
          detail: "Uniform & Zipf 80/20 skew across 1,000 accounts with conservation check",
        },
        scenario_double_spend: {
          title: "Double-Spend Race (100x)",
          detail: "100 concurrent drain attempts against $100 — 1 committed, 99 rejected",
        },
        scenario_two_phase: {
          title: "Two-Phase Holds",
          detail: "Partial capture ($250 hold to $200 post), void, and logical-clock TTL expiry",
        },
        scenario_idempotency: {
          title: "Idempotency 409 Conflict",
          detail: "Exact retry replays receipt; mutated payload fails with HTTP 409 equivalent",
        },
        scenario_torn_wal: {
          title: "Torn-WAL Recovery",
          detail: "EOF truncation trimmed cleanly with bit-exact SHA-256 state hash match",
        },
        scenario_tamper_flip: {
          title: "1-Byte Tamper Flip",
          detail: "Corrupts historical frame #3; CRC32C and SHA-256 hash chain alarm fires",
        },
      },
      workspaceEyebrow: "Rust Workspace · 6 Crates",
      workspaceTitle: "Shipped Architecture Inventory",
      workspaceHeaders: {
        crate: "Crate",
        responsibility: "Responsibility",
        runtime: "Runtime / Proof",
        status: "Status",
        action: "Inspect",
      },
      statusVerified: "VERIFIED",
      actionInspect: "Inspect",
      workspaceCrates: {
        core: "Fixed-point i128 double-entry ledger, two-phase holds, idempotency fingerprinting, and immutable reversals",
        wal: "SCWL JSON audit frames + SCFB 48B fixed binary batch WAL with CRC32C, SHA-256 chain, and torn-tail recovery",
        engine: "Global Mutex, Ordered Account Locks, 6-shard Actor (2PC), WalEngine, and BatchWalEngine",
        server: "axum REST (:8080, Idempotency-Key), tonic gRPC HTTP/2 (:50051, TransferBatch), and SSE /v1/events",
        bench: "Reproducible 9-configuration benchmark suite across RAM, disk fsync, loopback HTTP/gRPC, and SQLite FULL",
        wasm: "Pure-Rust cdylib (355.6 KB) executing deterministic scenarios off-thread inside a Web Worker",
      },
    },
    workbench: {
      eyebrow: "System #01 · Core Banking Engine",
      subtitlePrefix: "Fixed-point",
      subtitleSuffix:
        "double-entry ledger, two-phase holds, idempotency fingerprinting, and crash-safe Binary WAL running live in a Rust/WASM Web Worker.",
      stateHashLabel: "State Hash (SHA-256)",
      stateHashTitle: "Copy full SHA-256 state hash",
      tabsAria: "SettleCore views",
      tabs: {
        sandbox: "Interactive Sandbox",
        xray: "Architecture & WAL X-Ray",
        benchmarks: "Native Benchmarks",
        rigor: "Rigor & AI Review Log",
      },
      conservationPrefix: "sum(D) == sum(C):",
      walValid: "VALID",
      walTampered: "TAMPERED",
      resetLedger: "Reset Ledger",
      wasmInitError: "Failed to initialize Rust WASM module:",
      dockTitle: "Guided Proof Scenarios (1-Click)",
      dockSub: "Each command executes real Rust code inside the Web Worker.",
      burstCountAria: "Burst transaction count",
      burstDistAria: "Burst traffic distribution",
      txSuffix: "txs",
      distUniform: "Uniform",
      distZipf: "Zipf 80/20 Hot",
      running: "Running…",
      runMeta: "Run ->",
      breakMeta: "Break ->",
      scenarioTitles: {
        run_burst: "Burst Load Test",
        scenario_double_spend: "Double-Spend Race (100x)",
        scenario_two_phase: "Two-Phase Lifecycle",
        scenario_idempotency: "Idempotency Replay & Conflict (409)",
        scenario_torn_wal: "Crash & Torn-WAL Recovery",
        scenario_tamper_flip: "1-Byte Mid-Log Tamper Flip",
      },
      scenarios: {
        run_burst: {
          name: "Burst Load Test",
          desc: (count) =>
            `Fires ${count} transfers across 1,000 accounts in WASM and verifies conservation.`,
        },
        scenario_double_spend: {
          name: "Double-Spend Race",
          desc: "100 attempts to drain a single $100 balance: strictly 1 succeeds, 99 rejected.",
        },
        scenario_two_phase: {
          name: "Two-Phase Hold / Capture",
          desc: "Partial capture ($250 hold -> $200 post), void, and TTL expiration via logical clock.",
        },
        scenario_idempotency: {
          name: "Idempotency 409 Guard",
          desc: "Exact retry replays receipt; mutated amount with same key fails with 409 conflict.",
        },
        scenario_torn_wal: {
          name: "Torn-WAL Recovery",
          desc: "Truncates an incomplete trailing frame, recovers cleanly, and verifies SHA-256 match.",
        },
        scenario_tamper_flip: {
          name: "1-Byte Tamper Flip",
          desc: "Corrupts 1 bit in historical WAL frame #3; CRC32C and SHA-256 chain alarm fires.",
        },
      },
      idlePrompt: "Select any proof command above to inspect live deterministic receipts.",
      idleHintPrefix: "Press",
      idleHintSuffix: "to jump anywhere",
      accountsTitle: "Live Multi-Currency Accounts",
      accountsMeta: (shown, bytes) => `${shown} shown · ${bytes} B WAL`,
      filterAll: "ALL",
      accountHeaders: {
        account: "Account",
        ccy: "CCY",
        posted: "Posted",
        pendingOut: "Pending Out",
        available: "Available",
      },
      pendingTitle: (n) => `Active Two-Phase Pending Holds (${n})`,
      advanceClock: "Advance Clock +10m",
      postFull: "Post Full",
      voidHold: "Void",
      consoleTitle: "Manual Transfer Console",
      consoleSub: "Submit single-phase transfers or two-phase holds with idempotency keys.",
      presetsLabel: "Presets:",
      presetAliceBob: "Alice → Bob $25",
      presetRetry: "Retry Same Key",
      modeSingle: "Single-Phase Post",
      modePending: "Two-Phase Hold",
      labelCurrency: "Currency",
      labelAmount: "Amount",
      labelDebit: "Debit (From)",
      labelCredit: "Credit (To)",
      labelIdem: "Idempotency Key (optional)",
      labelTtl: "TTL (seconds)",
      labelMemo: "Memo",
      submitSingle: "Execute Transfer",
      submitPending: "Reserve Pending Hold",
      invalidAmountTitle: "Invalid amount",
      invalidAmountDetail: "Enter a positive amount with up to 2 decimal places (e.g. 25.00).",
      receiptReplay: "Idempotent Replay (No Balance Mutation)",
      receiptPending: "Pending Hold Reserved",
      receiptPosted: "Transfer Posted",
      receiptRejected: "Rejected",
      receiptCommitted: (action) => `Action '${action}' committed`,
      receiptFailed: (action) => `Action '${action}' rejected`,
      receiptTxId: "TX ID",
      receiptStatus: "Status",
      journalTitle: "Immutable Double-Entry Journal",
      journalSub: "Corrections never mutate existing rows — Reverse appends a compensating entry.",
      journalEntries: (n) => `${n} entries`,
      journalHeaders: {
        txLsn: "TX / LSN",
        kind: "Kind",
        flow: "Flow",
        amount: "Amount",
        memo: "Memo",
        actions: "Actions",
      },
      actionReverse: "Reverse",
      actionInspectWal: "Inspect WAL",
    },
    proofs: {
      statusTamper: "TAMPER ALARM",
      statusPass: "VERIFIED PASS",
      statusRejected: "REJECTED",
      wasmWall: "WASM wall:",
      rawJson: "Raw JSON",
      burstCommitted: "Committed / Total",
      burstRejectedSuffix: "rejected",
      burstThroughput: "WASM Throughput",
      burstWorkerNote: "single Web Worker thread",
      burstDist: "Distribution",
      burstAccountsNote: "1,000 ledger accounts",
      burstConservation: "Conservation",
      doubleTitle: (total) =>
        `${total} concurrent $100.00 drain attempts against a single $100.00 balance`,
      doubleFinalBalance: "Final balance:",
      doubleCommitted: (n) => `${n} committed (posted)`,
      doubleRejected: (n) => `${n} rejected (InsufficientFunds)`,
      doubleViolations: "Negative balance violations: 0",
      twoPhase01: "01 · Hold Reserved",
      twoPhase01Sub: "Locked in debits_pending",
      twoPhase02: "02 · Partial Capture",
      twoPhase02Sub: "Posted to immutable journal",
      twoPhase03: "03 · Remainder Released",
      twoPhase03Sub: "Void + TTL expiry",
      idemStep1: "Fresh Idempotency Key",
      idemStep1Status: "COMMITTED",
      idemStep2: "Exact Payload Retry",
      idemStep2Replay: "IDEMPOTENT REPLAY",
      idemStep2Checked: "CHECKED",
      idemStep3: "Mutated Amount, Same Key",
      idemStep3Status: "CONFLICT REJECTED",
      tornBefore: "Corrupted Tail Size",
      tornTruncated: "Truncated Bytes",
      tornTrimmedSuffix: "trimmed",
      tornRecovered: "Recovered Frames",
      tornValidFramesSuffix: "valid frames",
      tornExpectedHash: "Expected SHA-256:",
      tornRecoveredHash: "Recovered SHA-256:",
      tornMatch: "BIT-EXACT HASH MATCH",
      tornMismatch: "HASH MISMATCH",
      tamperAlarmTitle: (lsn, offset) =>
        `Tamper Alarm Triggered${lsn !== null ? ` on LSN #${lsn}` : ""}${offset !== null ? ` (byte offset ${offset})` : ""}`,
      tamperOffsetWord: "byte offset",
      tamperDefaultReason: "CRC32C and SHA-256 chain mismatch detected",
      inspectCorrupted: "Inspect Corrupted Bytes",
    },
    xray: {
      pipelineTitle: "Execution Pipeline X-Ray",
      pipelineSub: "Every state mutation crosses five deterministic gates before acknowledgment.",
      lastStageLabel: "Last active stage:",
      badgeAlarm: "Alarm",
      badgeActive: "Active",
      moduleLabel: (num) => `Module (${num})`,
      invariantLabel: "Invariant Enforced",
      failureLabel: "Failure Behavior",
      stages: {
        api: {
          title: "Command API",
          sub: "Validated i128 string",
          invariant:
            "Rejects float amounts, zero/negative values, and malformed currency tags before state access.",
          failure: "Returns 422 / InvalidAmount immediately with zero WAL append.",
        },
        idempotency: {
          title: "Idempotency",
          sub: "SHA-256 fingerprint",
          invariant:
            "Scopes (tenant_id, idempotency_key) in a deterministic length-prefixed BTreeMap.",
          failure:
            "Exact payload replays 200 receipt; mutated payload fails closed with 409 Conflict.",
        },
        concurrency: {
          title: "Concurrency",
          sub: "Ordered / Actor shard",
          invariant:
            "Acquires locks in strict min(id) -> max(id) order or serializes through single-writer shards.",
          failure: "Eliminates AB/BA deadlocks; single hot account still serializes under Zipf skew.",
        },
        core: {
          title: "Double-Entry",
          sub: "sum(D) == sum(C)",
          invariant:
            "Uses checked i128 math across 4 explicit pending/posted buckets and immutable postings.",
          failure:
            "Fails closed with InsufficientFunds or ArithmeticOverflow; reversals append new entries.",
        },
        wal: {
          title: "Binary WAL",
          sub: "CRC32C + SHA-256",
          invariant:
            "Writes little-endian SCWL audit frames or 48-byte SCFB batch frames with one sync_data().",
          failure:
            "EOF torn tail truncates safely; mid-log 1-bit flip halts recovery with TamperDetected.",
        },
      },
      walTitle: "Live Binary WAL Frame Inspector",
      walSub:
        "Click any segment in the byte-map to inspect offset, length, and raw little-endian bytes.",
      readBtn: "Read",
      emptyFrame: "Select an LSN frame to decode its binary envelope.",
      metaMagic: "Magic / Ver",
      metaLsn: "LSN / Flags",
      metaSize: "Size / Offset",
      metaIntegrity: "Integrity",
      integrityOk: "CRC + SHA OK",
      integrityTampered: "TAMPERED",
      byteMapTitle: "Frame Byte-Map (click segment to highlight)",
      clearFilter: (seg) => `Clear filter (${seg})`,
      byteMapIdle: "Hover or click a byte-map segment to inspect its role in the SCWL envelope.",
      tableHeaders: {
        field: "Field",
        offset: "Offset",
        len: "Len",
        rawHex: "Raw Hex Bytes",
      },
      decodedTitle: (lsn) => `Decoded Canonical Payload · LSN #${lsn}`,
      copy: "Copy",
      copied: "Copied",
      segments: {
        MAGIC: "4-byte ASCII sentinel 'SCWL' (53 43 57 4c) marking frame start.",
        VERSION: "2-byte little-endian format version identifier.",
        FLAGS: "2-byte record bitflags (command, checkpoint, or marker).",
        LSN: "8-byte monotonically increasing Log Sequence Number.",
        PAYLOAD_LEN: "4-byte unsigned length of the canonical payload bytes.",
        PREV_HASH: "32-byte SHA-256 digest linking back to LSN-1 (tamper chain).",
        FRAME_HASH: "32-byte SHA-256 digest committing header + prev hash + payload.",
        PAYLOAD: "UTF-8 canonical JSON command payload (i128 amounts encoded as strings).",
        CRC32C: "4-byte Castagnoli checksum covering the full frame envelope.",
      },
      serverTitle: "3-Layer Production Interface (settlecore-server)",
      serverSub:
        "External ergonomics, hot-path throughput, and real-time read fan-out are decoupled. Redis belongs strictly at the edge (rate limiting, caching, Streams fan-out) — never as the authoritative balance store.",
      layers: {
        l1Title: "Layer 1 · External Edge",
        l1Detail:
          "POST /v1/transfers with Idempotency-Key (201 Created, 200 Replay, 409 Conflict, 422 Rejected), holds, voids, reversals, and account reads.",
        l2Title: "Layer 2 · Core Hot-Path",
        l2Detail:
          "TransferBatch RPC packs 256+ transfers into one multiplexed frame committed straight into the 48-byte SCFB Fixed Binary Batch WAL.",
        l3Title: "Layer 3 · Read-Only Push",
        l3Detail:
          "GET /v1/events and gRPC WatchEvents stream committed entries via bounded tokio::sync::broadcast without blocking debits or credits.",
      },
      snippetTabs: {
        start: "Start Server",
        rest: "REST cURL",
        sse: "SSE Stream",
      },
      concurrencyTitle: "Concurrency Strategy Tradeoffs",
      concurrencySub:
        "Comparing the three in-memory execution engines measured on identical Zipf 80/20 contention.",
      concurrencyHeaders: {
        strategy: "Strategy",
        locking: "Locking Model",
        zipfTps: "Zipf TPS",
        strength: "Strength",
        tradeoff: "Tradeoff",
      },
      concurrencyRows: {
        mutex: {
          locking: "Single lock",
          strength: "Trivial serializability and atomic point-in-time snapshots.",
          tradeoff: "Every core stalls on one mutex; cache-line ping-pong spikes p99 latency.",
        },
        ordered: {
          locking: "min(id) → max(id)",
          strength: "Deadlock-free total order with zero-alloc array indexing.",
          tradeoff: "Heavy Zipf traffic targeting one merchant still serializes that row.",
        },
        actor: {
          locking: "6 shard actors",
          strength: "Zero shared mutable memory; scales naturally across nodes.",
          tradeoff: "Synchronous 1-op cross-shard 2PC adds 3 channel hops on a single host.",
        },
      },
    },
    benchmarks: {
      peakMem: "Peak In-Memory · Ordered Locks",
      peakDisk: "Peak Disk-Durable · SCFB 48B",
      peakNet: "Peak Network + Disk · gRPC",
      vsSqliteFull: "vs SQLite FULL",
      batchP99Prefix: "batch p99",
      rpcP99Prefix: "RPC p99",
      rpcSubSuffix: "HTTP/2 Protobuf + fsync",
      matrixTitle: "Native 9-Configuration Benchmark Matrix",
      matrixSubPrefix: "Measured via",
      matrixSubMid: "and",
      matrixSubOn: "on",
      uniformLabel: "Uniform (1k accts)",
      zipfLabel: "Zipf 80/20 Hot Account",
      logLabel: "Log10",
      linearLabel: "Linear",
      filters: {
        all: "All Layers",
        memory: "In-Memory",
        disk: "Disk fsync",
        network: "Network",
      },
      legendMem: "RAM",
      legendDisk: "Disk fsync",
      legendNet: "Loopback HTTP/gRPC",
      headers: {
        engine: "Engine",
        tps: "TPS",
        p50: "p50",
        p99: "p99",
        p999: "p99.9",
        vsSqlite: "vs SQLite",
        check: "Check",
      },
      footnote:
        "Batch/RPC latencies report the full 256-transfer commit or HTTP/2 RPC round-trip. All 18/18 runs verified conservation_ok: true.",
      physicsTitle: "The Physics of fsync Durability",
      physicsBody: {
        p1: "A single NVMe",
        p2: "barrier on this laptop costs ~0.9 ms, capping single-threaded durable commits near ~1,020 TPS regardless of CPU speed. Amortizing that barrier via JSON",
        p3: "lifts throughput to",
        p4: ", and switching to the 48-byte",
        p5: "(256 transfers per flush) reaches",
        p6: "(durable before ACK). Loopback",
        p7: "sustains",
        p8: "with disk fsync, while single-tx REST HTTP/JSON runs at ~6.1K–6.3K TPS (in-memory, no per-tx fsync).",
      },
      hardwareTitle: "Host Hardware & Reproduction",
      hardwareThreads: "Threads / RAM",
      hardwareOs: "OS / Compiler",
      copy: "Copy",
      copied: "Copied",
    },
    rigor: {
      matrixTitle: "Correctness Proof Matrix",
      matrixHeaders: {
        layer: "Layer",
        scope: "Verification Scope",
        status: "Status",
      },
      proofRows: [
        ["Memory safety", "#![forbid(unsafe_code)] in core, wal, and engine crates", "PASS"],
        ["Static lints", "cargo clippy --workspace --all-targets -- -D warnings", "0 warnings"],
        [
          "Property testing",
          "proptest: 256 random multi-step command sequences (transfers, holds, voids, expiry, reversals, replay)",
          "PASS",
        ],
        [
          "Fault injection",
          "i128::MAX overflow, frozen, currency mismatch, double-spend 100x, double-reversal, idempotency 409",
          "5/5 PASS",
        ],
        [
          "Crash & tamper",
          "SCWL JSON + SCFB 48-byte fixed batch WAL EOF torn-tail, 1-bit mid-log flip, snapshot replay",
          "5/5 PASS",
        ],
        [
          "Concurrency",
          "Multi-threaded Mutex, Ordered Locks (AB/BA), 6-shard Actor (80% Zipf), WAL Group Commit, BatchWal 10k replay",
          "5/5 PASS",
        ],
        [
          "Network E2E",
          "settlecore-server REST (201/200/409 Idempotency-Key), SSE /v1/events, gRPC Protobuf TransferBatch (256 tx)",
          "PASS",
        ],
        [
          "WASM contract",
          "All JSON actions & scenarios verified via cargo test -p settlecore-wasm (release build)",
          "PASS",
        ],
      ],
      reviewTitle: "AI-Assisted Engineering Review Log",
      reviewSub:
        "Real defects and performance tradeoffs caught under human architectural ownership via compiler strictness, fault tests, and profiling.",
      categoryLabels: {
        All: "All",
        Correctness: "Correctness",
        Durability: "Durability",
        Performance: "Performance",
        "WASM/Boundary": "WASM/Boundary",
      },
      fieldDraft: "Initial Draft",
      fieldDefect: "Defect / Reality Caught",
      fieldFix: "Fix & Verified Proof",
      adrTitle: "Architecture Decision Records (ADRs)",
      adrListAria: "ADR list",
      adrStatusAccepted: "Accepted",
      adrContext: "Context",
      adrDecision: "Decision",
      adrConsequences: "Consequences",
    },
  },
  id: {
    header: {
      navLabel: "Navigasi utama",
      index: "Indeks",
      settleCore: "SettleCore",
      jumpPlaceholder: "Cari atau jalankan...",
      openPaletteAria: "Buka palet perintah",
      openSandbox: "Buka Sandbox",
      themeAria: "Ganti tema terang dan gelap",
      dark: "Gelap",
      light: "Terang",
      langAria: "Ganti bahasa antara Inggris dan Indonesia",
    },
    palette: {
      dialogAria: "Palet perintah",
      filterPlaceholder: "Lompat ke tampilan, jalankan bukti WASM, atau ganti tema...",
      filterAria: "Saring perintah",
      closeAria: "Tutup palet perintah",
      emptyPrefix: "Tidak ada perintah yang cocok untuk",
      footerHint: "↑↓ navigasi · enter jalankan · esc tutup",
      groups: {
        navigation: "Navigasi",
        proofs: "Uji Langsung SettleCore",
        system: "Sistem",
      },
      commands: {
        navIndex: "Indeks Lab",
        navSandbox: "Sandbox SettleCore",
        navXray: "Arsitektur & X-Ray WAL",
        navBench: "Benchmark Native 9-Cara",
        navRigor: "Validasi, ADR & Log Review AI",
        proofBurst: "Jalankan Burst Load (10rb Zipf)",
        proofDouble: "Jalankan Uji Double-Spend (100x)",
        proofTwoPhase: "Jalankan Two-Phase Hold",
        proofIdem: "Jalankan Konflik Idempotency 409",
        proofTorn: "Jalankan Pemulihan Torn-WAL",
        proofTamper: "Jalankan Uji Ubah 1-Byte WAL",
        proofReset: "Reset Status Buku Besar",
        sysTheme: "Ganti Tema Terang / Gelap",
        sysLang: "Ganti Bahasa (English)",
        sysGithub: "Buka Repositori GitHub",
        sysPortfolio: "Buka Portofolio Utama",
        sysCv: "Buka Curriculum Vitae",
      },
    },
    footer: {
      indexCredit: "Naufal Ananta · S.Kom. · naufalananta.org",
      workbenchCredit: "Naufal Ananta · SettleCore v2 · naufalananta.org",
    },
    index: {
      eyebrow: "Naufal Ananta · Lab Sistem",
      heroTitle: "Sistem inti yang bisa diuji di browser.",
      heroLede:
        "Infrastruktur Rust yang dikompilasi ke WebAssembly, lengkap dengan benchmark NVMe native, Architecture Decision Records, dan log review cacat nyata selama pengembangan berbantuan AI.",
      ctaPrimary: "Buka SettleCore",
      ctaSecondary: "Lihat Benchmark & ADR",
      ctaPortfolio: "Portofolio",
      wireAria: "Contoh transfer kawat SettleCore dan tanda terima SCFB yang sudah di-commit",
      wireStatus: "201 DIBUAT · SCFB 48B",
      wireCaptionLeft: "Proptest 256-kasus LULUS",
      statsAria: "Metrik benchmark native terverifikasi",
      stats: {
        orderedLabel: "Ordered Locks · RAM",
        orderedSub: "6-core uniform · p99",
        scfbLabel: "SCFB 48B Batch WAL",
        scfbSub: "Zipf 80/20 · disk fsync (256/batch)",
        grpcLabel: "gRPC HTTP/2 Batch",
        grpcSub: "Loopback Protobuf + sync_data",
        sqliteLabel: "vs SQLite ACID FULL",
        sqliteUnit: "lebih cepat",
        sqliteSubPrefix: "Baseline",
        sqliteSubSuffix: "Zipf",
      },
      flagshipEyebrow: "Sistem #01 · Utama",
      flagshipPitch: {
        prefix: "Inti perbankan double-entry deterministik dengan unit minor fixed-point",
        mid1: ", two-phase authorization hold, idempotency berbasis sidik jari payload",
        mid2: ", dan pemulihan WAL biner ganda",
        mid3: "/",
        suffix: "yang berjalan di luar main thread melalui Web Worker.",
      },
      benchHostLabel: "Host benchmark",
      launchWorkbench: "Buka Workbench Penuh",
      runVerb: "Jalankan →",
      scenarios: {
        run_burst: {
          title: "Burst Load (1rb / 10rb / 50rb)",
          detail: "Distribusi Uniform & Zipf 80/20 pada 1.000 akun dengan cek konservasi",
        },
        scenario_double_spend: {
          title: "Uji Double-Spend (100x)",
          detail: "100 percobaan tarik bersamaan pada saldo $100 — 1 berhasil, 99 ditolak",
        },
        scenario_two_phase: {
          title: "Two-Phase Hold",
          detail: "Capture parsial (hold $250 ke post $200), void, dan kadaluarsa TTL jam logis",
        },
        scenario_idempotency: {
          title: "Konflik Idempotency 409",
          detail: "Retry identik mengembalikan resi; payload berbeda ditolak setara HTTP 409",
        },
        scenario_torn_wal: {
          title: "Pemulihan Torn-WAL",
          detail: "Pemotongan EOF dibersihkan dengan kecocokan hash SHA-256 bit-eksak",
        },
        scenario_tamper_flip: {
          title: "Ubah 1-Byte WAL",
          detail: "Mengubah 1 bit di frame historis #3; alarm rantai CRC32C & SHA-256 aktif",
        },
      },
      workspaceEyebrow: "Workspace Rust · 6 Crate",
      workspaceTitle: "Inventaris Arsitektur Aktif",
      workspaceHeaders: {
        crate: "Crate",
        responsibility: "Tanggung Jawab",
        runtime: "Runtime / Bukti",
        status: "Status",
        action: "Periksa",
      },
      statusVerified: "TERVERIFIKASI",
      actionInspect: "Lihat",
      workspaceCrates: {
        core: "Buku besar double-entry i128 fixed-point, two-phase hold, sidik jari idempotency, dan reversal imutabel",
        wal: "Frame audit JSON SCWL + batch biner SCFB 48B dengan CRC32C, rantai SHA-256, dan pemulihan ekor EOF",
        engine: "Global Mutex, Ordered Account Locks, aktor 6-shard (2PC), WalEngine, dan BatchWalEngine",
        server: "axum REST (:8080, Idempotency-Key), tonic gRPC HTTP/2 (:50051, TransferBatch), dan SSE /v1/events",
        bench: "Suite benchmark 9-konfigurasi untuk RAM, disk fsync, HTTP/gRPC loopback, dan SQLite FULL",
        wasm: "cdylib Rust murni (355,6 KB) yang menjalankan skenario deterministik di luar main thread via Web Worker",
      },
    },
    workbench: {
      eyebrow: "Sistem #01 · Mesin Inti Perbankan",
      subtitlePrefix: "Buku besar double-entry fixed-point",
      subtitleSuffix:
        ", two-phase hold, sidik jari idempotency, dan WAL biner tahan crash berjalan langsung di Web Worker Rust/WASM.",
      stateHashLabel: "Hash State (SHA-256)",
      stateHashTitle: "Salin hash SHA-256 penuh",
      tabsAria: "Tampilan SettleCore",
      tabs: {
        sandbox: "Sandbox Interaktif",
        xray: "Arsitektur & X-Ray WAL",
        benchmarks: "Benchmark Native",
        rigor: "Validasi & Log Review AI",
      },
      conservationPrefix: "sum(D) == sum(C):",
      walValid: "VALID",
      walTampered: "DIRUSAK",
      resetLedger: "Reset Buku Besar",
      wasmInitError: "Gagal menginisialisasi modul Rust WASM:",
      dockTitle: "Skenario Pembuktian Terpandu (1-Klik)",
      dockSub: "Setiap tombol menjalankan kode Rust asli di dalam Web Worker.",
      burstCountAria: "Jumlah transaksi burst",
      burstDistAria: "Distribusi trafik burst",
      txSuffix: "tx",
      distUniform: "Uniform",
      distZipf: "Zipf 80/20 Panas",
      running: "Berjalan…",
      runMeta: "Uji ->",
      breakMeta: "Rusak ->",
      scenarioTitles: {
        run_burst: "Uji Beban Burst",
        scenario_double_spend: "Uji Double-Spend (100x)",
        scenario_two_phase: "Siklus Two-Phase Hold",
        scenario_idempotency: "Replay & Konflik Idempotency (409)",
        scenario_torn_wal: "Pemulihan Crash & Torn-WAL",
        scenario_tamper_flip: "Manipulasi 1-Byte Tengah Log",
      },
      scenarios: {
        run_burst: {
          name: "Uji Beban Burst",
          desc: (count) =>
            `Menjalankan ${count} transfer di 1.000 akun pada WASM dan memverifikasi konservasi.`,
        },
        scenario_double_spend: {
          name: "Uji Double-Spend",
          desc: "100 percobaan menguras saldo $100: tepat 1 berhasil, 99 ditolak.",
        },
        scenario_two_phase: {
          name: "Two-Phase Hold / Capture",
          desc: "Capture parsial (hold $250 -> post $200), void, dan kadaluarsa TTL via jam logis.",
        },
        scenario_idempotency: {
          name: "Proteksi Idempotency 409",
          desc: "Retry identik mengembalikan resi; nominal berubah dengan kunci sama ditolak 409.",
        },
        scenario_torn_wal: {
          name: "Pemulihan Torn-WAL",
          desc: "Memotong frame akhir yang tak utuh, memulihkan log, dan mencocokkan SHA-256.",
        },
        scenario_tamper_flip: {
          name: "Manipulasi 1-Byte WAL",
          desc: "Merusak 1 bit di frame historis #3; alarm rantai CRC32C & SHA-256 langsung aktif.",
        },
      },
      idlePrompt: "Pilih perintah uji di atas untuk melihat bukti resi deterministik secara langsung.",
      idleHintPrefix: "Tekan",
      idleHintSuffix: "untuk navigasi cepat",
      accountsTitle: "Akun Multi-Mata Uang Langsung",
      accountsMeta: (shown, bytes) => `${shown} tampil · ${bytes} B WAL`,
      filterAll: "SEMUA",
      accountHeaders: {
        account: "Akun",
        ccy: "MTU",
        posted: "Posted",
        pendingOut: "Pending Out",
        available: "Tersedia",
      },
      pendingTitle: (n) => `Two-Phase Pending Hold Aktif (${n})`,
      advanceClock: "Majukan Jam +10m",
      postFull: "Post Penuh",
      voidHold: "Void",
      consoleTitle: "Konsol Transfer Manual",
      consoleSub: "Kirim transfer satu-fase atau two-phase hold dengan kunci idempotency.",
      presetsLabel: "Preset:",
      presetAliceBob: "Alice → Bob $25",
      presetRetry: "Ulangi Kunci Sama",
      modeSingle: "Post Satu-Fase",
      modePending: "Two-Phase Hold",
      labelCurrency: "Mata Uang",
      labelAmount: "Nominal",
      labelDebit: "Debit (Dari)",
      labelCredit: "Kredit (Ke)",
      labelIdem: "Kunci Idempotency (opsional)",
      labelTtl: "TTL (detik)",
      labelMemo: "Catatan",
      submitSingle: "Eksekusi Transfer",
      submitPending: "Tahan Dana (Hold)",
      invalidAmountTitle: "Nominal tidak valid",
      invalidAmountDetail: "Masukkan nominal positif hingga 2 angka desimal (contoh: 25.00).",
      receiptReplay: "Replay Idempoten (Saldo Tidak Berubah)",
      receiptPending: "Pending Hold Disimpan",
      receiptPosted: "Transfer Diposting",
      receiptRejected: "Ditolak",
      receiptCommitted: (action) => `Aksi '${action}' berhasil dicatat`,
      receiptFailed: (action) => `Aksi '${action}' ditolak`,
      receiptTxId: "ID TX",
      receiptStatus: "Status",
      journalTitle: "Jurnal Double-Entry Imutabel",
      journalSub: "Koreksi tidak pernah mengubah baris lama — Balik menambahkan entri kompensasi.",
      journalEntries: (n) => `${n} entri`,
      journalHeaders: {
        txLsn: "TX / LSN",
        kind: "Jenis",
        flow: "Aliran",
        amount: "Nominal",
        memo: "Catatan",
        actions: "Aksi",
      },
      actionReverse: "Balik",
      actionInspectWal: "Cek WAL",
    },
    proofs: {
      statusTamper: "ALARM TAMPER",
      statusPass: "TERVERIFIKASI",
      statusRejected: "DITOLAK",
      wasmWall: "Waktu WASM:",
      rawJson: "JSON Mentah",
      burstCommitted: "Berhasil / Total",
      burstRejectedSuffix: "ditolak",
      burstThroughput: "Throughput WASM",
      burstWorkerNote: "satu thread Web Worker",
      burstDist: "Distribusi",
      burstAccountsNote: "1.000 akun buku besar",
      burstConservation: "Konservasi",
      doubleTitle: (total) =>
        `${total} percobaan tarik $100.00 bersamaan pada satu saldo $100.00`,
      doubleFinalBalance: "Saldo akhir:",
      doubleCommitted: (n) => `${n} berhasil (posted)`,
      doubleRejected: (n) => `${n} ditolak (InsufficientFunds)`,
      doubleViolations: "Pelanggaran saldo negatif: 0",
      twoPhase01: "01 · Hold Disimpan",
      twoPhase01Sub: "Terkunci di debits_pending",
      twoPhase02: "02 · Capture Parsial",
      twoPhase02Sub: "Diposting ke jurnal imutabel",
      twoPhase03: "03 · Sisa Dilepas",
      twoPhase03Sub: "Void + kadaluarsa TTL",
      idemStep1: "Kunci Idempotency Baru",
      idemStep1Status: "DICATAT",
      idemStep2: "Retry Payload Identik",
      idemStep2Replay: "REPLAY IDEMPOTEN",
      idemStep2Checked: "DICEK",
      idemStep3: "Nominal Berubah, Kunci Sama",
      idemStep3Status: "KONFLIK DITOLAK",
      tornBefore: "Ukuran Ekor Rusak",
      tornTruncated: "Byte Dipotong",
      tornTrimmedSuffix: "dibuang",
      tornRecovered: "Frame Dipulihkan",
      tornValidFramesSuffix: "frame valid",
      tornExpectedHash: "SHA-256 Harapan:",
      tornRecoveredHash: "SHA-256 Hasil:",
      tornMatch: "HASH COCOK BIT-EKSAK",
      tornMismatch: "HASH TIDAK COCOK",
      tamperAlarmTitle: (lsn, offset) =>
        `Alarm Tamper Aktif${lsn !== null ? ` pada LSN #${lsn}` : ""}${offset !== null ? ` (offset byte ${offset})` : ""}`,
      tamperOffsetWord: "offset byte",
      tamperDefaultReason: "Ketidakcocokan rantai CRC32C dan SHA-256 terdeteksi",
      inspectCorrupted: "Periksa Byte Rusak",
    },
    xray: {
      pipelineTitle: "X-Ray Pipa Eksekusi",
      pipelineSub:
        "Setiap perubahan state melewati lima gerbang deterministik sebelum dikonfirmasi.",
      lastStageLabel: "Tahap aktif terakhir:",
      badgeAlarm: "Alarm",
      badgeActive: "Aktif",
      moduleLabel: (num) => `Modul (${num})`,
      invariantLabel: "Invarian Dijaga",
      failureLabel: "Perilaku Saat Gagal",
      stages: {
        api: {
          title: "Command API",
          sub: "String i128 tervalidasi",
          invariant:
            "Menolak angka float, nilai nol/negatif, dan tag mata uang cacat sebelum menyentuh state.",
          failure: "Mengembalikan 422 / InvalidAmount langsung tanpa menulis WAL.",
        },
        idempotency: {
          title: "Idempotency",
          sub: "Sidik jari SHA-256",
          invariant:
            "Mengisolasi (tenant_id, idempotency_key) di BTreeMap deterministik berawalan panjang.",
          failure:
            "Payload identik memutar ulang resi 200; payload berbeda ditolak dengan 409 Conflict.",
        },
        concurrency: {
          title: "Konkurensi",
          sub: "Lock urut / Shard aktor",
          invariant:
            "Mengunci akun berurutan min(id) -> max(id) atau menyerialisasi lewat shard penulis tunggal.",
          failure:
            "Menghilangkan deadlock AB/BA; satu akun panas tetap terantre pada trafik Zipf.",
        },
        core: {
          title: "Double-Entry",
          sub: "sum(D) == sum(C)",
          invariant:
            "Memakai aritmatika i128 terperiksa pada 4 ember pending/posted eksplisit dan posting imutabel.",
          failure:
            "Fail-closed dengan InsufficientFunds atau ArithmeticOverflow; koreksi lewat entri baru.",
        },
        wal: {
          title: "Binary WAL",
          sub: "CRC32C + SHA-256",
          invariant:
            "Menulis frame audit SCWL atau batch biner SCFB 48-byte little-endian dengan satu sync_data().",
          failure:
            "Ekor terpotong EOF dibersihkan aman; ubahan 1-bit tengah log menghentikan pemulihan.",
        },
      },
      walTitle: "Inspektor Frame Binary WAL Langsung",
      walSub:
        "Klik segmen mana pun pada peta byte untuk memeriksa offset, panjang, dan byte hex little-endian.",
      readBtn: "Baca",
      emptyFrame: "Pilih frame LSN untuk mendekode amplop binernya.",
      metaMagic: "Magic / Ver",
      metaLsn: "LSN / Flags",
      metaSize: "Ukuran / Offset",
      metaIntegrity: "Integritas",
      integrityOk: "CRC + SHA OK",
      integrityTampered: "DIRUSAK",
      byteMapTitle: "Peta Byte Frame (klik segmen untuk sorot)",
      clearFilter: (seg) => `Hapus filter (${seg})`,
      byteMapIdle: "Arahkan atau klik segmen peta byte untuk melihat perannya di amplop SCWL.",
      tableHeaders: {
        field: "Kolom",
        offset: "Offset",
        len: "Pjg",
        rawHex: "Byte Hex Mentah",
      },
      decodedTitle: (lsn) => `Payload Kanonik Terdekode · LSN #${lsn}`,
      copy: "Salin",
      copied: "Disalin",
      segments: {
        MAGIC: "Sentinel ASCII 4-byte 'SCWL' (53 43 57 4c) penanda awal frame.",
        VERSION: "Penanda versi format 2-byte little-endian.",
        FLAGS: "Bitflag catatan 2-byte (perintah, checkpoint, atau penanda).",
        LSN: "Log Sequence Number 8-byte yang selalu naik monoton.",
        PAYLOAD_LEN: "Panjang unsigned 4-byte dari byte payload kanonik.",
        PREV_HASH: "Digest SHA-256 32-byte yang menaut ke LSN-1 (rantai anti-tamper).",
        FRAME_HASH: "Digest SHA-256 32-byte pengunci header + prev hash + payload.",
        PAYLOAD: "Payload perintah JSON kanonik UTF-8 (nominal i128 disimpan sebagai string).",
        CRC32C: "Checksum Castagnoli 4-byte yang melindungi seluruh amplop frame.",
      },
      serverTitle: "Antarmuka Produksi 3-Lapis (settlecore-server)",
      serverSub:
        "Ergonomi eksternal, throughput jalur panas, dan distribusi baca real-time dipisah tegas. Redis hanya berada di tepi (rate limit, cache, fan-out Streams) — tidak pernah menjadi sumber kebenaran saldo.",
      layers: {
        l1Title: "Lapis 1 · Tepi Eksternal",
        l1Detail:
          "POST /v1/transfers dengan Idempotency-Key (201 Created, 200 Replay, 409 Conflict, 422 Rejected), hold, void, reversal, dan baca akun.",
        l2Title: "Lapis 2 · Jalur Panas Inti",
        l2Detail:
          "RPC TransferBatch memadatkan 256+ transfer ke satu frame ter-multiplex langsung menuju SCFB Fixed Binary Batch WAL 48-byte.",
        l3Title: "Lapis 3 · Push Baca-Saja",
        l3Detail:
          "GET /v1/events dan gRPC WatchEvents menyiarkan entri ter-commit via tokio::sync::broadcast terbatas tanpa memblokir debit/kredit.",
      },
      snippetTabs: {
        start: "Jalankan Server",
        rest: "REST cURL",
        sse: "Stream SSE",
      },
      concurrencyTitle: "Tradeoff Strategi Konkurensi",
      concurrencySub:
        "Perbandingan tiga mesin eksekusi in-memory yang diukur pada kontensi Zipf 80/20 identik.",
      concurrencyHeaders: {
        strategy: "Strategi",
        locking: "Model Kunci",
        zipfTps: "TPS Zipf",
        strength: "Keunggulan",
        tradeoff: "Kompromi",
      },
      concurrencyRows: {
        mutex: {
          locking: "Kunci tunggal",
          strength: "Serialisasi sangat sederhana dan snapshot atomik mudah dibuat.",
          tradeoff: "Semua core tertahan di satu mutex; cache-line bouncing menaikkan p99.",
        },
        ordered: {
          locking: "min(id) → max(id)",
          strength: "Urutan total bebas deadlock dengan indeks array tanpa alokasi.",
          tradeoff: "Trafik Zipf berat ke satu merchant tetap menyerialisasi baris tersebut.",
        },
        actor: {
          locking: "6 aktor shard",
          strength: "Tanpa shared mutable memory; alami untuk skala multi-node.",
          tradeoff: "2PC lintas shard 1-op sinkron menambah 3 hop channel di satu mesin.",
        },
      },
    },
    benchmarks: {
      peakMem: "Puncak In-Memory · Ordered Locks",
      peakDisk: "Puncak Tahan Disk · SCFB 48B",
      peakNet: "Puncak Jaringan + Disk · gRPC",
      vsSqliteFull: "vs SQLite FULL",
      batchP99Prefix: "p99 batch",
      rpcP99Prefix: "p99 RPC",
      rpcSubSuffix: "HTTP/2 Protobuf + fsync",
      matrixTitle: "Matriks Benchmark Native 9-Konfigurasi",
      matrixSubPrefix: "Diukur dengan",
      matrixSubMid: "dan",
      matrixSubOn: "pada",
      uniformLabel: "Uniform (1rb akun)",
      zipfLabel: "Zipf 80/20 Akun Panas",
      logLabel: "Log10",
      linearLabel: "Linear",
      filters: {
        all: "Semua Lapis",
        memory: "In-Memory",
        disk: "Disk fsync",
        network: "Jaringan",
      },
      legendMem: "RAM",
      legendDisk: "Disk fsync",
      legendNet: "Loopback HTTP/gRPC",
      headers: {
        engine: "Mesin",
        tps: "TPS",
        p50: "p50",
        p99: "p99",
        p999: "p99.9",
        vsSqlite: "vs SQLite",
        check: "Cek",
      },
      footnote:
        "Latensi batch/RPC melaporkan durasi penuh 256 transfer commit atau round-trip RPC HTTP/2. Seluruh 18/18 pengujian memverifikasi conservation_ok: true.",
      physicsTitle: "Fisika Durabilitas fsync",
      physicsBody: {
        p1: "Satu penghalang NVMe",
        p2: "di laptop ini memakan ~0,9 ms, membatasi commit tahan-disk single-thread di sekitar ~1.020 TPS terlepas dari kecepatan CPU. Mengamortisasi penghalang tersebut lewat JSON",
        p3: "mengangkat throughput ke",
        p4: ", dan beralih ke",
        p5: "48-byte (256 transfer per flush) mencapai",
        p6: "(durabel sebelum ACK). Loopback",
        p7: "menjaga",
        p8: "dengan disk fsync, sementara REST HTTP/JSON 1-tx berjalan di ~6,1K–6,3K TPS (in-memory, tanpa fsync per tx).",
      },
      hardwareTitle: "Perangkat Keras & Reproduksi",
      hardwareThreads: "Thread / RAM",
      hardwareOs: "OS / Kompiler",
      copy: "Salin",
      copied: "Disalin",
    },
    rigor: {
      matrixTitle: "Matriks Pembuktian Kebenaran",
      matrixHeaders: {
        layer: "Lapisan",
        scope: "Cakupan Verifikasi",
        status: "Status",
      },
      proofRows: [
        ["Keamanan memori", "#![forbid(unsafe_code)] di crate core, wal, dan engine", "LULUS"],
        ["Lint statis", "cargo clippy --workspace --all-targets -- -D warnings", "0 peringatan"],
        [
          "Pengujian properti",
          "proptest: 256 urutan perintah acak multi-langkah (transfer, hold, void, expiry, reversal, replay)",
          "LULUS",
        ],
        [
          "Injeksi kesalahan",
          "overflow i128::MAX, akun beku, beda mata uang, double-spend 100x, double-reversal, idempotency 409",
          "5/5 LULUS",
        ],
        [
          "Crash & tamper",
          "SCWL JSON + SCFB batch WAL 48-byte pemotongan EOF, balik 1-bit tengah log, replay snapshot",
          "5/5 LULUS",
        ],
        [
          "Konkurensi",
          "Mutex multi-thread, Ordered Locks (AB/BA), Aktor 6-shard (80% Zipf), WAL Group Commit, replay BatchWal 10rb",
          "5/5 LULUS",
        ],
        [
          "E2E Jaringan",
          "settlecore-server REST (201/200/409 Idempotency-Key), SSE /v1/events, gRPC Protobuf TransferBatch (256 tx)",
          "LULUS",
        ],
        [
          "Kontrak WASM",
          "Semua aksi & skenario JSON terverifikasi via cargo test -p settlecore-wasm (release build)",
          "LULUS",
        ],
      ],
      reviewTitle: "Log Review Rekayasa Berbantuan AI",
      reviewSub:
        "Cacat nyata dan kompromi performa yang tertangkap di bawah kendali arsitektur manusia melalui ketatnya kompiler, uji kesalahan, dan profiling.",
      categoryLabels: {
        All: "Semua",
        Correctness: "Kebenaran",
        Durability: "Durabilitas",
        Performance: "Performa",
        "WASM/Boundary": "WASM/Batas",
      },
      fieldDraft: "Draf Awal",
      fieldDefect: "Cacat / Realita Tertangkap",
      fieldFix: "Perbaikan & Bukti Terverifikasi",
      adrTitle: "Architecture Decision Records (ADR)",
      adrListAria: "Daftar ADR",
      adrStatusAccepted: "Disetujui",
      adrContext: "Konteks",
      adrDecision: "Keputusan",
      adrConsequences: "Konsekuensi",
    },
  },
};
