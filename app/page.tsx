"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getSounds } from "./lib/sounds";

const TIME_LIMIT = 10;
const STORAGE_KEY = "quiz-arena-session";
const MUTE_KEY = "quiz-arena-muted";

type ServerPlayer = { id: string; name: string; score: number };
type Stage = "lobby" | "playing" | "finished";

type RoomSnapshot = {
  code: string;
  stage: Stage;
  players: ServerPlayer[];
  hostId: string | null;
  questionIndex: number;
  totalQuestions: number;
  timeLeft: number;
  locked: boolean;
  answeredPlayerIds: string[];
  currentQuestion: {
    prompt: string;
    answers: string[];
    correctIndex: number | null;
  } | null;
};

type Session = { code: string; playerId: string };
type Screen = "landing" | "join" | "room";

type AnswerVariant = {
  bg: string;
  label: string;
  shape: "triangle" | "square" | "circle" | "diamond";
};

const ANSWER_VARIANTS: AnswerVariant[] = [
  { bg: "bg-coral", label: "A", shape: "triangle" },
  { bg: "bg-cobalt", label: "B", shape: "diamond" },
  { bg: "bg-amber", label: "C", shape: "circle" },
  { bg: "bg-leaf", label: "D", shape: "square" },
];

export default function QuizPage() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [session, setSession] = useState<Session | null>(null);
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(null);

  const [nickname, setNickname] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [joinBaseUrl, setJoinBaseUrl] = useState("");
  const [muted, setMuted] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const sounds = useMemo(() => getSounds(), []);
  const wasLockedRef = useRef(false);
  const scoreAtQuestionStartRef = useRef(0);
  const lastQuestionIndexRef = useRef(-1);
  const lastStageRef = useRef<Stage | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Session;
        if (parsed.code && parsed.playerId) {
          setSession(parsed);
          setScreen("room");
        }
      } catch {}
    }
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    if (roomParam) {
      setCodeInput(roomParam.toUpperCase());
      setScreen((prev) => (prev === "room" ? prev : "join"));
    }
    setJoinBaseUrl(window.location.origin);
    fetch("/api/host")
      .then((r) => r.json())
      .then((data: { joinUrl?: string }) => {
        if (data.joinUrl) setJoinBaseUrl(new URL(data.joinUrl).origin);
      })
      .catch(() => {});

    const storedMute = localStorage.getItem(MUTE_KEY) === "1";
    setMuted(storedMute);
    sounds.setMuted(storedMute);
  }, [sounds]);

  useEffect(() => {
    sounds.setMuted(muted);
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  }, [muted, sounds]);

  // Drive sound effects from room state
  useEffect(() => {
    if (!roomState || !session) {
      sounds.stopAll();
      lastStageRef.current = null;
      wasLockedRef.current = false;
      lastQuestionIndexRef.current = -1;
      return;
    }

    const myScore =
      roomState.players.find((p) => p.id === session.playerId)?.score ?? 0;

    // Reset per-question baseline when the question changes
    if (roomState.questionIndex !== lastQuestionIndexRef.current) {
      scoreAtQuestionStartRef.current = myScore;
      lastQuestionIndexRef.current = roomState.questionIndex;
      wasLockedRef.current = false;
    }

    const stage = roomState.stage;
    const stageChanged = stage !== lastStageRef.current;

    if (stage === "lobby") {
      sounds.stopAll("lobby");
      if (stageChanged) sounds.play("lobby");
      else sounds.play("lobby");
    } else if (stage === "playing") {
      sounds.stop("lobby");
      sounds.stop("complete");
      if (roomState.locked) {
        sounds.stop("question");
        if (!wasLockedRef.current) {
          wasLockedRef.current = true;
          const correct = myScore > scoreAtQuestionStartRef.current;
          sounds.play(correct ? "success" : "fail");
        }
      } else {
        wasLockedRef.current = false;
        sounds.stop("success");
        sounds.stop("fail");
        sounds.play("question");
      }
    } else if (stage === "finished") {
      sounds.stop("lobby");
      sounds.stop("question");
      if (stageChanged) sounds.play("complete");
    }

    lastStageRef.current = stage;
  }, [roomState, session, sounds]);

  useEffect(() => {
    return () => {
      sounds.stopAll();
    };
  }, [sounds]);

  const saveSession = (s: Session) => {
    setSession(s);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  };

  const clearSession = useCallback(() => {
    setSession(null);
    setRoomState(null);
    localStorage.removeItem(STORAGE_KEY);
    setScreen("landing");
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url.toString());
  }, []);

  const fetchState = useCallback(
    async (code: string) => {
      const res = await fetch(`/api/game?code=${encodeURIComponent(code)}`);
      if (res.status === 404) {
        clearSession();
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as RoomSnapshot;
      setRoomState(data);
      return data;
    },
    [clearSession],
  );

  useEffect(() => {
    if (!session) return;
    fetchState(session.code);
    pollTimer.current = setInterval(() => fetchState(session.code), 800);
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, [session, fetchState]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const name = nickname.trim();
    if (!name) return;
    setBusy(true);
    try {
      const res = await fetch("/api/game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create room");
        return;
      }
      saveSession({ code: data.code, playerId: data.playerId });
      setRoomState(data.state);
      setScreen("room");
      setNickname("");
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const name = nickname.trim();
    const code = codeInput.trim().toUpperCase();
    if (!name || !code) return;
    setBusy(true);
    try {
      const res = await fetch("/api/game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", code, name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to join room");
        return;
      }
      saveSession({ code, playerId: data.playerId });
      setRoomState(data.state);
      setScreen("room");
      setNickname("");
    } finally {
      setBusy(false);
    }
  };

  const postAction = async (
    action: string,
    extra: Record<string, unknown> = {},
  ) => {
    if (!session) return;
    const res = await fetch("/api/game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        code: session.code,
        playerId: session.playerId,
        ...extra,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.state) setRoomState(data.state);
    }
  };

  const handleLeave = async () => {
    if (!session) return;
    await postAction("leave");
    clearSession();
  };
  const handleStart = () => postAction("start");
  const handleNext = () => postAction("next");
  const handleBackToLobby = () => postAction("lobby");
  const handleAnswer = (answer: number) => {
    if (!roomState) return;
    postAction("answer", { questionIndex: roomState.questionIndex, answer });
  };

  const toggleMuted = () => setMuted((m) => !m);

  if (screen === "landing") {
    return (
      <Stage muted={muted} onToggleMuted={toggleMuted}>
        <LandingScreen
          nickname={nickname}
          onNickname={setNickname}
          onCreate={handleCreateRoom}
          onJoin={() => setScreen("join")}
          busy={busy}
          error={error}
        />
      </Stage>
    );
  }

  if (screen === "join") {
    return (
      <Stage muted={muted} onToggleMuted={toggleMuted}>
        <JoinScreen
          code={codeInput}
          onCode={setCodeInput}
          nickname={nickname}
          onNickname={setNickname}
          onSubmit={handleJoinRoom}
          onBack={() => {
            setScreen("landing");
            setError(null);
          }}
          busy={busy}
          error={error}
        />
      </Stage>
    );
  }

  if (!roomState || !session) {
    return (
      <Stage muted={muted} onToggleMuted={toggleMuted}>
        <div className="flex flex-1 items-center justify-center">
          <p className="eyebrow text-sm text-ink/60">Connecting…</p>
        </div>
      </Stage>
    );
  }

  const me = roomState.players.find((p) => p.id === session.playerId);
  const isHost = roomState.hostId === session.playerId;
  const joinUrl = `${joinBaseUrl}/?room=${roomState.code}`;
  const hasAnswered = roomState.answeredPlayerIds.includes(session.playerId);
  const leaderboard = [...roomState.players]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return (
    <Stage muted={muted} onToggleMuted={toggleMuted}>
      <TopBar
        meName={me?.name}
        code={roomState.code}
        stage={roomState.stage}
        onLeave={handleLeave}
      />

      {roomState.stage === "lobby" && (
        <LobbyScreen
          code={roomState.code}
          players={roomState.players}
          hostId={roomState.hostId}
          selfId={session.playerId}
          isHost={isHost}
          joinUrl={joinUrl}
          onStart={handleStart}
        />
      )}

      {roomState.stage === "playing" && roomState.currentQuestion && (
        <PlayingScreen
          question={roomState.currentQuestion}
          questionIndex={roomState.questionIndex}
          totalQuestions={roomState.totalQuestions}
          timeLeft={roomState.timeLeft}
          locked={roomState.locked}
          hasAnswered={hasAnswered}
          answeredCount={roomState.answeredPlayerIds.length}
          totalPlayers={roomState.players.length}
          onAnswer={handleAnswer}
          leaderboard={leaderboard}
          selfId={session.playerId}
          isHost={isHost}
          onNext={handleNext}
          isLastQuestion={
            roomState.questionIndex + 1 === roomState.totalQuestions
          }
        />
      )}

      {roomState.stage === "finished" && (
        <FinishedScreen
          players={roomState.players}
          leaderboard={leaderboard}
          selfId={session.playerId}
          isHost={isHost}
          onPlayAgain={handleStart}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </Stage>
  );
}

/* ---------------------------------------------------------------- Stage */

function Stage({
  children,
  muted,
  onToggleMuted,
}: {
  children: React.ReactNode;
  muted?: boolean;
  onToggleMuted?: () => void;
}) {
  return (
    <main className="relative min-h-screen overflow-x-clip">
      <DecorativeShapes />
      <div className="relative mx-auto flex min-h-screen w-full max-w-2xl flex-col px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
        <BrandMark muted={muted} onToggleMuted={onToggleMuted} />
        <section className="mt-6 flex flex-1 flex-col">{children}</section>
      </div>
    </main>
  );
}

function BrandMark({
  muted,
  onToggleMuted,
}: {
  muted?: boolean;
  onToggleMuted?: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div
          className="brut-border-2 flex h-10 w-10 items-center justify-center rounded-full bg-coral text-white brut-shadow-sm"
          aria-hidden
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white">
            <polygon points="5,4 20,12 5,20" />
          </svg>
        </div>
        <div className="leading-none">
          <p className="headline text-2xl sm:text-3xl">Quiz Arena</p>
          <p className="eyebrow mt-1 text-[10px] text-ink/60">
            Live · Loud · Local
          </p>
        </div>
      </div>
      {onToggleMuted && (
        <button
          onClick={onToggleMuted}
          aria-label={muted ? "Unmute" : "Mute"}
          className="brut-border-2 brut-shadow-sm brut-press brut-press-sm flex h-10 w-10 items-center justify-center rounded-full bg-white"
        >
          {muted ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H3v6h3l5 4z" />
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H3v6h3l5 4z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M18.5 5.5a9 9 0 0 1 0 13" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}

function DecorativeShapes() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div
        className="absolute -top-14 -left-14 h-44 w-44 rounded-full bg-pink/30 brut-border-2 animate-float-slow"
        style={{ ["--rot" as string]: "-6deg" }}
      />
      <div
        className="absolute top-1/3 -right-12 h-40 w-40 bg-amber/50 brut-border-2 rotate-12 animate-float-slow"
        style={{ animationDelay: "1.6s", ["--rot" as string]: "12deg" }}
      />
      <div
        className="absolute bottom-24 -left-16 h-36 w-36 bg-cobalt/25 brut-border-2 -rotate-6 animate-float-slow"
        style={{ animationDelay: "2.8s", ["--rot" as string]: "-6deg" }}
      />
      <div
        className="absolute bottom-8 right-6 h-24 w-24 rounded-full bg-leaf/40 brut-border-2 animate-float-slow"
        style={{ animationDelay: "0.8s" }}
      />
      <svg
        className="absolute left-8 top-1/2 h-16 w-16 text-ink/40 animate-tickle"
        viewBox="0 0 60 60"
        fill="none"
      >
        <path
          d="M4 30 Q 15 10, 30 30 T 56 30"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <svg
        className="absolute right-10 top-24 h-12 w-12 text-ink/30"
        viewBox="0 0 40 40"
        fill="none"
      >
        <path
          d="M20 4 L24 16 L36 18 L26 26 L30 38 L20 30 L10 38 L14 26 L4 18 L16 16 Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}

/* ---------------------------------------------------------------- TopBar */

function TopBar({
  meName,
  code,
  stage,
  onLeave,
}: {
  meName?: string;
  code: string;
  stage: Stage;
  onLeave: () => void;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        {meName && (
          <span className="brut-border-2 brut-shadow-sm rounded-full bg-white px-3 py-1 text-sm font-bold">
            {meName}
          </span>
        )}
        {stage !== "lobby" && (
          <span className="mono brut-border-2 brut-shadow-sm rounded-full bg-ink px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber">
            #{code}
          </span>
        )}
      </div>
      <button
        onClick={onLeave}
        className="brut-border-2 brut-shadow-sm brut-press brut-press-sm rounded-full bg-paper-soft px-3 py-1 text-sm font-bold"
      >
        Leave
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------- Landing */

function LandingScreen({
  nickname,
  onNickname,
  onCreate,
  onJoin,
  busy,
  error,
}: {
  nickname: string;
  onNickname: (v: string) => void;
  onCreate: (e: React.FormEvent) => void;
  onJoin: () => void;
  busy: boolean;
  error: string | null;
}) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-8">
      <div className="animate-pop-in">
        <p className="eyebrow text-xs text-ink/60">
          Press start · gather your friends
        </p>
        <h2
          className="headline mt-3 text-[clamp(2.75rem,10vw,5rem)]"
          style={{ lineHeight: 0.85 }}
        >
          Ready to
          <br />
          <span className="inline-block bg-amber px-2 brut-border -rotate-1">
            find&nbsp;out
          </span>
          <br />
          who knows what?
        </h2>
      </div>

      <form
        onSubmit={onCreate}
        className="animate-slide-up flex flex-col gap-3"
        style={{ animationDelay: "120ms" }}
      >
        <label className="eyebrow text-xs text-ink/70" htmlFor="nick">
          Your nickname
        </label>
        <input
          id="nick"
          type="text"
          value={nickname}
          onChange={(e) => onNickname(e.target.value)}
          placeholder="Captain Trivia"
          maxLength={20}
          autoComplete="off"
          className="brut-border brut-shadow rounded-2xl bg-white px-5 py-4 text-lg font-semibold placeholder:text-ink/30 focus:outline-none focus:bg-paper-soft"
        />
        <button
          type="submit"
          disabled={!nickname.trim() || busy}
          className="brut-border brut-shadow-lg brut-press rounded-2xl bg-coral px-6 py-5 text-left text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="eyebrow text-xs text-white/80">Host</div>
          <div className="headline text-3xl sm:text-4xl">Create a room →</div>
        </button>
      </form>

      <div className="flex items-center gap-3">
        <span className="h-[3px] flex-1 bg-ink/20" />
        <span className="eyebrow text-xs text-ink/50">or</span>
        <span className="h-[3px] flex-1 bg-ink/20" />
      </div>

      <button
        onClick={onJoin}
        className="brut-border brut-shadow-lg brut-press animate-slide-up rounded-2xl bg-cobalt px-6 py-5 text-left text-white"
        style={{ animationDelay: "220ms" }}
      >
        <div className="eyebrow text-xs text-white/80">Player</div>
        <div className="headline text-3xl sm:text-4xl">Join with code →</div>
      </button>

      {error && (
        <div className="brut-border-2 rounded-xl bg-coral/20 px-4 py-3 text-sm font-semibold text-ink animate-shake">
          {error}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Join */

function JoinScreen({
  code,
  onCode,
  nickname,
  onNickname,
  onSubmit,
  onBack,
  busy,
  error,
}: {
  code: string;
  onCode: (v: string) => void;
  nickname: string;
  onNickname: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onBack: () => void;
  busy: boolean;
  error: string | null;
}) {
  const codeInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!code) codeInputRef.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cells = Array.from({ length: 6 }, (_, i) => code[i] ?? "");

  return (
    <div className="flex flex-1 flex-col gap-6">
      <button
        onClick={onBack}
        className="eyebrow flex items-center gap-1 self-start text-xs text-ink/60 hover:text-ink"
      >
        ← Back
      </button>

      <div className="animate-pop-in">
        <p className="eyebrow text-xs text-ink/60">Step one</p>
        <h2 className="headline mt-2 text-4xl sm:text-5xl">
          Type the{" "}
          <span className="inline-block bg-cobalt px-2 text-white brut-border rotate-1">
            six-char
          </span>{" "}
          room code
        </h2>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        <div className="relative">
          <input
            ref={codeInputRef}
            type="text"
            value={code}
            onChange={(e) =>
              onCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
            }
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Room code"
          />
          <div className="pointer-events-none flex gap-2 sm:gap-3">
            {cells.map((ch, i) => (
              <div
                key={i}
                className={`mono brut-border brut-shadow flex h-16 flex-1 items-center justify-center rounded-xl text-3xl font-extrabold sm:h-20 sm:text-4xl ${
                  ch ? "bg-amber" : "bg-white"
                }`}
              >
                {ch || <span className="text-ink/15">·</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="eyebrow text-xs text-ink/70" htmlFor="join-nick">
            Nickname
          </label>
          <input
            id="join-nick"
            type="text"
            value={nickname}
            onChange={(e) => onNickname(e.target.value)}
            placeholder="Captain Trivia"
            maxLength={20}
            autoComplete="off"
            className="brut-border brut-shadow rounded-2xl bg-white px-5 py-4 text-lg font-semibold placeholder:text-ink/30 focus:outline-none focus:bg-paper-soft"
          />
        </div>

        <button
          type="submit"
          disabled={!nickname.trim() || code.length < 4 || busy}
          className="brut-border brut-shadow-lg brut-press rounded-2xl bg-leaf px-6 py-5 text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="headline text-3xl">Join →</span>
        </button>
      </form>

      {error && (
        <div className="brut-border-2 rounded-xl bg-coral/20 px-4 py-3 text-sm font-semibold text-ink animate-shake">
          {error}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Lobby */

function LobbyScreen({
  code,
  players,
  hostId,
  selfId,
  isHost,
  joinUrl,
  onStart,
}: {
  code: string;
  players: ServerPlayer[];
  hostId: string | null;
  selfId: string;
  isHost: boolean;
  joinUrl: string;
  onStart: () => void;
}) {
  return (
    <div className="mt-8 flex flex-1 flex-col gap-6">
      <div
        className="brut-border brut-shadow-lg animate-pop-in rounded-3xl bg-white p-6 sm:p-8"
        style={{ transform: "rotate(-0.5deg)" }}
      >
        <div className="flex items-center justify-between">
          <p className="eyebrow text-xs text-ink/60">Room code</p>
          <p className="eyebrow text-xs text-ink/40">quizarena.local</p>
        </div>
        <CodeDisplay code={code} />
        <div className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div
            className="brut-border brut-shadow bg-white p-3"
            style={{ transform: "rotate(2deg)" }}
          >
            <QRCodeSVG value={joinUrl} size={132} />
          </div>
          <div className="flex-1">
            <p className="eyebrow text-xs text-ink/60">How to join</p>
            <ol className="mt-2 space-y-1 text-sm font-medium text-ink/80">
              <li>
                <span className="mono bg-ink px-1.5 py-0.5 text-xs text-amber">
                  1
                </span>{" "}
                Scan the QR or go to the URL below
              </li>
              <li>
                <span className="mono bg-ink px-1.5 py-0.5 text-xs text-amber">
                  2
                </span>{" "}
                Enter code{" "}
                <span className="mono brut-border-2 rounded bg-amber px-1.5 font-extrabold">
                  {code}
                </span>
              </li>
              <li>
                <span className="mono bg-ink px-1.5 py-0.5 text-xs text-amber">
                  3
                </span>{" "}
                Pick a nickname & battle on
              </li>
            </ol>
            <p className="mono mt-3 break-all text-[11px] text-ink/50">
              {joinUrl}
            </p>
          </div>
        </div>
      </div>

      <PlayersStrip players={players} hostId={hostId} selfId={selfId} />

      {isHost ? (
        <button
          onClick={onStart}
          disabled={players.length === 0}
          className="brut-border brut-shadow-lg brut-press rounded-2xl bg-amber px-6 py-5 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="eyebrow text-xs text-ink/70">You're the host</div>
          <div className="headline text-3xl sm:text-4xl">
            Start the game →
          </div>
        </button>
      ) : (
        <div className="brut-border-2 rounded-2xl bg-paper-soft px-5 py-4 text-center">
          <p className="eyebrow text-xs text-ink/60">Holding</p>
          <p className="mt-1 text-lg font-bold">
            Waiting for the host to start…
          </p>
        </div>
      )}
    </div>
  );
}

function CodeDisplay({ code }: { code: string }) {
  const cells = code.padEnd(6, " ").slice(0, 6).split("");
  const tones = ["bg-coral", "bg-amber", "bg-cobalt", "bg-leaf", "bg-pink", "bg-mint"];
  return (
    <div className="mt-3 flex justify-between gap-2 sm:gap-3">
      {cells.map((ch, i) => (
        <div
          key={i}
          className={`mono brut-border brut-shadow-sm flex h-14 flex-1 items-center justify-center rounded-lg text-2xl font-extrabold sm:h-20 sm:text-4xl ${tones[i % tones.length]} ${
            i % 2 === 0 ? "text-ink" : "text-white"
          }`}
          style={{
            transform: `rotate(${i % 2 === 0 ? -1.5 : 1.5}deg)`,
            animation: `pop-in 400ms cubic-bezier(0.2, 0.9, 0.3, 1.2) ${i * 60}ms both`,
          }}
        >
          {ch.trim() || "·"}
        </div>
      ))}
    </div>
  );
}

function PlayersStrip({
  players,
  hostId,
  selfId,
}: {
  players: ServerPlayer[];
  hostId: string | null;
  selfId: string;
}) {
  const tones = [
    "bg-coral text-white",
    "bg-cobalt text-white",
    "bg-amber text-ink",
    "bg-leaf text-white",
    "bg-pink text-white",
    "bg-mint text-ink",
  ];
  return (
    <div className="brut-border-2 rounded-2xl bg-paper-soft p-4">
      <div className="flex items-center justify-between">
        <p className="eyebrow text-xs text-ink/60">Players</p>
        <span className="mono brut-border-2 rounded-full bg-white px-2 py-0.5 text-xs font-bold">
          {players.length}
        </span>
      </div>
      {players.length === 0 ? (
        <p className="mt-3 text-center text-sm text-ink/50">
          waiting for joiners…
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {players.map((p, i) => {
            const isSelf = p.id === selfId;
            const isHost = p.id === hostId;
            return (
              <div
                key={p.id}
                className={`brut-border-2 brut-shadow-sm inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ${tones[i % tones.length]} ${isSelf ? "ring-4 ring-ink/10" : ""}`}
                style={{
                  transform: `rotate(${(i % 5) - 2}deg)`,
                  animation: `pop-in 300ms ease-out ${i * 40}ms both`,
                }}
              >
                {isHost && <span aria-label="host">👑</span>}
                <span>{p.name}</span>
                {isSelf && (
                  <span className="mono rounded-full bg-ink/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase">
                    you
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Playing */

function PlayingScreen({
  question,
  questionIndex,
  totalQuestions,
  timeLeft,
  locked,
  hasAnswered,
  answeredCount,
  totalPlayers,
  onAnswer,
  leaderboard,
  selfId,
  isHost,
  onNext,
  isLastQuestion,
}: {
  question: { prompt: string; answers: string[]; correctIndex: number | null };
  questionIndex: number;
  totalQuestions: number;
  timeLeft: number;
  locked: boolean;
  hasAnswered: boolean;
  answeredCount: number;
  totalPlayers: number;
  onAnswer: (i: number) => void;
  leaderboard: ServerPlayer[];
  selfId: string;
  isHost: boolean;
  onNext: () => void;
  isLastQuestion: boolean;
}) {
  const urgent = !locked && timeLeft <= 3;
  const [selectedLocal, setSelectedLocal] = useState<number | null>(null);

  // Reset local selection when the question changes
  useEffect(() => {
    setSelectedLocal(null);
  }, [questionIndex]);

  const handleClick = (i: number) => {
    if (locked || hasAnswered) return;
    setSelectedLocal(i);
    onAnswer(i);
  };

  return (
    <div className="mt-6 flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="eyebrow text-xs text-ink/60">Question</p>
          <p className="mono text-xl font-extrabold">
            {String(questionIndex + 1).padStart(2, "0")}{" "}
            <span className="text-ink/40">/ {String(totalQuestions).padStart(2, "0")}</span>
          </p>
        </div>
        <CircularTimer seconds={timeLeft} total={TIME_LIMIT} urgent={urgent} />
      </div>

      <div
        className="brut-border brut-shadow-lg animate-pop-in rounded-3xl bg-white px-6 py-8 text-center"
        key={questionIndex}
      >
        <p className="eyebrow text-xs text-ink/50">Prompt</p>
        <p className="headline mt-2 text-[clamp(1.5rem,5vw,2.75rem)]">
          {question.prompt}
        </p>
      </div>

      <div className="flex items-center justify-between">
        <p className="eyebrow text-xs text-ink/60">
          {answeredCount}/{totalPlayers} answered
        </p>
        {hasAnswered && !locked && (
          <p className="mono text-xs font-bold text-leaf">✓ Locked in</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {question.answers.map((answer, i) => {
          const variant = ANSWER_VARIANTS[i];
          const reveal = locked && question.correctIndex !== null;
          const isCorrect = reveal && question.correctIndex === i;
          const isWrongPick =
            reveal && selectedLocal === i && question.correctIndex !== i;
          const isMyPick = selectedLocal === i && !reveal;
          return (
            <AnswerButton
              key={i}
              variant={variant}
              text={answer}
              onClick={() => handleClick(i)}
              disabled={locked || hasAnswered}
              dimmed={reveal && !isCorrect}
              correct={isCorrect}
              wrong={isWrongPick}
              myPick={isMyPick}
              delay={i * 70}
            />
          );
        })}
      </div>

      {locked && (
        <div className="animate-slide-up mt-2 flex flex-col items-stretch gap-4">
          <Leaderboard rows={leaderboard} selfId={selfId} compact />
          {isHost ? (
            <button
              onClick={onNext}
              className="brut-border brut-shadow-lg brut-press self-center rounded-2xl bg-ink px-8 py-4 text-amber"
            >
              <span className="headline text-2xl">
                {isLastQuestion ? "See results →" : "Next question →"}
              </span>
            </button>
          ) : (
            <p className="eyebrow text-center text-xs text-ink/60">
              Waiting for host…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function CircularTimer({
  seconds,
  total,
  urgent,
}: {
  seconds: number;
  total: number;
  urgent: boolean;
}) {
  const radius = 30;
  const circ = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(1, seconds / total));
  const offset = circ * (1 - pct);

  return (
    <div className={`relative h-20 w-20 ${urgent ? "animate-pulse-urgent" : ""}`}>
      <svg
        viewBox="0 0 80 80"
        className="h-full w-full -rotate-90"
      >
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="#fff"
          stroke="var(--color-ink)"
          strokeWidth="4"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke={urgent ? "var(--color-coral)" : "var(--color-cobalt)"}
          strokeWidth="6"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{
            transition: "stroke-dashoffset 0.8s linear, stroke 200ms ease",
          }}
        />
      </svg>
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center ${urgent ? "text-coral" : "text-ink"}`}
      >
        <span className="mono text-2xl font-extrabold">{seconds}</span>
      </div>
    </div>
  );
}

function AnswerButton({
  variant,
  text,
  onClick,
  disabled,
  dimmed,
  correct,
  wrong,
  myPick,
  delay,
}: {
  variant: AnswerVariant;
  text: string;
  onClick: () => void;
  disabled: boolean;
  dimmed: boolean;
  correct: boolean;
  wrong: boolean;
  myPick: boolean;
  delay: number;
}) {
  const base = dimmed ? "bg-white opacity-60" : variant.bg;
  const ring = correct
    ? "ring-[6px] ring-ink animate-pulse-urgent"
    : wrong
      ? "ring-[6px] ring-coral"
      : myPick
        ? "ring-[6px] ring-ink"
        : "";

  const textColor = dimmed
    ? "text-ink"
    : variant.bg === "bg-amber"
      ? "text-ink"
      : "text-white";

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      data-locked={disabled ? "true" : "false"}
      className={`brut-border brut-shadow brut-press animate-pop-in relative flex min-h-[92px] items-center gap-4 rounded-2xl px-4 py-4 text-left ${base} ${textColor} ${ring} disabled:cursor-not-allowed`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="brut-border-2 flex h-12 w-12 flex-none items-center justify-center rounded-full bg-white">
        <Shape kind={variant.shape} />
      </div>
      <div className="flex-1">
        <div className="mono text-[11px] font-extrabold uppercase tracking-widest opacity-70">
          {variant.label}
        </div>
        <div className="headline text-xl leading-tight sm:text-2xl">{text}</div>
      </div>
      {correct && (
        <span className="mono absolute -top-3 right-4 rounded-full bg-ink px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-amber">
          correct
        </span>
      )}
    </button>
  );
}

function Shape({ kind }: { kind: AnswerVariant["shape"] }) {
  const common = "h-5 w-5 fill-ink";
  switch (kind) {
    case "triangle":
      return (
        <svg viewBox="0 0 20 20" className={common}>
          <polygon points="10,2 19,18 1,18" />
        </svg>
      );
    case "square":
      return (
        <svg viewBox="0 0 20 20" className={common}>
          <rect x="2" y="2" width="16" height="16" />
        </svg>
      );
    case "circle":
      return (
        <svg viewBox="0 0 20 20" className={common}>
          <circle cx="10" cy="10" r="8" />
        </svg>
      );
    case "diamond":
      return (
        <svg viewBox="0 0 20 20" className={common}>
          <polygon points="10,1 19,10 10,19 1,10" />
        </svg>
      );
  }
}

/* ---------------------------------------------------------------- Finished */

function FinishedScreen({
  players,
  leaderboard,
  selfId,
  isHost,
  onPlayAgain,
  onBackToLobby,
}: {
  players: ServerPlayer[];
  leaderboard: ServerPlayer[];
  selfId: string;
  isHost: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}) {
  const winner = leaderboard[0];
  const iWon = winner?.id === selfId;

  return (
    <div className="mt-6 flex flex-1 flex-col gap-6">
      <Confetti />
      <div className="animate-pop-in text-center">
        <p className="eyebrow text-xs text-ink/60">That's a wrap</p>
        <h2 className="headline mt-2 text-[clamp(2.5rem,9vw,4.5rem)]">
          {iWon ? "You won!" : winner ? `${winner.name} takes it!` : "Game over"}
        </h2>
      </div>

      {winner && (
        <div
          className="brut-border brut-shadow-lg animate-slide-up rounded-3xl bg-amber p-6 text-center"
          style={{ animationDelay: "120ms" }}
        >
          <p className="eyebrow text-xs text-ink/70">Champion</p>
          <p className="headline mt-1 text-5xl">{winner.name}</p>
          <p className="mono mt-2 text-xl font-extrabold">
            {winner.score} pts
          </p>
        </div>
      )}

      <Leaderboard rows={leaderboard} selfId={selfId} />

      {isHost && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            onClick={onPlayAgain}
            className="brut-border brut-shadow brut-press flex-1 rounded-2xl bg-leaf px-6 py-4 text-white"
          >
            <span className="headline text-2xl">Play again →</span>
          </button>
          <button
            onClick={onBackToLobby}
            className="brut-border brut-shadow brut-press flex-1 rounded-2xl bg-white px-6 py-4"
          >
            <span className="headline text-2xl">Back to lobby</span>
          </button>
        </div>
      )}

      {players.length === 0 && (
        <p className="mono text-center text-xs text-ink/50">no players left</p>
      )}
    </div>
  );
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        x: `${(Math.random() * 2 - 1) * 40}vw`,
        left: `${Math.random() * 100}%`,
        delay: `${Math.random() * 1.2}s`,
        dur: `${2 + Math.random() * 2}s`,
        rot: `${Math.random() * 720 - 360}deg`,
        color: ["bg-coral", "bg-cobalt", "bg-amber", "bg-leaf", "bg-pink"][
          i % 5
        ],
        size: 8 + Math.round(Math.random() * 8),
      })),
    [],
  );

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-5 overflow-hidden"
    >
      {pieces.map((p, i) => (
        <span
          key={i}
          className={`absolute ${p.color} brut-border-2`}
          style={{
            top: -30,
            left: p.left,
            width: p.size,
            height: p.size,
            animation: `confetti-fall ${p.dur} cubic-bezier(0.2, 0.6, 0.3, 1) ${p.delay} forwards`,
            ["--x" as string]: p.x,
            ["--r" as string]: p.rot,
            borderRadius: i % 3 === 0 ? "9999px" : "2px",
          }}
        />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Leaderboard */

type LeaderboardRow = { id: string; name: string; score: number };

function Leaderboard({
  rows,
  selfId,
  compact = false,
}: {
  rows: LeaderboardRow[];
  selfId: string;
  compact?: boolean;
}) {
  const medals = ["🥇", "🥈", "🥉"];
  const accent = ["bg-amber", "bg-white", "bg-paper-deep"];
  return (
    <div
      className={`brut-border-2 rounded-2xl bg-paper-soft ${compact ? "p-3" : "p-4"}`}
    >
      <div className="flex items-center justify-between">
        <p className="eyebrow text-xs text-ink/70">Leaderboard</p>
        <p className="mono text-[10px] font-bold text-ink/40">top 5</p>
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-center text-sm text-ink/50">no scores yet</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.map((row, i) => {
            const isSelf = row.id === selfId;
            const tone = i < 3 ? accent[i] : "bg-white";
            return (
              <li
                key={row.id}
                className={`brut-border-2 brut-shadow-sm flex items-center justify-between rounded-xl px-3 py-2 font-bold ${tone} ${isSelf ? "ring-[3px] ring-ink" : ""}`}
                style={{
                  animation: `slide-right 420ms cubic-bezier(0.2, 0.9, 0.3, 1.2) ${i * 80}ms both`,
                }}
              >
                <span className="flex items-center gap-3">
                  <span
                    className="mono brut-border-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-extrabold"
                    aria-hidden
                  >
                    {i < 3 ? medals[i] : i + 1}
                  </span>
                  <span className="text-base">{row.name}</span>
                  {isSelf && (
                    <span className="mono rounded-full bg-ink px-2 py-0.5 text-[9px] font-extrabold uppercase text-amber">
                      you
                    </span>
                  )}
                </span>
                <span className="mono text-lg font-extrabold tabular-nums">
                  {row.score}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
