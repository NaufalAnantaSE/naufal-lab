import type { WasmEnvelope } from "./types";

interface PendingCall {
  resolve: (value: WasmEnvelope<Record<string, unknown>>) => void;
  reject: (err: Error) => void;
}

export class SettleCoreClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, PendingCall>();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker("/workers/settlecore.worker.js");
    worker.onmessage = (event: MessageEvent) => {
      const { id, ok, data, elapsedMs, error } = event.data as {
        id: number;
        ok: boolean;
        data?: Omit<WasmEnvelope<Record<string, unknown>>, "elapsedMs">;
        elapsedMs?: number;
        error?: string;
      };
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      if (!ok || !data) {
        entry.reject(new Error(error || "WASM worker call failed"));
        return;
      }
      entry.resolve({
        ...data,
        elapsedMs: elapsedMs ?? 0,
      });
    };
    worker.onerror = (evt) => {
      const err = new Error(evt.message || "WASM worker crashed");
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }

  async call<T = Record<string, unknown>>(
    action: string,
    payload: Record<string, unknown> = {}
  ): Promise<WasmEnvelope<T>> {
    const worker = this.ensureWorker();
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: WasmEnvelope<Record<string, unknown>>) => void,
        reject,
      });
      worker.postMessage({ id, action, payload });
    });
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}

export function formatMinor(minorStr: string, currency: "USD" | "IDR" | "EUR"): string {
  let neg = false;
  let s = minorStr.trim();
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  }
  const padded = s.padStart(3, "0");
  const intPart = padded.slice(0, -2);
  const fracPart = padded.slice(-2);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const prefix = currency === "USD" ? "$" : currency === "EUR" ? "€" : "Rp ";
  return `${neg ? "-" : ""}${prefix}${grouped}.${fracPart}`;
}
