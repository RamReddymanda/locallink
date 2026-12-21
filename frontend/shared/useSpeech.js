import { useCallback, useEffect, useRef, useState } from "react";

const failures = {
  "not-allowed": "Microphone permission was denied.",
  "service-not-allowed": "Speech recognition is blocked.",
  "audio-capture": "Microphone unavailable.",
  "language-not-supported": "Try a different speech language.",
  "no-speech": "No speech detected.",
  network: "Speech service unavailable.",
};

// Each user gesture owns one turn. Dropping ownership before abort/cancel
// also discards late Android results and callbacks from previous offers.
export function useSpeech() {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const active = useRef(null);
  const [phase, setPhase] = useState("idle");
  const [notice, setNotice] = useState("");
  const [voices, setVoices] = useState(() => synth?.getVoices() || []);
  const [muted, setMuted] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [partial, setPartial] = useState("");

  const stop = useCallback(() => {
    const turn = active.current;
    active.current = null;
    turn?.cancel();
    setPhase("idle");
    setPartial("");
  }, []);

  useEffect(() => {
    const update = () => setVoices(synth.getVoices());
    const hide = () => {
      if (document.hidden) stop();
    };
    synth?.addEventListener("voiceschanged", update);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      synth?.removeEventListener("voiceschanged", update);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [stop, synth]);

  function listen(lang, accept) {
    if (!Recognition || active.current) return;
    setNotice("");
    setEnabled(true);
    let mic;
    try {
      mic = new Recognition();
    } catch {
      setNotice("Speech input unavailable. Type your request.");
      return;
    }
    mic.lang = lang;
    mic.interimResults = true;
    mic.continuous = false;
    let finalText = "";
    const timer = setTimeout(() => {
      stop();
      setNotice("Listening timed out. Try again or type.");
    }, 20000);
    const turn = {
      cancel: () => {
        clearTimeout(timer);
        mic.abort();
      },
    };
    active.current = turn;
    setPhase("listening");
    mic.onresult = ({ results }) => {
      if (active.current !== turn) return;
      const segments = Array.from(results);
      const text = segments
        .map((r) => r[0].transcript)
        .join(" ")
        .trim();
      setPartial(text);
      finalText = segments.every((r) => r.isFinal) ? text : "";
    };
    mic.onerror = ({ error }) => {
      if (active.current !== turn) return;
      stop();
      setNotice(
        (failures[error] || "Speech unavailable.") + " You can type instead.",
      );
    };
    mic.onend = () => {
      if (active.current !== turn) return;
      active.current = null;
      clearTimeout(timer);
      setPartial("");
      setPhase("idle");
      if (!finalText || finalText.length > 3000)
        setNotice("Try a shorter message or type instead.");
      else accept(finalText);
    };
    try {
      mic.start();
    } catch {
      mic.onerror({});
    }
  }

  const voiceFor = (lang) =>
    voices.find((v) => v.lang.replace("_", "-") === lang) ||
    voices.find((v) => v.lang.split(/[-_]/)[0] === lang.split("-")[0]);
  function speak(text, lang) {
    if (!text || active.current || document.hidden) return;
    const voice = voiceFor(lang);
    if (
      !synth ||
      !window.SpeechSynthesisUtterance ||
      (!voice && lang === "te-IN")
    ) {
      setNotice("Voice unavailable. Read the reply or try English playback.");
      return;
    }
    setNotice("");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    const timer = setTimeout(() => stop(), 60000);
    const turn = {
      cancel: () => {
        clearTimeout(timer);
        synth.cancel();
      },
    };
    active.current = turn;
    setPhase("speaking");
    function finish(failed) {
      if (active.current !== turn) return;
      clearTimeout(timer);
      active.current = null;
      setPhase("idle");
      if (failed)
        setNotice("Could not play audio. Read the reply or try again.");
    }
    utterance.onend = () => finish(false);
    utterance.onerror = () => finish(true);
    try {
      synth.speak(utterance);
    } catch {
      finish(true);
    }
  }

  return {
    supported: !!Recognition,
    hasTelugu: !!voiceFor("te-IN"),
    listen,
    speak,
    stop,
    phase,
    partial,
    notice,
    setNotice,
    enabled,
    setEnabled,
    muted,
    setMuted,
  };
}
