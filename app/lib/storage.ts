import Redis from "ioredis";
import type { RoomState } from "./game-store";

export interface RoomStorage {
  get(code: string): Promise<RoomState | null>;
  setIfAbsent(room: RoomState): Promise<boolean>;
  set(room: RoomState): Promise<void>;
  delete(code: string): Promise<void>;
}

const ROOM_TTL_SECONDS = 60 * 60 * 2;
const roomKey = (code: string) => `room:${code}`;

class MemoryStorage implements RoomStorage {
  private rooms: Map<string, RoomState>;
  constructor(existing?: Map<string, RoomState>) {
    this.rooms = existing ?? new Map();
  }
  async get(code: string) {
    return this.rooms.get(code) ?? null;
  }
  async setIfAbsent(room: RoomState) {
    if (this.rooms.has(room.code)) return false;
    this.rooms.set(room.code, room);
    return true;
  }
  async set(room: RoomState) {
    this.rooms.set(room.code, room);
  }
  async delete(code: string) {
    this.rooms.delete(code);
  }
}

class RedisStorage implements RoomStorage {
  constructor(private client: Redis) {}
  async get(code: string) {
    const raw = await this.client.get(roomKey(code));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as RoomState;
    } catch {
      return null;
    }
  }
  async setIfAbsent(room: RoomState) {
    const result = await this.client.set(
      roomKey(room.code),
      JSON.stringify(room),
      "EX",
      ROOM_TTL_SECONDS,
      "NX",
    );
    return result === "OK";
  }
  async set(room: RoomState) {
    await this.client.set(
      roomKey(room.code),
      JSON.stringify(room),
      "EX",
      ROOM_TTL_SECONDS,
    );
  }
  async delete(code: string) {
    await this.client.del(roomKey(code));
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __quizStorage: RoomStorage | undefined;
  // eslint-disable-next-line no-var
  var __quizRedis: Redis | undefined;
  // eslint-disable-next-line no-var
  var __quizMemoryRooms: Map<string, RoomState> | undefined;
}

function resolveRedisUrl(): string | null {
  const raw =
    process.env.REDIS_URL ??
    process.env.UPSTASH_REDIS_URL ??
    process.env.KV_URL;
  if (!raw) return null;
  if (!raw.startsWith("redis://") && !raw.startsWith("rediss://")) return null;
  return raw;
}

function getRedisClient(): Redis | null {
  if (globalThis.__quizRedis) return globalThis.__quizRedis;
  const url = resolveRedisUrl();
  if (!url) return null;
  const client = new Redis(url, {
    maxRetriesPerRequest: 3,
    lazyConnect: false,
  });
  client.on("error", (err: Error) => {
    console.error("[redis] error:", err.message);
  });
  globalThis.__quizRedis = client;
  return client;
}

export function getStorage(): RoomStorage {
  if (globalThis.__quizStorage) return globalThis.__quizStorage;
  const client = getRedisClient();
  if (client) {
    globalThis.__quizStorage = new RedisStorage(client);
  } else {
    globalThis.__quizMemoryRooms ??= new Map();
    globalThis.__quizStorage = new MemoryStorage(globalThis.__quizMemoryRooms);
  }
  return globalThis.__quizStorage;
}
