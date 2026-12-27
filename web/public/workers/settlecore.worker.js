/* Pure-Rust SettleCore WASM Worker — runs completely off the main UI thread. */
let wasmExports = null;
let readyPromise = null;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function ensureWasm() {
  if (wasmExports) return wasmExports;
  if (readyPromise) return readyPromise;

  readyPromise = (async () => {
    const res = await fetch("/wasm/settlecore_wasm.wasm", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Failed to fetch WASM (${res.status})`);
    }
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    wasmExports = instance.exports;
    return wasmExports;
  })();

  return readyPromise;
}

function callWasm(exports, requestObj) {
  const input = encoder.encode(JSON.stringify(requestObj));
  const inPtr = exports.alloc(input.length);
  if (!inPtr) {
    throw new Error("WASM alloc failed for input buffer");
  }

  let mem = new Uint8Array(exports.memory.buffer);
  mem.set(input, inPtr);

  const t0 = performance.now();
  const packed = exports.dispatch(inPtr, input.length);
  const elapsedMs = performance.now() - t0;

  exports.dealloc(inPtr, input.length);

  const packedBig = typeof packed === "bigint" ? packed : BigInt(packed);
  if (packedBig === 0n) {
    throw new Error("WASM dispatch returned null response pointer");
  }

  const outPtr = Number(packedBig >> 32n);
  const outLen = Number(packedBig & 0xffffffffn);

  // Re-view linear memory in case dispatch grew the heap.
  mem = new Uint8Array(exports.memory.buffer);
  const outBytes = mem.slice(outPtr, outPtr + outLen);
  exports.dealloc(outPtr, outLen);

  const parsed = JSON.parse(decoder.decode(outBytes));
  return { parsed, elapsedMs };
}

self.onmessage = async (event) => {
  const { id, action, payload } = event.data || {};
  try {
    const exports = await ensureWasm();
    const { parsed, elapsedMs } = callWasm(exports, { action, payload: payload || {} });
    self.postMessage({ id, ok: true, data: parsed, elapsedMs });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
