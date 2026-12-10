import { useCallback, useEffect, useRef, useState } from "react";

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function recognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Browser dictation: press to start, press again (or stop speaking) to finish. */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [supported] = useState(() => recognitionCtor() !== null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.stop();
      recognitionRef.current = null;
    }
  }, []);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results as ArrayLike<any>)
        .map((result: any) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) onTextRef.current(transcript);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    recognition.onerror = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    stopSpeaking();
    try {
      recognition.start();
      recognitionRef.current = recognition;
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [listening, stop]);

  return { listening, supported, toggle, stop };
}

export function speechSupported(): boolean {
  return typeof window !== "undefined"
    && "speechSynthesis" in window
    && typeof SpeechSynthesisUtterance === "function";
}

export function useNarratorVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!speechSupported()) return;
    const synthesis = window.speechSynthesis;
    const refresh = () => setVoices(synthesis.getVoices().filter(isEnglishVoice));
    synthesis.addEventListener("voiceschanged", refresh);
    refresh();
    return () => synthesis.removeEventListener("voiceschanged", refresh);
  }, []);

  return voices;
}

function isEnglishVoice(voice: SpeechSynthesisVoice): boolean {
  return /^en(?:[-_]|$)/i.test(voice.lang);
}

export function recommendedNarratorVoice(voices: SpeechSynthesisVoice[]) {
  const qualityVoices = voices.filter((voice) => /\b(natural|neural|premium|enhanced)\b/i.test(voice.name));
  return qualityVoices.find((voice) => voice.default) ?? qualityVoices[0]
    ?? voices.find((voice) => voice.default) ?? voices[0];
}

function narrationChunks(text: string): string[] {
  const chunks: string[] = [];
  const maxLength = 240;
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "sentence" })
    : null;

  for (const block of text.split(/\r?\n/)) {
    let remaining = block
      .replace(/^\s*(?:(?:>\s*)+|#{1,6}\s+|[-+*]\s+|\d+[.)]\s+)/, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    while (remaining.length > maxLength) {
      const prefix = remaining.slice(0, maxLength);
      let sentenceEnd = 0;
      for (const { index, segment } of segmenter?.segment(remaining) ?? []) {
        const end = index + segment.trimEnd().length;
        if (end > maxLength) break;
        sentenceEnd = end;
      }
      const wordEnd = prefix.lastIndexOf(" ");
      const splitAt = sentenceEnd || (wordEnd > 0 ? wordEnd : maxLength);
      chunks.push(remaining.slice(0, splitAt).trimEnd());
      remaining = remaining.slice(splitAt).trimStart();
    }
    if (remaining) chunks.push(remaining);
  }
  return chunks;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;
const pendingNarration: Array<() => void> = [];

export function speak(
  text: string,
  voiceURI = "",
  { queue = false, onError }: { queue?: boolean; onError?: (error: string) => void } = {},
): void {
  if (!speechSupported()) {
    onError?.("Speech playback is unavailable in this browser.");
    return;
  }
  const synthesis = window.speechSynthesis;
  const voices = synthesis.getVoices().filter(isEnglishVoice);
  const voice = voices.find((candidate) => candidate.voiceURI === voiceURI) ?? recommendedNarratorVoice(voices);
  const chunks = narrationChunks(text);
  if (!chunks.length) return;

  if (!queue) stopSpeaking();
  const fail = (utterance: SpeechSynthesisUtterance, error: string) => {
    if (activeUtterance !== utterance) return;
    activeUtterance = null;
    pendingNarration.length = 0;
    onError?.(error === "not-allowed"
      ? "The browser blocked speech playback. Click Read aloud or Preview voice to try again."
      : "The browser couldn’t play the narrator voice. Try a different voice in Settings.");
  };

  const speakChunk = (index: number) => {
    const utterance = new SpeechSynthesisUtterance(chunks[index]);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    utterance.rate = 0.96;
    utterance.onend = () => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      if (index + 1 < chunks.length) speakChunk(index + 1);
      else pendingNarration.shift()?.();
    };
    utterance.onerror = (event) => fail(utterance, event.error);
    activeUtterance = utterance;
    try {
      if (synthesis.paused) synthesis.resume();
      synthesis.speak(utterance);
    } catch {
      fail(utterance, "synthesis-failed");
    }
  };

  if (activeUtterance) pendingNarration.push(() => speakChunk(0));
  else speakChunk(0);
}

export function stopSpeaking(): void {
  const wasSpeaking = activeUtterance !== null;
  activeUtterance = null;
  pendingNarration.length = 0;
  if (wasSpeaking) window.speechSynthesis.cancel();
}
