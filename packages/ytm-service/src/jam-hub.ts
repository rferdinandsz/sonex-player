import crypto from 'node:crypto';
import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  enqueueTrack,
  normalizeJamCode,
  type JamChatMessage,
  type JamMember,
  type JamPlaybackState,
  type JamRoomSnapshot,
  type Track,
} from '@player/core';

interface ClientConn {
  id: string;
  name: string;
  ws: WebSocket;
  roomCode: string | null;
}

interface RoomInternal {
  code: string;
  hostId: string;
  clients: Map<string, ClientConn>;
  playback: JamPlaybackState;
  messages: JamChatMessage[];
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createInitialPlayback(): JamPlaybackState {
  return {
    currentTrack: null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    positionSeconds: 0,
    updatedAt: Date.now(),
  };
}

export class JamHub {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly rooms = new Map<string, RoomInternal>();

  attach(server: http.Server): void {
    server.on('upgrade', (req, socket, head) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (reqUrl.pathname !== '/ws/jam') {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.handleConnection(ws);
      });
    });
  }

  getRoomSnapshot(code: string): JamRoomSnapshot | null {
    const room = this.rooms.get(normalizeJamCode(code));
    return room ? this.toSnapshot(room) : null;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private toSnapshot(room: RoomInternal): JamRoomSnapshot {
    const members: JamMember[] = Array.from(room.clients.values()).map((c) => ({
      id: c.id,
      name: c.name,
      isHost: c.id === room.hostId,
    }));
    return {
      code: room.code,
      hostId: room.hostId,
      members,
      playback: room.playback,
      messages: room.messages,
    };
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcastRoom(room: RoomInternal, excludeClientId?: string): void {
    const snapshot = this.toSnapshot(room);
    for (const client of room.clients.values()) {
      if (excludeClientId && client.id === excludeClientId) continue;
      this.send(client.ws, { type: 'room_update', room: snapshot });
    }
  }

  private leaveCurrentRoom(conn: ClientConn): void {
    if (!conn.roomCode) return;
    const room = this.rooms.get(conn.roomCode);
    conn.roomCode = null;
    if (!room) return;

    room.clients.delete(conn.id);
    if (room.clients.size === 0) {
      this.rooms.delete(room.code);
      return;
    }

    if (room.hostId === conn.id) {
      const nextHost = room.clients.values().next().value as ClientConn | undefined;
      if (nextHost) {
        room.hostId = nextHost.id;
      }
    }
    this.broadcastRoom(room);
  }

  private handleConnection(ws: WebSocket): void {
    const conn: ClientConn = {
      id: crypto.randomUUID(),
      name: 'Listener',
      ws,
      roomCode: null,
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type: string;
          name?: string;
          code?: string;
          text?: string;
          playback?: JamPlaybackState;
          track?: Track;
          playNext?: boolean;
        };

        if (msg.type === 'create') {
          this.leaveCurrentRoom(conn);
          conn.name = msg.name?.trim().slice(0, 32) || 'Host';
          const code = this.generateCode();
          const room: RoomInternal = {
            code,
            hostId: conn.id,
            clients: new Map([[conn.id, conn]]),
            playback: msg.playback
              ? { ...msg.playback, updatedAt: Date.now() }
              : createInitialPlayback(),
            messages: [
              {
                id: crypto.randomUUID(),
                senderId: 'system',
                senderName: 'Jam',
                text: `${conn.name} started the Jam room (${code}).`,
                timestamp: Date.now(),
              },
            ],
          };
          this.rooms.set(code, room);
          conn.roomCode = code;
          this.send(ws, {
            type: 'joined',
            clientId: conn.id,
            room: this.toSnapshot(room),
          });
          return;
        }

        if (msg.type === 'join') {
          const code = normalizeJamCode(msg.code ?? '');
          const room = this.rooms.get(code);
          if (!room) {
            this.send(ws, { type: 'error', error: `Jam room "${code}" not found.` });
            return;
          }
          this.leaveCurrentRoom(conn);
          conn.name = msg.name?.trim().slice(0, 32) || 'Listener';
          conn.roomCode = code;
          room.clients.set(conn.id, conn);
          room.messages = [
            ...room.messages.slice(-99),
            {
              id: crypto.randomUUID(),
              senderId: 'system',
              senderName: 'Jam',
              text: `${conn.name} joined the Jam.`,
              timestamp: Date.now(),
            },
          ];
          this.send(ws, {
            type: 'joined',
            clientId: conn.id,
            room: this.toSnapshot(room),
          });
          this.broadcastRoom(room, conn.id);
          return;
        }

        if (msg.type === 'leave') {
          this.leaveCurrentRoom(conn);
          this.send(ws, { type: 'left' });
          return;
        }

        if (!conn.roomCode) return;
        const room = this.rooms.get(conn.roomCode);
        if (!room) return;

        if (msg.type === 'sync_playback' && msg.playback) {
          room.playback = {
            ...msg.playback,
            updatedAt: Date.now(),
          };
          this.broadcastRoom(room, conn.id);
          return;
        }

        if (msg.type === 'enqueue' && msg.track) {
          const nextQueue = enqueueTrack(
            {
              tracks: room.playback.queue,
              currentIndex: room.playback.currentIndex,
              shuffle: false,
              repeat: 'off',
            },
            msg.track,
            Boolean(msg.playNext)
          );
          room.playback = {
            ...room.playback,
            queue: nextQueue.tracks,
            currentIndex: nextQueue.currentIndex,
            updatedAt: Date.now(),
          };
          room.messages = [
            ...room.messages.slice(-99),
            {
              id: crypto.randomUUID(),
              senderId: 'system',
              senderName: 'Jam',
              text: `${conn.name} queued "${msg.track.title}".`,
              timestamp: Date.now(),
            },
          ];
          this.broadcastRoom(room);
          return;
        }

        if (msg.type === 'chat' && msg.text?.trim()) {
          room.messages = [
            ...room.messages.slice(-99),
            {
              id: crypto.randomUUID(),
              senderId: conn.id,
              senderName: conn.name,
              text: msg.text.trim().slice(0, 300),
              timestamp: Date.now(),
            },
          ];
          this.broadcastRoom(room);
        }
      } catch {
        // Ignore malformed WebSocket messages
      }
    });

    ws.on('close', () => {
      this.leaveCurrentRoom(conn);
    });
  }
}
