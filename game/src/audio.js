// Sound, made on the spot with the Web Audio API: no audio files, nothing to load.
// The context is created lazily on the first sound (after a user gesture), and every
// call is guarded, so a browser without audio just plays silently.

export function createAudio() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
      if (AudioContextClass === undefined) return null;
      context = new AudioContextClass();
    } catch {
      context = null;
    }
    return context;
  }

  /** One short tone: frequency, seconds, shape and volume. */
  function tone(frequency, seconds, type, volume, when) {
    const audio = ensure();
    if (audio === null) return;
    try {
      if (audio.state === 'suspended') void audio.resume();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      const start = audio.currentTime + (when ?? 0);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + seconds + 0.05);
    } catch {
      // Audio is decoration: a failure here never stops the game.
    }
  }

  return {
    /** The scan beam's tick while it runs. */
    scanTick() {
      tone(880, 0.08, 'sine', 0.05, 0);
    },
    /** A discovery lands: two rising notes. */
    discover() {
      tone(523.25, 0.16, 'sine', 0.09, 0);
      tone(783.99, 0.28, 'sine', 0.09, 0.12);
    },
    /** A hull scrape: a low thud. */
    hit() {
      tone(110, 0.18, 'sawtooth', 0.08, 0);
    },
    /** Docking at the station: a soft welcome chime. */
    dock() {
      tone(392, 0.14, 'sine', 0.07, 0);
      tone(587.33, 0.2, 'sine', 0.07, 0.1);
    },
    /** The mission ends, won or lost: a short closing phrase. */
    over(won) {
      if (won) {
        tone(523.25, 0.2, 'sine', 0.09, 0);
        tone(659.25, 0.2, 'sine', 0.09, 0.16);
        tone(783.99, 0.34, 'sine', 0.09, 0.32);
      } else {
        tone(330, 0.25, 'triangle', 0.09, 0);
        tone(220, 0.4, 'triangle', 0.09, 0.2);
      }
    },
  };
}
