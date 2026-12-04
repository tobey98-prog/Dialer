"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Kilde } from "./kilde";

const dagNavn = new Intl.DateTimeFormat("nb-NO", { weekday: "short", day: "numeric", month: "short" });
const klokke = new Intl.DateTimeFormat("nb-NO", { hour: "2-digit", minute: "2-digit" });
const valgtDag = new Intl.DateTimeFormat("nb-NO", { weekday: "long", day: "numeric", month: "long" });
const valgtTekst = new Intl.DateTimeFormat("nb-NO", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

const p = (n: number) => String(n).padStart(2, "0");
const tilDato = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;

/** De neste hverdagene, fra og med i dag. */
function kommendeDager(antall: number): { dato: string; navn: string }[] {
  const dager: { dato: string; navn: string }[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  for (let i = 0; dager.length < antall && i < 40; i++) {
    if (d.getDay() !== 0 && d.getDay() !== 6) {
      const navn = dagNavn.format(d);
      dager.push({ dato: tilDato(d), navn: i === 0 ? "I dag" : i === 1 ? "I morgen" : navn.charAt(0).toUpperCase() + navn.slice(1) });
    }
    d.setDate(d.getDate() + 1);
  }
  return dager;
}

/**
 * Velger møtetid slik man gjør i en bookingside: først dag, så en av de ledige
 * tidene den dagen. Tidene kommer fra kundens kalender når den er koblet til.
 */
export default function Motevelger({
  kilde,
  kandidatId,
  verdi,
  onVelg,
}: {
  kilde: Kilde;
  kandidatId: string;
  /** Valgt tidspunkt som ISO-tekst, eller tom. */
  verdi: string;
  onVelg: (iso: string) => void;
}) {
  const dager = useMemo(() => kommendeDager(10), []);
  const [dato, setDato] = useState(dager[0]?.dato ?? "");
  const [svar, setSvar] = useState<{ dato: string; tider: string[]; kilde: "kalender" | "standard" } | null>(null);
  const [egen, setEgen] = useState(false);
  // Har ikke selgeren valgt dag selv, hopper vi til neste dag når dagen i dag er full eller over.
  const valgtSelv = useRef(false);

  useEffect(() => {
    if (!dato) return;
    let aktiv = true;
    kilde
      .motetider(dato, kandidatId)
      .then((r) => {
        if (!aktiv) return;
        const neste = dager[1]?.dato;
        if (!r.tider.length && dato === dager[0]?.dato && !valgtSelv.current && neste) setDato(neste);
        else setSvar({ dato, ...r });
      })
      .catch(() => aktiv && setSvar({ dato, tider: [], kilde: "standard" }));
    return () => {
      aktiv = false;
    };
  }, [kilde, dato, kandidatId, dager]);

  const laster = svar?.dato !== dato;
  const valgt = verdi && !Number.isNaN(Date.parse(verdi)) ? new Date(verdi).toISOString() : "";

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1.5 text-sm font-medium">Dag</p>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {dager.map((d) => (
            <button
              key={d.dato}
              type="button"
              aria-pressed={d.dato === dato}
              onClick={() => {
                valgtSelv.current = true;
                setDato(d.dato);
              }}
              className={`shrink-0 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                d.dato === dato ? "border-[#0d1b16] bg-[#0d1b16] text-white" : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {d.navn}
            </button>
          ))}
        </div>
        <label className="mt-1.5 flex items-center gap-2 text-sm text-slate-600">
          Lenger fram
          <input
            type="date"
            min={dager[0]?.dato}
            value={dager.some((d) => d.dato === dato) ? "" : dato}
            onChange={(e) => {
              if (!e.target.value) return;
              valgtSelv.current = true;
              setDato(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
            aria-label="Velg en dato lenger fram"
          />
        </label>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium">
          Ledige tider{!dager.some((d) => d.dato === dato) && dato ? ` ${valgtDag.format(new Date(`${dato}T12:00:00`))}` : ""}
        </p>
        {laster ? (
          <p className="py-3 text-sm text-slate-500">Henter tider</p>
        ) : svar.tider.length ? (
          <div className="grid grid-cols-4 gap-1.5">
            {svar.tider.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === valgt}
                onClick={() => onVelg(t)}
                className={`rounded-lg border px-2 py-2 text-sm font-medium tabular-nums transition ${
                  t === valgt ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white hover:border-emerald-600"
                }`}
              >
                {klokke.format(new Date(t))}
              </button>
            ))}
          </div>
        ) : (
          <p className="py-3 text-sm text-slate-500">Ingen ledige tider denne dagen. Velg en annen dag, eller bruk Annet tidspunkt.</p>
        )}
        {!laster && svar.kilde === "standard" && svar.tider.length > 0 && (
          <p className="mt-1.5 text-xs text-slate-500">Kalenderen er ikke koblet til, så alle tider i arbeidstiden vises.</p>
        )}
      </div>

      {valgt && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">Valgt: {valgtTekst.format(new Date(valgt))}</p>}

      {egen ? (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Annet tidspunkt
          <input
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
            type="datetime-local"
            onChange={(e) => {
              const d = new Date(e.target.value);
              if (!Number.isNaN(d.getTime())) onVelg(d.toISOString());
            }}
          />
        </label>
      ) : (
        <button type="button" className="self-start text-sm text-slate-600 underline" onClick={() => setEgen(true)}>
          Annet tidspunkt
        </button>
      )}
    </div>
  );
}
