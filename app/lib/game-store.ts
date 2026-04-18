import { QUESTIONS } from "./questions";
import { getStorage } from "./storage";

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

export async function getRoom(code: string): Promise<RoomState | null> {
  return getStorage().get(code.toUpperCase());
}

export async function createRoom(
  hostName: string,
): Promise<{ code: string; playerId: string } | { error: string }> {
  const name = hostName.trim().slice(0, 20);
  if (!name) return { error: "Nickname required" };

  const storage = getStorage();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const room = newRoom(code);
    const playerId = randomId();
    room.players.push({ id: playerId, name, score: 0 });
    room.hostId = playerId;
    const ok = await storage.setIfAbsent(room);
    if (ok) return { code, playerId };
  }
  return { error: "Could not allocate room code" };
}

export async function joinRoom(
  code: string,
  name: string,
): Promise<{ playerId: string } | { error: string }> {
  const room = await getRoom(code);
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
  await getStorage().set(room);
  return { playerId };
}

export async function leaveRoom(code: string, playerId: string) {
  const room = await getRoom(code);
  if (!room) return;
  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.hostId === playerId) {
    room.hostId = room.players[0]?.id ?? null;
  }
  if (room.players.length === 0) {
    await getStorage().delete(room.code);
    return;
  }
  await getStorage().set(room);
}

export async function startGame(
  code: string,
  playerId: string,
): Promise<{ error?: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host can start" };
  if (room.players.length === 0) return { error: "No players" };
  room.stage = "playing";
  room.questionIndex = 0;
  room.questionStartedAt = Date.now();
  room.answers = {};
  room.players = room.players.map((p) => ({ ...p, score: 0 }));
  await getStorage().set(room);
  return {};
}

export async function submitAnswer(
  code: string,
  playerId: string,
  questionIndex: number,
  answer: number,
): Promise<{ error?: string }> {
  const room = await getRoom(code);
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
  await getStorage().set(room);
  return {};
}

export async function nextQuestion(
  code: string,
  playerId: string,
): Promise<{ error?: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host can advance" };
  if (room.stage !== "playing") return { error: "Not playing" };
  const nextIdx = room.questionIndex + 1;
  if (nextIdx >= QUESTIONS.length) {
    room.stage = "finished";
    room.questionStartedAt = null;
  } else {
    room.questionIndex = nextIdx;
    room.questionStartedAt = Date.now();
    room.answers = {};
  }
  await getStorage().set(room);
  return {};
}

export async function backToLobby(
  code: string,
  playerId: string,
): Promise<{ error?: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found" };
  if (room.hostId !== playerId) return { error: "Only the host" };
  room.stage = "lobby";
  room.questionIndex = 0;
  room.questionStartedAt = null;
  room.answers = {};
  room.players = room.players.map((p) => ({ ...p, score: 0 }));
  await getStorage().set(room);
  return {};
}
