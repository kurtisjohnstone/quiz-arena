"use client";

export type SoundKey = "lobby" | "question" | "success" | "fail" | "complete";

const CONFIG: Record<
  SoundKey,
  { src: string; loop: boolean; volume: number }
> = {
  lobby: { src: "/sounds/lobby.mp3", loop: true, volume: 0.35 },
  question: { src: "/sounds/question.mp3", loop: true, volume: 0.3 },
  success: { src: "/sounds/success.mp3", loop: false, volume: 0.75 },
  fail: { src: "/sounds/fail.mp3", loop: false, volume: 0.65 },
  complete: { src: "/sounds/game_complete.mp3", loop: false, volume: 0.75 },
};

class SoundManager {
  private elements: Partial<Record<SoundKey, HTMLAudioElement>> = {};
  private muted = false;

  init() {
    if (typeof window === "undefined") return;
    (Object.keys(CONFIG) as SoundKey[]).forEach((key) => {
      if (this.elements[key]) return;
      const audio = new Audio(CONFIG[key].src);
      audio.loop = CONFIG[key].loop;
      audio.volume = this.muted ? 0 : CONFIG[key].volume;
      audio.preload = "auto";
      this.elements[key] = audio;
    });
  }

  play(key: SoundKey) {
    if (typeof window === "undefined") return;
    this.init();
    const el = this.elements[key];
    if (!el) return;
    if (!CONFIG[key].loop) el.currentTime = 0;
    el.play().catch(() => {
      /* autoplay policy — resolves once the user interacts */
    });
  }

  stop(key: SoundKey) {
    const el = this.elements[key];
    if (!el) return;
    el.pause();
    if (!CONFIG[key].loop) el.currentTime = 0;
  }

  stopAll(except?: SoundKey) {
    (Object.keys(this.elements) as SoundKey[]).forEach((k) => {
      if (k !== except) this.stop(k);
    });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    (Object.keys(this.elements) as SoundKey[]).forEach((k) => {
      const el = this.elements[k];
      if (!el) return;
      el.volume = muted ? 0 : CONFIG[k].volume;
    });
  }

  isMuted() {
    return this.muted;
  }
}

let instance: SoundManager | null = null;
export function getSounds(): SoundManager {
  if (!instance) instance = new SoundManager();
  return instance;
}
