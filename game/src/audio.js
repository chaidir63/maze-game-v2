"use strict";
/* Tiny sound effects, synthesized with WebAudio. No audio files, no
   network. The context is created on the first user gesture, so a staged
   screenshot stays silent. */

function makeAudio() {
  return { ctx: null };
}

function audioContext(audio) {
  if (!audio.ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audio.ctx = new Ctor();
  }
  if (audio.ctx.state === "suspended") audio.ctx.resume();
  return audio.ctx;
}

function playTone(audio, freq, ms, type, gainValue) {
  try {
    const ctx = audioContext(audio);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue || 0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
  } catch (err) {
    /* Headless or blocked audio: the game plays on silently. */
  }
}

function playEventSound(audio, eventName) {
  if (eventName === "step") playTone(audio, 320, 60, "triangle", 0.02);
  if (eventName === "ember") playTone(audio, 880, 120, "sine", 0.05);
  if (eventName === "torch") playTone(audio, 520, 160, "sine", 0.05);
  if (eventName === "key") {
    playTone(audio, 660, 120, "sine", 0.06);
    setTimeout(() => playTone(audio, 990, 180, "sine", 0.06), 110);
  }
  if (eventName === "trap") playTone(audio, 140, 220, "sawtooth", 0.07);
  if (eventName === "locked") playTone(audio, 220, 120, "square", 0.04);
  if (eventName === "exit") {
    playTone(audio, 523, 140, "sine", 0.06);
    setTimeout(() => playTone(audio, 784, 220, "sine", 0.06), 130);
  }
}
