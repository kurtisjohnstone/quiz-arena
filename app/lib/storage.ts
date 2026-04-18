import { Redis } from "@upstash/redis";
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

function redisCreds() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.KV_REST_API_URL ??
    process.env.REDIS_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.KV_REST_API_TOKEN ??
    process.env.REDIS_TOKEN;
  return url && token ? { url, token } : null;
}

class RedisStorage implements RoomStorage {
  private redis: Redis;
  constructor(creds: { url: string; token: string }) {
    this.redis = new Redis(creds);
  }
  async get(code: string) {
    const data = await this.redis.get<RoomState>(roomKey(code));
    return data ?? null;
  }
  async setIfAbsent(room: RoomState) {
    const result = await this.redis.set(roomKey(room.code), room, {
      nx: true,
      ex: ROOM_TTL_SECONDS,
    });
    return result === "OK";
  }
  async set(room: RoomState) {
    await this.redis.set(roomKey(room.code), room, { ex: ROOM_TTL_SECONDS });
  }
  async delete(code: string) {
    await this.redis.del(roomKey(code));
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __quizStorage: RoomStorage | undefined;
  // eslint-disable-next-line no-var
  var __quizMemoryRooms: Map<string, RoomState> | undefined;
}

export function getStorage(): RoomStorage {
  if (globalThis.__quizStorage) return globalThis.__quizStorage;
  const creds = redisCreds();
  if (creds) {
    globalThis.__quizStorage = new RedisStorage(creds);
  } else {
    globalThis.__quizMemoryRooms ??= new Map();
    globalThis.__quizStorage = new MemoryStorage(globalThis.__quizMemoryRooms);
  }
  return globalThis.__quizStorage;
}
