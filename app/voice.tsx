"use client";
import { useState, useRef, useEffect } from "react";
import { Mic, Square, Volume2 } from "lucide-react";

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
};
type Engine = new () => Recognition;
export function Dictate({
  write,
  disabled,
}: {
  write: (text: string) => void;
  disabled: boolean;
}) {
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(
    () => () => {
      const r = active.current;
      active.current = null;
      r?.abort();
    },
    [],
  );
  useEffect(() => {
    if (!notice || listening) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice, listening]);
  function toggle() {
    if (active.current) {
      active.current.abort();
      setNotice("");
      return;
    }
    const browser = window as Window & {
      SpeechRecognition?: Engine;
      webkitSpeechRecognition?: Engine;
    };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) {
      setNotice(
        "Voice input is unavailable here. Type your request or try Chrome.",
      );
      return;
    }
    try {
      window.speechSynthesis?.cancel();
      const r = new Speech();
      active.current = r;
      r.lang = "en-IN";
      r.onresult = (e) => {
        if (active.current === r) {
          write(e.results[0][0].transcript.trim().slice(0, 500));
          setNotice("Check your words before sending.");
        }
      };
      r.onerror = (e) => {
        if (active.current === r)
          setNotice(
            e.error === "aborted"
              ? ""
              : e.error === "not-allowed"
                ? "Allow microphone access or type your request."
                : "Couldn’t hear that. Try again or type.",
          );
      };
      r.onend = () => {
        if (active.current === r) {
          active.current = null;
          setListening(false);
          setNotice((s) => (s === "Listening…" ? "" : s));
        }
      };
      setListening(true);
      setNotice("Listening…");
      r.start();
    } catch {
      active.current = null;
      setListening(false);
      setNotice("Voice unavailable. Type your request.");
    }
  }
  return (
    <span className="voice">
      <button
        type="button"
        disabled={disabled && !listening}
        className="voiceButton"
        aria-label={listening ? "Stop listening" : "Speak your request"}
        title="Dictate using browser speech services"
        aria-pressed={listening}
        onClick={toggle}
      >
        {listening ? <Square size={17} /> : <Mic size={20} />}
      </button>
      {notice && <span role="status">{notice}</span>}
    </span>
  );
}
export function ReadReply({ text }: { text: string }) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function play() {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      setError(true);
      return;
    }
    synth.cancel();
    if (playing) {
      setPlaying(false);
      return;
    }
    const speech = new SpeechSynthesisUtterance(
      text.replaceAll("₹", "rupees "),
    );
    speech.lang = "en-IN";
    speech.onend = () => setPlaying(false);
    speech.onerror = (e) => {
      setPlaying(false);
      if (!["interrupted", "canceled"].includes(e.error)) setError(true);
    };
    setPlaying(true);
    synth.speak(speech);
  }
  return error ? (
    <small role="status">Read aloud is unavailable on this device.</small>
  ) : (
    <button type="button" className="bonusLink" onClick={play}>
      {playing ? <Square size={15} /> : <Volume2 size={17} />}
      {playing ? "Stop reading" : "Read aloud"}
    </button>
  );
}
