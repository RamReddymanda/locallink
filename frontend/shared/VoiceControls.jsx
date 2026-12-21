import React from "react";
import { Mic, Square, Volume2, VolumeX, RotateCw } from "lucide-react";

export function VoiceControls({
  speech,
  lang,
  onLanguage,
  replay,
  onListen,
  busy,
  hasInput,
  voiceReady,
}) {
  const active = speech.phase !== "idle";
  const listening = speech.phase === "listening";
  const fallback = lang === "te-IN" && !speech.hasTelugu;
  const label = active
    ? listening
      ? "Stop listening"
      : "Stop playback"
    : "Speak a message";
  const mute = speech.muted ? "Unmute replies" : "Mute replies";
  const play = fallback ? "Play in English" : "Replay reply";
  return (
    <div className="voice-panel">
      <div className="voice-controls">
        <select
          aria-label="Speech language"
          value={lang}
          disabled={busy}
          onChange={(e) => onLanguage(e.target.value)}
        >
          <option value="en-IN">English</option>
          <option value="te-IN">తెలుగు</option>
        </select>
        <button
          type="button"
          aria-label={mute}
          title={mute}
          disabled={busy}
          onClick={() => {
            speech.stop();
            speech.setMuted(!speech.muted);
          }}
        >
          {speech.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <button
          type="button"
          aria-label={play}
          title={play}
          disabled={busy || active || !voiceReady}
          onClick={replay}
        >
          <RotateCw size={17} />
        </button>
        <button
          type="button"
          aria-label={label}
          title={label}
          className="listen"
          aria-pressed={active}
          disabled={
            !active && (!speech.supported || busy || hasInput || !voiceReady)
          }
          onClick={active ? speech.stop : onListen}
        >
          {active ? <Square size={15} /> : <Mic size={17} />}
          <span>{active ? "Stop" : lang === "te-IN" ? "మాట్లాడు" : "Speak"}</span>
        </button>
      </div>
      <div role="status" className="voice-status">
        {listening ? (
          <>
            <span className="sound-bars" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            {speech.partial || "Listening…"}
          </>
        ) : active ? (
          "Speaking…"
        ) : (
          speech.notice ||
          (!speech.supported
            ? "Speech input unavailable. Type your request."
            : hasInput
              ? "Send or clear your text before speaking."
              : !speech.enabled
                ? lang === "te-IN"
                  ? "Chrome మీ మాటలను గుర్తించడానికి వాటిని సర్వర్‌కు పంపవచ్చు."
                  : "Chrome may send speech to its provider. Tap Speak to start."
                : fallback
                  ? "Telugu voice unavailable. Replay in English."
                  : "Tap the mic for each turn.")
        )}
      </div>
    </div>
  );
}
