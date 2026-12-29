/**
 * Chrome DevTools Protocol bridge over WebSocket.
 *
 * Unit tests inject a pure text transport via createCdpSession / createCdpBridge.
 * Production uses connectCdp(port) against Chrome's /json/version endpoint.
 */

import type WebSocket from "ws";
import { makeEgoError } from "./errors.js";

let wsModule: Promise<typeof import("ws")> | undefined;

/** Start loading `ws` (~20ms of CJS) ahead of connectCdp, e.g. while Chrome boots. */
export function preloadWs(): Promise<typeof import("ws")> {
  if (!wsModule) {
    wsModule = import("ws");
    wsModule.catch(() => {});
  }
  return wsModule;
}

const DEFAULT_TIMEOUT_MS = 15_000;

export type CdpPageTarget = {
  targetId: string;
  title: string;
  url: string;
  type: string;
};

export type CdpBridge = {
  send(method: string, params?: object, sessionId?: string): Promise<any>;
  sendRaw(payload: object): void;
  /**
   * Every successfully parsed incoming CDP message (responses + events).
   * Used by the daemon to forward raw messages to CLI `onCDPMessage`.
   */
  onMessage(handler: (msg: any) => void): () => void;
  /** Transport still open (real WebSocket bridges only). */
  isOpen?(): boolean;
  close(): Promise<void>;
  listPageTargets(): Promise<CdpPageTarget[]>;
  createTarget(url: string): Promise<string>;
  attach(targetId: string): Promise<string>;
};

export type CdpTransport = {
  send(text: string): void;
  onMessage(cb: (text: string) => void): void;
};

export type CdpSessionOptions = {
  /** Request timeout in ms (default 15_000). Injectable for unit tests. */
  timeoutMs?: number;
};

export type CdpSession = {
  send(method: string, params?: object, sessionId?: string): Promise<any>;
  sendRaw(payload: object): void;
  onEvent(handler: (msg: any) => void): () => void;
  /** All parsed incoming messages (id responses and events). */
  onMessage(handler: (msg: any) => void): () => void;
  handleIncoming(text: string): void;
  /** Reject all pending requests (e.g. on close / transport drop). */
  dispose(reason?: Error): void;
};

type Pending = {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  method: string;
};

/**
 * Pure request/response CDP session over an injectable text transport.
 * Registers itself on transport.onMessage at construction.
 */
export function createCdpSession(
  transport: CdpTransport,
  options: CdpSessionOptions = {},
): CdpSession {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let nextId = 1;
  const pending = new Map<number, Pending>();
  const eventHandlers = new Set<(msg: any) => void>();
  const messageHandlers = new Set<(msg: any) => void>();
  let disposed = false;

  function handleIncoming(text: string): void {
    let msg: any;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    for (const handler of messageHandlers) {
      try {
        handler(msg);
      } catch {
        // Listener errors must not break the session
      }
    }

    if (msg && msg.id != null && pending.has(msg.id)) {
      const entry = pending.get(msg.id)!;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        const detail =
          typeof msg.error === "object" && msg.error?.message
            ? String(msg.error.message)
            : JSON.stringify(msg.error);
        entry.reject(
          makeEgoError(
            "EGO_CDP_SEND_FAILED",
            `CDP error for ${entry.method}: ${detail}`,
          ),
        );
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    // Events: messages with a method and no correlated pending id
    if (msg && typeof msg.method === "string") {
      for (const handler of eventHandlers) {
        try {
          handler(msg);
        } catch {
          // Listener errors must not break the session
        }
      }
    }
  }

  transport.onMessage(handleIncoming);

  function send(
    method: string,
    params?: object,
    sessionId?: string,
  ): Promise<any> {
    if (disposed) {
      return Promise.reject(
        makeEgoError("EGO_CDP_CHANNEL_UNAVAILABLE", "CDP session is closed"),
      );
    }
    const id = nextId++;
    const payload: Record<string, unknown> = { id, method };
    if (params !== undefined) payload.params = params;
    if (sessionId !== undefined) payload.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          makeEgoError(
            "EGO_CDP_SEND_FAILED",
            `CDP timeout after ${timeoutMs}ms: ${method}`,
          ),
        );
      }, timeoutMs);

      pending.set(id, { resolve, reject, timer, method });

      try {
        transport.send(JSON.stringify(payload));
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(
          makeEgoError(
            "EGO_CDP_SEND_FAILED",
            `CDP send failed for ${method}: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
      }
    });
  }

  function sendRaw(payload: object): void {
    if (disposed) {
      throw makeEgoError(
        "EGO_CDP_CHANNEL_UNAVAILABLE",
        "CDP session is closed",
      );
    }
    try {
      transport.send(JSON.stringify(payload));
    } catch (err) {
      throw makeEgoError(
        "EGO_CDP_SEND_FAILED",
        `CDP sendRaw failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  function onEvent(handler: (msg: any) => void): () => void {
    eventHandlers.add(handler);
    return () => {
      eventHandlers.delete(handler);
    };
  }

  function onMessage(handler: (msg: any) => void): () => void {
    messageHandlers.add(handler);
    return () => {
      messageHandlers.delete(handler);
    };
  }

  function dispose(reason?: Error): void {
    if (disposed) return;
    disposed = true;
    const err =
      reason ??
      makeEgoError("EGO_CDP_CHANNEL_UNAVAILABLE", "CDP session disposed");
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    pending.clear();
    eventHandlers.clear();
    messageHandlers.clear();
  }

  return { send, sendRaw, onEvent, onMessage, handleIncoming, dispose };
}

export type CdpBridgeOptions = CdpSessionOptions & {
  /** Called by bridge.close(); defaults to session.dispose only. */
  onClose?: () => void | Promise<void>;
};

/**
 * Build a full CdpBridge on top of an injectable transport (for unit tests).
 */
export function createCdpBridge(
  transport: CdpTransport,
  options: CdpBridgeOptions = {},
): CdpBridge {
  const session = createCdpSession(transport, options);
  return wrapSessionAsBridge(session, options.onClose);
}

function wrapSessionAsBridge(
  session: CdpSession,
  onClose?: () => void | Promise<void>,
): CdpBridge {
  return {
    send: (method, params, sessionId) =>
      session.send(method, params, sessionId),
    sendRaw: (payload) => session.sendRaw(payload),
    onMessage: (handler) => session.onMessage(handler),
    async close() {
      session.dispose(
        makeEgoError("EGO_CDP_CHANNEL_UNAVAILABLE", "CDP bridge closed"),
      );
      if (onClose) await onClose();
    },
    async listPageTargets() {
      const result = await session.send("Target.getTargets");
      const infos = (result?.targetInfos ?? []) as Array<{
        targetId?: string;
        title?: string;
        url?: string;
        type?: string;
      }>;
      return infos
        .filter((t) => t.type === "page")
        .map((t) => ({
          targetId: String(t.targetId ?? ""),
          title: String(t.title ?? ""),
          url: String(t.url ?? ""),
          type: String(t.type ?? "page"),
        }));
    },
    async createTarget(url: string) {
      const result = await session.send("Target.createTarget", { url });
      if (!result?.targetId) {
        throw makeEgoError(
          "EGO_CDP_SEND_FAILED",
          "Target.createTarget returned no targetId",
        );
      }
      return String(result.targetId);
    },
    async attach(targetId: string) {
      const result = await session.send("Target.attachToTarget", {
        targetId,
        flatten: true,
      });
      if (!result?.sessionId) {
        throw makeEgoError(
          "EGO_CDP_SEND_FAILED",
          "Target.attachToTarget returned no sessionId",
        );
      }
      const sessionId = String(result.sessionId);
      // Chrome slows the timers of a tab that is not in front and stops its
      // animation frames, so agents working at once waited for each other.
      // This lasts as long as the session. Not awaited: a tab that refuses it
      // is only slower.
      session
        .send(
          "Emulation.setFocusEmulationEnabled",
          { enabled: true },
          sessionId,
        )
        .catch(() => undefined);
      return sessionId;
    },
  };
}

/**
 * Connect to Chrome CDP on loopback `port`.
 * GET /json/version → webSocketDebuggerUrl → WebSocket (`ws` package).
 * Pass `webSocketDebuggerUrl` when a probe already fetched it (skips a ~10ms
 * Chrome HTTP round-trip on cold start).
 *
 * Not the Node global WebSocket (undici): it always negotiates
 * permessage-deflate with Chrome and drops the connection (close 1006) on
 * replies above ~4MB inflated, e.g. Accessibility.getFullAXTree on a large page.
 */
export async function connectCdp(
  port: number,
  webSocketDebuggerUrl?: string | null,
): Promise<CdpBridge> {
  let wsUrl = webSocketDebuggerUrl;
  if (!wsUrl) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const version = (await res.json()) as { webSocketDebuggerUrl?: string };
      wsUrl = version.webSocketDebuggerUrl;
    } catch (err) {
      throw makeEgoError(
        "EGO_CDP_CHANNEL_UNAVAILABLE",
        `CDP HTTP endpoint unavailable on 127.0.0.1:${port}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (!wsUrl || typeof wsUrl !== "string") {
    throw makeEgoError(
      "EGO_CDP_CHANNEL_UNAVAILABLE",
      `CDP /json/version missing webSocketDebuggerUrl on port ${port}`,
    );
  }

  // Loopback CDP: compression buys nothing and is what breaks big messages.
  const { default: WebSocketClient } = await preloadWs();
  const ws = new WebSocketClient(wsUrl, { perMessageDeflate: false });

  await new Promise<void>((resolve, reject) => {
    const onOpen = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(
        makeEgoError(
          "EGO_CDP_CHANNEL_UNAVAILABLE",
          `WebSocket connection failed to ${wsUrl}`,
        ),
      );
    };
    const cleanup = () => {
      ws.removeEventListener("open", onOpen);
      ws.removeEventListener("error", onError);
    };
    ws.addEventListener("open", onOpen);
    ws.addEventListener("error", onError);
  });

  const messageHandlers = new Set<(text: string) => void>();
  ws.addEventListener("message", (ev) => {
    const data = ev.data;
    const text =
      typeof data === "string"
        ? data
        : data instanceof ArrayBuffer
          ? Buffer.from(data).toString("utf8")
          : Buffer.from(data as Buffer).toString("utf8");
    for (const cb of messageHandlers) cb(text);
  });

  const transport: CdpTransport = {
    send(text: string) {
      if (ws.readyState !== WebSocketClient.OPEN) {
        throw new Error("WebSocket is not open");
      }
      ws.send(text);
    },
    onMessage(cb: (text: string) => void) {
      messageHandlers.add(cb);
    },
  };

  const session = createCdpSession(transport);

  ws.addEventListener("close", () => {
    session.dispose(
      makeEgoError("EGO_CDP_CHANNEL_UNAVAILABLE", "CDP WebSocket closed"),
    );
  });

  const bridge = wrapSessionAsBridge(session, async () => {
    messageHandlers.clear();
    if (
      ws.readyState === WebSocketClient.OPEN ||
      ws.readyState === WebSocketClient.CONNECTING
    ) {
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        ws.addEventListener("close", done, { once: true });
        try {
          ws.close();
        } catch {
          resolve();
          return;
        }
        // Fallback if close never fires
        setTimeout(resolve, 1000);
      });
    }
  });
  bridge.isOpen = () => ws.readyState === WebSocketClient.OPEN;
  return bridge;
}
