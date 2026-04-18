import { NextResponse } from "next/server";
import {
  TIME_LIMIT,
  backToLobby,
  createRoom,
  getRoom,
  isLocked,
  joinRoom,
  leaveRoom,
  nextQuestion,
  startGame,
  submitAnswer,
} from "@/app/lib/game-store";
import { QUESTIONS } from "@/app/lib/questions";

function snapshot(code: string) {
  const room = getRoom(code);
  if (!room) return null;
  const now = Date.now();
  const locked = isLocked(room);
  const timeLeft =
    room.questionStartedAt && room.stage === "playing"
      ? Math.max(0, TIME_LIMIT - Math.floor((now - room.questionStartedAt) / 1000))
      : TIME_LIMIT;
  return {
    code: room.code,
    stage: room.stage,
    players: room.players,
    hostId: room.hostId,
    questionIndex: room.questionIndex,
    totalQuestions: QUESTIONS.length,
    timeLeft,
    locked,
    answeredPlayerIds: Object.keys(room.answers),
    currentQuestion:
      room.stage === "playing"
        ? {
            prompt: QUESTIONS[room.questionIndex].prompt,
            answers: QUESTIONS[room.questionIndex].answers,
            correctIndex: locked ? QUESTIONS[room.questionIndex].correctIndex : null,
          }
        : null,
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) {
    return NextResponse.json({ error: "Missing code" }, { status: 400 });
  }
  const snap = snapshot(code);
  if (!snap) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }
  return NextResponse.json(snap);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const { action } = body;

  if (action === "create") {
    const result = createRoom(body.name ?? "");
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ...result, state: snapshot(result.code) });
  }

  if (action === "join") {
    const result = joinRoom(body.code ?? "", body.name ?? "");
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ...result, state: snapshot(body.code) });
  }

  const code: string = body.code ?? "";
  const playerId: string = body.playerId ?? "";

  let result: { error?: string } = {};
  switch (action) {
    case "leave":
      leaveRoom(code, playerId);
      return NextResponse.json({ ok: true });
    case "start":
      result = startGame(code, playerId);
      break;
    case "answer":
      result = submitAnswer(code, playerId, body.questionIndex, body.answer);
      break;
    case "next":
      result = nextQuestion(code, playerId);
      break;
    case "lobby":
      result = backToLobby(code, playerId);
      break;
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, state: snapshot(code) });
}
