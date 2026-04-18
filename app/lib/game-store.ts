import { QUESTIONS } from "./questions";

export const TIME_LIMIT = 10;

export type ServerPlayer = {
  id: string;
  name: string;
  score: number;
};

export type GameStage = "lobby" | "playing" | "finished";

export type RoomState = {
  code: string;
  stage: GameStage;
  players: ServerPlayer[];
  hostId: string | null;
  questionIndex: number;
  questionStartedAt: number | null;
  answers: Record<string, number>;
  createdAt: number;
};

type Store = {
  rooms: Map<string, RoomState>;
};

declare global {
  // eslint-disable-next-line no-var
  var __quizStore: Store | undefined;
}

const store: Store = globalThis.__quizStore ?? { rooms: new Map() };
globalThis.__quizStore = store;

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function randomId() {
  return Math.random().toString(36).slice(2, 10);
}

function newRoom(code: string): RoomState {
  return {
    code,
    stage: "lobby",
    players: [],
    hostId: null,
    questionIndex: 0,
    questionStartedAt: null,
    answers: {},
    createdAt: Date.now(),
  };
}

export function isLocked(room: RoomState): boolean {
  if (room.stage !== "playing") return false;
  if (room.questionStartedAt === null) return false;
  const expired = Date.now() - room.questionStartedAt >= TIME_LIMIT * 1000;
  const everyoneAnswered =
    room.players.length > 0 &&
    room.players.every((p) => room.answers[p.id] !== undefined);
  return expired || everyoneAnswered;
}

export function getRoom(code: string): RoomState | null {
  return store.rooms.get(code.toUpperCase()) ?? null;
}

export function createRoom(hostName: string): { code: string; playerId: string } | { error: string } {
  const name = hostName.trim().slice(0, 20);
  if (!name) return { error: "Nickname required" };

  let code = makeCode();
  while (store.rooms.has(code)) code = makeCode();

  const room = newRoom(code);
  const playerId = randomId();
  room.players.push({ id: playerId, name, score: 0 });
  room.hostId = playerId;
  store.rooms.set(code, room);
  return { code, playerId };
}

export function joinRoom(code: string, name: string): { playerId: string } | { error: string } {
  const room = getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.stage !== "lobby") return { error: "Game already in progress" };

  const trimmed = name.trim().slice(0, 20);
  if (!trimmed) return { error: "Nickname required" };
  if (room.players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
    return { error: "Nickname taken" };
  }

  const playerId = randomId();
  room.players.push({ id: playerId, name: trimmed, score: 0 });
  if (!room.hostId) room.hostId = playerId;
  return { playerId };
}

export function leaveRoom(code: string, playerId: string) {
  const room = getRoom(code);
  if (!room) return;
  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.hostId === playerId) {
    room.hostId = room.players[0]?.id ?? null;
  }
  if (room.players.length === 0) {
    store.rooms.delete(room.code);
  }
}

export function startGame(code: string, playerId: string): { error?: string } {
  const room = getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host can start" };
  if (room.players.length === 0) return { error: "No players" };
  room.stage = "playing";
  room.questionIndex = 0;
  room.questionStartedAt = Date.now();
  room.answers = {};
  room.players = room.players.map((p) => ({ ...p, score: 0 }));
  return {};
}

export function submitAnswer(
  code: string,
  playerId: string,
  questionIndex: number,
  answer: number,
): { error?: string } {
  const room = getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.stage !== "playing") return { error: "Not playing" };
  if (room.questionIndex !== questionIndex) return { error: "Question mismatch" };
  if (isLocked(room)) return { error: "Question locked" };
  if (room.answers[playerId] !== undefined) return { error: "Already answered" };
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { error: "Not a player" };
  const q = QUESTIONS[questionIndex];
  room.answers[playerId] = answer;
  if (answer === q.correctIndex) {
    player.score += 1;
  }
  return {};
}

export function nextQuestion(code: string, playerId: string): { error?: string } {
  const room = getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host can advance" };
  if (room.stage !== "playing") return { error: "Not playing" };
  const nextIdx = room.questionIndex + 1;
  if (nextIdx >= QUESTIONS.length) {
    room.stage = "finished";
    room.questionStartedAt = null;
    return {};
  }
  room.questionIndex = nextIdx;
  room.questionStartedAt = Date.now();
  room.answers = {};
  return {};
}

export function backToLobby(code: string, playerId: string): { error?: string } {
  const room = getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host" };
  room.stage = "lobby";
  room.questionIndex = 0;
  room.questionStartedAt = null;
  room.answers = {};
  room.players = room.players.map((p) => ({ ...p, score: 0 }));
  return {};
}
