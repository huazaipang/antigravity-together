const LOCAL_WS_RE = /^ws:\/\/(127\.0\.0\.1|localhost):\d+\//;

/**
 * Minimal localhost-only Chrome DevTools Protocol WebSocket client using Node 24 WebSocket.
 */
export class CdpClient {
  /**
   * @param {string} wsUrl
   * @param {{ handshakeTimeout?: number, commandTimeout?: number }} options
   */
  constructor(wsUrl, options = {}) {
    if (!LOCAL_WS_RE.test(wsUrl)) {
      throw new Error("仅允许连接本机 localhost CDP 端点");
    }
    const handshakeTimeout = Number.isFinite(options.handshakeTimeout)
      ? Math.max(20, Math.min(10000, options.handshakeTimeout))
      : 4000;
    this.commandTimeout = Number.isFinite(options.commandTimeout)
      ? Math.max(100, Math.min(30000, options.commandTimeout))
      : 7000;

    this.pending = new Map();
    this.nextId = 0;
    this.closed = false;
    this.socket = new globalThis.WebSocket(wsUrl);

    this.ready = new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.closed = true;
        try {
          this.socket.close();
        } catch {
          // Ignore close error on timed-out handshake.
        }
        reject(new Error("CDP WebSocket handshake timed out"));
      }, handshakeTimeout);

      this.socket.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });

      this.socket.addEventListener("error", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.closed = true;
        reject(new Error("CDP WebSocket connection error"));
      });

      this.socket.addEventListener("close", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error("CDP WebSocket closed during handshake"));
        }
      });
    });

    this.socket.addEventListener("message", (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        const msg = JSON.parse(raw);
        if (msg.id && this.pending.has(msg.id)) {
          const item = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(item.timer);
          if (msg.error) {
            item.reject(new Error(msg.error.message || "CDP command failed"));
          } else {
            item.resolve(msg.result);
          }
        }
      } catch {
        // Ignore malformed frames.
      }
    });

    this.socket.addEventListener("close", () => {
      this.closed = true;
      for (const item of this.pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error("宿主已断开连接"));
      }
      this.pending.clear();
    });

    this.socket.addEventListener("error", () => {
      // Handled via ready/close listeners.
    });
  }

  /**
   * Send a CDP command and await its response.
   * @param {string} method
   * @param {object} params
   */
  async send(method, params = {}) {
    await this.ready;
    if (this.closed) {
      throw new Error("宿主已断开连接");
    }
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`宿主操作超时 (${method})`));
      }, this.commandTimeout);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * Evaluate a JS expression inside the host document.
   * @param {string} expression
   */
  async evaluate(expression) {
    const out = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (out?.exceptionDetails) {
      throw new Error(
        out.exceptionDetails.exception?.description ||
          out.exceptionDetails.text ||
          "宿主执行脚本失败"
      );
    }
    return out?.result?.value;
  }

  close() {
    this.closed = true;
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error("连接已关闭"));
    }
    this.pending.clear();
    try {
      this.socket.close();
    } catch {
      // Ignore close error.
    }
  }
}
