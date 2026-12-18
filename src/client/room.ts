import { requestId } from "./id.ts";
import type { AccessRole, CommandPayload, RoomView } from "../domain/types.ts";
import type { ApiError, ClientMessage, ServerMessage, Setup } from "../shared/protocol.ts";

export class RequestError extends Error {
  readonly detail: ApiError;
  constructor(detail: ApiError) { super(detail.message); this.detail = detail; }
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const body = await response.json();
  if (!response.ok || body.error) throw new RequestError(body.error ?? { code: "HTTP_ERROR", message: "Request failed", issues: [] });
  return body as T;
}
export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "closed";
type Pending = { message: ClientMessage; resolve: () => void; reject: (error: Error) => void; timeout: ReturnType<typeof setTimeout> };

export class RoomConnection {
  private socket: WebSocket | null = null;
  private stopped = false;
  private retries = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pending = new Map<string, Pending>();
  state: RoomView | null = null;
  role: AccessRole | null = null;
  private roomId: string;
  private token: string;
  private onState: (state: RoomView, role: AccessRole) => void;
  private onStatus: (status: ConnectionStatus) => void;
  private onError: (error: ApiError) => void;
  constructor(roomId: string, token: string, onState: (state: RoomView, role: AccessRole) => void, onStatus: (status: ConnectionStatus) => void, onError: (error: ApiError) => void) {
    this.roomId = roomId; this.token = token; this.onState = onState; this.onStatus = onStatus; this.onError = onError;
  }
  async open(): Promise<void> {
    if (this.stopped) return;
    this.onStatus(this.retries ? "reconnecting" : "connecting");
    try {
      await api(`/api/rooms/${this.roomId}`, { headers: { Authorization: `Bearer ${this.token}` } });
    } catch (error) {
      if (this.stopped) return;
      if (error instanceof RequestError && ["UNAUTHORIZED", "NOT_FOUND"].includes(error.detail.code)) {
        this.onError(error.detail); this.onStatus("closed"); return;
      }
      this.retries++; this.onStatus("reconnecting");
      this.reconnectTimer = setTimeout(() => void this.open(), 5000); return;
    }
    if (this.stopped) return;
    const url = new URL(`/api/rooms/${this.roomId}/ws`, location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url, ["idv-draft-v1", `token.${this.token}`]);
    this.socket = socket;
    socket.onmessage = event => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === "state") {
        const wasReconnecting = this.retries > 0;
        this.retries = 0;
        this.state = message.state; this.role = message.role;
        this.onState(message.state, message.role); this.onStatus("connected");
        if (wasReconnecting) for (const pending of this.pending.values()) socket.send(JSON.stringify(pending.message));
      } else if (message.type === "ack") {
        const item = this.pending.get(message.requestId);
        if (item) { clearTimeout(item.timeout); item.resolve(); this.pending.delete(message.requestId); }
      } else {
        const item = message.requestId ? this.pending.get(message.requestId) : undefined;
        if (item && message.requestId) { clearTimeout(item.timeout); item.reject(new RequestError(message.error)); this.pending.delete(message.requestId); }
        this.onError(message.error);
        if (["STALE_REVISION", "MATCH_CHANGED"].includes(message.error.code) && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "sync" }));
      }
    };
    socket.onclose = () => {
      if (this.stopped) return;
      this.retries++;
      this.onStatus("reconnecting");
      this.reconnectTimer = setTimeout(() => this.open(), Math.min(5000, 500 * 2 ** Math.min(this.retries, 4)));
    };
  }
  private send(message: ClientMessage & { requestId: string }): Promise<void> {
    if (this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Connection is not ready"));
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { this.pending.delete(message.requestId); reject(new Error("No acknowledgement. Reconnect and check the latest state.")); }, 20_000);
      this.pending.set(message.requestId, { message, resolve, reject, timeout });
      this.socket!.send(JSON.stringify(message));
    });
  }
  command(payload: CommandPayload): Promise<void> {
    if (!this.state) return Promise.reject(new Error("State is not ready"));
    return this.send({ type: "command", requestId: requestId(), matchId: this.state.match.id, command: { ...payload, expectedRevision: this.state.match.revision } });
  }
  newMatch(setup: Setup, reason: string): Promise<void> {
    if (!this.state) return Promise.reject(new Error("State is not ready"));
    return this.send({ type: "new_match", requestId: requestId(), matchId: this.state.match.id, expectedRevision: this.state.match.revision, setup, reason });
  }
  close(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.socket?.close();
    for (const pending of this.pending.values()) { clearTimeout(pending.timeout); pending.reject(new Error("Connection closed")); }
    this.pending.clear(); this.onStatus("closed");
  }
}
