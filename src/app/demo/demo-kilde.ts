"use client";

// Demo av ringesiden. Alle navn, firma og numre er oppdiktet, og ingen blir ringt.

import type { Kandidat, Kilde, Ko, Linje, Tall, UtfallId } from "@/app/ring/kilde";

interface DemoKandidat extends Kandidat {
  ringTilbake?: string;
  ferdig?: boolean;
}

const lag = (
  nr: number,
  navn: string,
  firma: string,
  data: Record<string, unknown>,
  historikk: Kandidat["historikk"] = [],
): DemoKandidat => ({
  id: `demo-${nr}`,
  navn,
  firma,
  telefon: `+47220000${String(nr).padStart(2, "0")}`,
  orgnr: `9990000${String(nr).padStart(2, "0")}`,
  antallForsok: historikk.length,
  sisteUtfall: historikk[0]?.utfall ?? null,
  data,
  historikk,
});

const iGaar = new Date(Date.now() - 26 * 3600_000).toISOString();

function nyListe(): DemoKandidat[] {
  return [
    lag(1, "Kari Eksempel", "Eksempel Regnskap AS", { Bransje: "Regnskap", Ansatte: 12, Sted: "Oslo", Kilde: "Demo" }, [
      { utfall: "ring_tilbake", notat: "Satt i møte. Ba oss ringe igjen etter lunsj.", tid: iGaar, selger: "Demo Selger", varighetSekunder: 41 },
    ]),
    lag(2, "Ola Testesen", "Testesen Bygg AS", { Bransje: "Bygg og anlegg", Ansatte: 34, Sted: "Drammen" }),
    lag(3, "Nora Prøve", "Prøve Tannklinikk AS", { Bransje: "Helse", Ansatte: 8, Sted: "Bergen" }, [
      { utfall: "ikke_svar", notat: null, tid: iGaar, selger: "Demo Selger", varighetSekunder: 0 },
    ]),
    lag(4, "Jonas Fiktiv", "Fiktiv Transport AS", { Bransje: "Transport", Ansatte: 21, Sted: "Trondheim" }),
    lag(5, "Ingrid Mønster", "Mønster Eiendom AS", { Bransje: "Eiendom", Ansatte: 6, Sted: "Stavanger" }),
    lag(6, "Henrik Dummy", "Dummy Elektro AS", { Bransje: "Elektro", Ansatte: 15, Sted: "Tromsø" }),
    lag(7, "Silje Utkast", "Utkast Reklame AS", { Bransje: "Markedsføring", Ansatte: 9, Sted: "Oslo" }),
    lag(8, "Magnus Skisse", "Skisse Arkitekter AS", { Bransje: "Arkitektur", Ansatte: 18, Sted: "Kristiansand" }),
    lag(9, "Thea Modell", "Modell Frisør AS", { Bransje: "Frisør", Ansatte: 5, Sted: "Fredrikstad" }),
    lag(10, "Emil Kladd", "Kladd Rør AS", { Bransje: "Rørlegger", Ansatte: 11, Sted: "Bodø" }),
  ];
}

export function lagDemoKilde(): Kilde {
  let liste = nyListe();
  let aktiv: DemoKandidat | null = null;
  let status: string | null = null;
  let runde = 0;
  let svarTid = 0;
  const tall: Tall = { samtaler: 0, svar: 0, moter: 0, ringetidSekunder: 0 };
  const klokker: ReturnType<typeof setTimeout>[] = [];
  const stopp = () => klokker.splice(0).forEach(clearTimeout);

  const klare = () => liste.filter((k) => !k.ferdig && !k.ringTilbake && k !== aktiv);

  return {
    demo: true,
    meg: async () => ({
      bruker: { id: "demo", navn: "Demo Selger", rolle: "selger" },
      kunde: { navn: "404AI" },
      ringetid: { tillatt: true, grunn: null },
      ringelister: [{ id: "demo", navn: "Demoliste", iKo: klare().length }],
    }),
    tall: async () => ({ ...tall }),
    ko: async (): Promise<Ko> => ({
      grupper: [
        { navn: "handel", klare: 6 },
        { navn: "handverk", klare: 3 },
        { navn: "", klare: 1 },
      ],
      klare: klare().length,
      venter: liste.filter((k) => k.ringTilbake).length,
      kommende: klare()
        .slice(0, 8)
        .map((k) => ({ id: k.id, navn: k.navn, firma: k.firma, telefon: k.telefon, antallForsok: k.antallForsok, ringTilbake: false })),
      tilbakeringinger: liste
        .filter((k) => k.ringTilbake)
        .map((k) => ({ id: k.id, navn: k.navn, firma: k.firma, tid: k.ringTilbake as string })),
    }),
    async neste() {
      if (!klare().length) liste = nyListe(); // demoen går aldri tom
      aktiv = klare()[0];
      return { kandidat: aktiv, grunn: null };
    },
    async ring(): Promise<Linje> {
      stopp();
      status = "ringer";
      tall.samtaler++;
      runde++;
      let lytter = () => {};
      let lukket = false;
      const lukk = (ny: string) => {
        if (lukket) return;
        lukket = true;
        stopp();
        if (status === "besvart") tall.ringetidSekunder += Math.round((Date.now() - svarTid) / 1000);
        status = ny;
        lytter();
      };
      // Hver tredje samtale blir ikke besvart, resten svarer etter noen sekunder.
      if (runde % 3 === 0) klokker.push(setTimeout(() => lukk("ikke_svar"), 6000));
      else {
        klokker.push(
          setTimeout(() => {
            status = "besvart";
            svarTid = Date.now();
            tall.svar++;
          }, 3000),
        );
      }
      return {
        leggPaa: () => lukk("avsluttet"),
        demp: () => {},
        tast: () => {},
        naarLukket: (l) => {
          lytter = l;
        },
      };
    },
    status: async () => status,
    async utfall(inn) {
      stopp();
      const k = aktiv;
      if (!k) return;
      if (status === "besvart") tall.ringetidSekunder += Math.round((Date.now() - svarTid) / 1000);
      status = null;
      if (inn.utfall === "mote_booket") tall.moter++;
      k.historikk = [
        { utfall: inn.utfall as UtfallId, notat: inn.notat || null, tid: new Date().toISOString(), selger: "Demo Selger", varighetSekunder: null },
        ...k.historikk,
      ];
      k.antallForsok++;
      k.sisteUtfall = inn.utfall;
      if (inn.utfall === "ring_tilbake" && inn.ringTilbakeTid) k.ringTilbake = inn.ringTilbakeTid;
      else if (inn.utfall === "ikke_svar") liste = [...liste.filter((x) => x !== k), k]; // bakerst i køen
      else k.ferdig = true;
      aktiv = null;
    },
    async logg() {
      const for_ = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      return {
        tapte: [{ id: "t1", navn: "Henrik Dummy", firma: "Dummy Elektro AS", telefon: "+4722000006", tid: for_(4) }],
        samtaler: [
          { id: "s1", tid: for_(6), innkommende: false, navn: "Silje Utkast", firma: "Utkast Reklame AS", selger: "Demo Selger", min: true, utfall: "mote_booket" as const, status: "avsluttet", sekunder: 312 },
          { id: "s2", tid: for_(14), innkommende: false, navn: "Magnus Skisse", firma: "Skisse Arkitekter AS", selger: "Anna Eksempel", min: false, utfall: "ikke_svar" as const, status: "ikke_svar", sekunder: 0 },
          { id: "s3", tid: for_(21), innkommende: true, navn: "Thea Modell", firma: "Modell Frisør AS", selger: "Demo Selger", min: true, utfall: "ring_tilbake" as const, status: "avsluttet", sekunder: 95 },
          { id: "s4", tid: for_(33), innkommende: false, navn: "Jonas Fiktiv", firma: "Fiktiv Transport AS", selger: "Anna Eksempel", min: false, utfall: "nei_takk" as const, status: "avsluttet", sekunder: 48 },
        ],
        team: [
          { id: "b1", navn: "Demo Selger", status: "ledig" as const, hvem: null, samtaler: 12 },
          { id: "b2", navn: "Anna Eksempel", status: "samtale" as const, hvem: "Prøve Tannklinikk AS", samtaler: 17 },
          { id: "b3", navn: "Ola Testesen", status: "ringer" as const, hvem: "Testesen Bygg AS", samtaler: 9 },
          { id: "b4", navn: "Kari Prøve", status: "borte" as const, hvem: null, samtaler: 0 },
        ],
      };
    },
    async motetider(dato) {
      // Halvtimer fra 09 til 15, med noen opptatt, så valget ser ekte ut.
      const tider: string[] = [];
      for (let t = 9 * 60; t < 15 * 60; t += 30) {
        const d = new Date(`${dato}T00:00:00`);
        d.setMinutes(t);
        if (d.getTime() > Date.now() && (t / 30) % 4 !== 1) tider.push(d.toISOString());
      }
      return { tider, kilde: "kalender" as const };
    },
    async slipp() {
      stopp();
      aktiv = null;
      status = null;
    },
    loggUt: async () => {},
    avslutt: stopp,
  };
}
