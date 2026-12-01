import { useCallback, useEffect, useRef, useState } from "react";

import {
  type ClientAction, type ErrorMsg, type GameState, type Legal, PROTOCOL_VERSION,
  type RoomInfo, type ServerMsg, type UpdateMsg,
} from "./protocol";

export interface JoinOptions {
  roomId: string;
  playerId: string;
  name?: string;
  starter?: "druid" | "warrior";
  deckCode?: string;
}

export type Status = "idle" | "connecting" | "open" | "reconnecting" | "closed";

export interface SocketHandlers {
  /** Called for every accepted update, in order, with its events. */
  onUpdate?: (u: UpdateMsg) => void;
  /** Called for full snapshots (join, reconnect, sequence gap): drop animations. */
  onSnapshot?: (state: GameState, legal: Legal) => void;
}

export function useGameSocket(handlers: SocketHandlers = {}) {
  const [status, setStatus] = useState<Status>("idle");
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [serverState, setServerState] = useState<GameState | null>(null);
  const [legal, setLegal] = useState<Legal | null>(null);
  const [error, setError] = useState<ErrorMsg | null>(null);

  const ws = useRef<WebSocket | null>(null);
  const opts = useRef<JoinOptions | null>(null);
  const seq = useRef(-1);
  const retry = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const wantOpen = useRef(false);
  const handlerRef = useRef(handlers);
  handlerRef.current = handlers;

  const raw = useCallback((obj: Record<string, unknown>) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ v: PROTOCOL_VERSION, ...obj }));
    }
  }, []);

  const handle = useCallback((msg: ServerMsg) => {
    switch (msg.type) {
      case "room":
        setRoom(msg);
        break;
      case "snapshot":
        seq.current = msg.seq;
        setServerState(msg.state);
        setLegal(msg.legal);
        handlerRef.current.onSnapshot?.(msg.state, msg.legal);
        break;
      case "update":
        if (msg.seq !== seq.current + 1 && seq.current >= 0) {
          raw({ type: "snapshot" }); // gap: resync instead of animating stale events
          return;
        }
        seq.current = msg.seq;
        setServerState(msg.state);
        setLegal(msg.legal);
        handlerRef.current.onUpdate?.(msg);
        break;
      case "error":
        setError(msg);
        break;
    }
  }, [raw]);

  const open = useCallback(() => {
    const o = opts.current;
    if (!o) return;
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const sock = new WebSocket(
      `${scheme}://${location.host}/ws/${encodeURIComponent(o.roomId)}/${encodeURIComponent(o.playerId)}`,
    );
    ws.current = sock;
    sock.onopen = () => {
      retry.current = 0;
      setStatus("open");
      raw({ type: "join", name: o.name, starter: o.starter, deck_code: o.deckCode });
    };
    sock.onmessage = (e) => {
      try {
        handle(JSON.parse(e.data) as ServerMsg);
      } catch {
        /* ignore malformed frames */
      }
    };
    sock.onclose = () => {
      if (ws.current !== sock) return;
      if (!wantOpen.current) {
        setStatus("closed");
        return;
      }
      setStatus("reconnecting");
      const delay = Math.min(1000 * 2 ** retry.current++, 10000);
      timer.current = setTimeout(open, delay);
    };
  }, [handle, raw]);

  const connect = useCallback((o: JoinOptions) => {
    opts.current = o;
    wantOpen.current = true;
    seq.current = -1;
    setError(null);
    setStatus("connecting");
    open();
  }, [open]);

  const disconnect = useCallback(() => {
    wantOpen.current = false;
    clearTimeout(timer.current);
    ws.current?.close();
    ws.current = null;
    setStatus("closed");
    setServerState(null);
    setLegal(null);
    setRoom(null);
  }, []);

  useEffect(() => () => {
    wantOpen.current = false;
    clearTimeout(timer.current);
    ws.current?.close();
  }, []);

  const send = useCallback((action: ClientAction) => {
    setError(null);
    raw({ ...action, request_id: crypto.randomUUID() });
  }, [raw]);

  return { status, room, serverState, legal, error, clearError: () => setError(null),
           connect, disconnect, send };
}
