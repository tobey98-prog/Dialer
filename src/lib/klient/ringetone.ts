"use client";

/**
 * Summetone mens det ringer hos den vi ringer til (425 Hz, ett sekund på og
 * fire av, slik den lyder i Norge). Uten den er det stille i headsettet fram
 * til noen svarer. Gir tilbake en funksjon som stopper tonen.
 */
export function startRingetone(): () => void {
  const Lyd = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Lyd) return () => {};
  let ctx: AudioContext;
  try {
    ctx = new Lyd();
  } catch {
    return () => {};
  }
  const tone = ctx.createOscillator();
  const styrke = ctx.createGain();
  tone.frequency.value = 425;
  styrke.gain.value = 0;
  tone.connect(styrke).connect(ctx.destination);
  tone.start();

  const pip = () => {
    const naa = ctx.currentTime;
    styrke.gain.cancelScheduledValues(naa);
    styrke.gain.setValueAtTime(0, naa);
    styrke.gain.linearRampToValueAtTime(0.07, naa + 0.03);
    styrke.gain.setValueAtTime(0.07, naa + 1);
    styrke.gain.linearRampToValueAtTime(0, naa + 1.03);
  };
  void ctx.resume().catch(() => {});
  pip();
  const klokke = setInterval(pip, 5000);

  return () => {
    clearInterval(klokke);
    try {
      tone.stop();
    } catch {}
    void ctx.close().catch(() => {});
  };
}
