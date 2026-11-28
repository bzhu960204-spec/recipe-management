/**
 * Timer alerts (design §4.3): every channel fires at once so at least one is noticed; each one that the
 * platform lacks (vibration on iOS, notifications outside an installed PWA, muted audio) is skipped.
 */

let audio: AudioContext | null = null;

/** Browsers only allow sound after a user gesture; call this from the click that starts a timer. */
export function unlockAudio() {
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audio ??= new Ctor();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}

/** Two short rising tones, generated so no audio asset has to ship. */
function chime() {
  if (!audio) return;
  const start = audio.currentTime;
  [880, 1320].forEach((frequency, index) => {
    const oscillator = audio!.createOscillator();
    const gain = audio!.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    const at = start + index * 0.22;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    oscillator.connect(gain).connect(audio!.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.22);
  });
}

const RING_EVERY_MS = 2000;
const RING_FOR_MS = 60_000;
let ringTimer: number | null = null;
let ringUntil = 0;

/** Repeats the chime and vibration every 2 s until stopped, for at most a minute. */
export function startRinging() {
  ringUntil = Date.now() + RING_FOR_MS;
  if (ringTimer !== null) return;
  const ring = () => {
    if (Date.now() > ringUntil) {
      stopRinging();
      return;
    }
    chime();
    navigator.vibrate?.([300, 150, 300]);
  };
  ring();
  ringTimer = window.setInterval(ring, RING_EVERY_MS);
}

export function stopRinging() {
  if (ringTimer !== null) window.clearInterval(ringTimer);
  ringTimer = null;
}

export function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

export async function requestNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

/** System notification, only when the page is hidden (the in-page banner covers the visible case). */
export function notifyIfHidden(title: string, body: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted' || !document.hidden) return;
  try {
    new Notification(title, { body, tag: 'kl-timer', icon: '/icon-192.png' });
  } catch {
    // Some mobile browsers only allow notifications from a service worker; the banner still shows.
  }
}
