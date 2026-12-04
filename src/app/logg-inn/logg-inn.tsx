"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/klient/supabase";
import { PRODUKTNAVN } from "@/lib/produkt";

type Modus = "logg-inn" | "glemt" | "nytt-passord";

const felt = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-base outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:focus:border-neutral-100";
const knapp = "w-full rounded-lg bg-neutral-900 px-4 py-2.5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900";

export default function LoggInn() {
  const router = useRouter();
  const [modus, setModus] = useState<Modus>("logg-inn");
  const [epost, setEpost] = useState("");
  const [passord, setPassord] = useState("");
  const [melding, setMelding] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [venter, setVenter] = useState(false);

  useEffect(() => {
    // Lenker fra invitasjon og glemt passord lander her med en økt i adressen.
    const fraLenke = /type=(invite|recovery)/.test(window.location.hash);
    let abonnement: { unsubscribe(): void } | undefined;
    try {
      const { data } = supabase().auth.onAuthStateChange((hendelse, okt) => {
        if (hendelse === "PASSWORD_RECOVERY" || (fraLenke && okt)) setModus("nytt-passord");
        else if (hendelse === "INITIAL_SESSION" && okt) router.replace("/ring");
      });
      abonnement = data.subscription;
    } catch (e) {
      const melding = (e as Error).message;
      queueMicrotask(() => setFeil(melding));
    }
    return () => abonnement?.unsubscribe();
  }, [router]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setFeil(null);
    setMelding(null);
    setVenter(true);
    try {
      const auth = supabase().auth;
      if (modus === "logg-inn") {
        const { error } = await auth.signInWithPassword({ email: epost, password: passord });
        if (error) throw new Error("Feil e-post eller passord.");
        router.replace("/ring");
      } else if (modus === "glemt") {
        const { error } = await auth.resetPasswordForEmail(epost, { redirectTo: `${window.location.origin}/logg-inn` });
        if (error) throw new Error("Kunne ikke sende e-post. Prøv igjen om litt.");
        setMelding("Hvis adressen finnes hos oss, har du fått en e-post med lenke for å velge nytt passord.");
      } else {
        if (passord.length < 10) throw new Error("Passordet må ha minst 10 tegn.");
        const { error } = await auth.updateUser({ password: passord });
        if (error) throw new Error("Kunne ikke lagre passordet. Be om en ny lenke og prøv igjen.");
        router.replace("/ring");
      }
    } catch (e) {
      setFeil((e as Error).message);
    } finally {
      setVenter(false);
    }
  }

  const tittel = { "logg-inn": "Logg inn", glemt: "Glemt passord", "nytt-passord": "Velg passord" }[modus];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 px-6 py-16">
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-neutral-500">{PRODUKTNAVN}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{tittel}</h1>
      </div>
      <form onSubmit={send} className="flex flex-col gap-4">
        {modus !== "nytt-passord" && (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            E-post
            <input className={felt} type="email" autoComplete="email" required value={epost} onChange={(e) => setEpost(e.target.value)} />
          </label>
        )}
        {modus !== "glemt" && (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {modus === "nytt-passord" ? "Nytt passord" : "Passord"}
            <input
              className={felt}
              type="password"
              autoComplete={modus === "nytt-passord" ? "new-password" : "current-password"}
              required
              value={passord}
              onChange={(e) => setPassord(e.target.value)}
            />
          </label>
        )}
        {feil && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{feil}</p>}
        {melding && <p role="status" className="text-sm text-neutral-600 dark:text-neutral-400">{melding}</p>}
        <button className={knapp} disabled={venter}>
          {venter ? "Vent litt" : modus === "glemt" ? "Send lenke" : modus === "nytt-passord" ? "Lagre passord" : "Logg inn"}
        </button>
      </form>
      {modus !== "nytt-passord" && (
        <button
          type="button"
          className="self-start text-sm text-neutral-600 underline dark:text-neutral-400"
          onClick={() => {
            setModus(modus === "glemt" ? "logg-inn" : "glemt");
            setFeil(null);
            setMelding(null);
          }}
        >
          {modus === "glemt" ? "Tilbake til innlogging" : "Glemt passord?"}
        </button>
      )}
    </main>
  );
}
