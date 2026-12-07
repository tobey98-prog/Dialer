import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import { db } from "@/lib/db/klient";
import { UTFALL, type Bruker, type Kandidat, type Kunde, type Nummer, type Ringeliste, type Samtale, type Utfall } from "@/lib/db/typer";
import { ApiFeil, ok, tekst } from "@/lib/api/svar";
import { nesteForsokTid } from "@/lib/regler/forsok";
import { sjekkRingetid } from "@/lib/regler/ringetid";
import { telefoni, type Oppringing, type SamtaleHendelse } from "@/lib/telefoni";
import { sendWebhook } from "@/lib/webhook";

/** Feltet i kandidatens data som selgeren kan dele køen etter. */
const GRUPPEFELT = "Bransje";

const FERDIGE_STATUSER = ["opptatt", "ikke_svar", "feilet", "avsluttet"];

/** Det selgeren får se om kandidaten. */
export function kandidatUt(k: Kandidat) {
  return {
    id: k.id,
    eksternId: k.ekstern_id,
    navn: k.navn,
    firma: k.firma,
    telefon: k.telefon,
    orgnr: k.orgnr,
    antallForsok: k.antall_forsok,
    sisteUtfall: k.siste_utfall,
    data: k.data,
  };
}

/** Gir selgeren neste kandidat i køen og låser den til selgeren. */
export async function hentNeste(bruker: Bruker, kunde: Kunde, ringelisteId: string, gruppe: string | null = null) {
  const ringetid = sjekkRingetid(kunde);
  if (!ringetid.tillatt) return { kandidat: null, grunn: ringetid.grunn };

  const rader = ok(
    await db().rpc("hent_neste_kandidat", { p_kunde: kunde.id, p_bruker: bruker.id, p_ringeliste: ringelisteId, p_felt: GRUPPEFELT, p_gruppe: gruppe }),
  ) as Kandidat[];
  if (!rader.length) return { kandidat: null, grunn: gruppe === null ? "Køen er tom akkurat nå." : "Ingen flere å ringe i denne bransjen akkurat nå." };
  return { kandidat: { ...kandidatUt(rader[0]), historikk: await historikk(rader[0].id) }, grunn: null };
}

/** Henter en bestemt kandidat, for eksempel en som har ringt tilbake. Samme regler som i køen. */
export async function hentBestemt(bruker: Bruker, kunde: Kunde, kandidatId: string) {
  const ringetid = sjekkRingetid(kunde);
  if (!ringetid.tillatt) return { kandidat: null, grunn: ringetid.grunn };
  const kandidat = ok(await db().from("kandidater").select("*").eq("id", kandidatId).eq("kunde_id", kunde.id).maybeSingle()) as Kandidat | null;
  if (!kandidat || kandidat.status === "sperret") return { kandidat: null, grunn: "Kandidaten kan ikke ringes." };
  const hinder = await kanRinges(kandidat);
  if (hinder) return { kandidat: null, grunn: hinder };
  const ferskLaas = !!kandidat.laast_tid && Date.parse(kandidat.laast_tid) > Date.now() - 30 * 60_000;
  if (kandidat.status === "laast" && kandidat.laast_av !== bruker.id && ferskLaas) {
    return { kandidat: null, grunn: "En kollega ringer denne akkurat nå." };
  }
  await slipp(bruker);
  const naa = new Date().toISOString();
  ok(await db().from("kandidater").update({ status: "laast", laast_av: bruker.id, laast_tid: naa, oppdatert: naa }).eq("id", kandidat.id));
  return { kandidat: { ...kandidatUt(kandidat), historikk: await historikk(kandidat.id) }, grunn: null };
}

/** Tidligere utfall på kandidaten, nyeste først, så selgeren vet hva som har skjedd før. */
export async function historikk(kandidatId: string) {
  const rader = ok(
    await db()
      .from("utfall")
      .select("utfall, notat, opprettet, brukere(navn), samtaler(varighet_sekunder)")
      .eq("kandidat_id", kandidatId)
      .order("opprettet", { ascending: false })
      .limit(10),
  ) as unknown as {
    utfall: Utfall;
    notat: string | null;
    opprettet: string;
    brukere: { navn: string } | null;
    samtaler: { varighet_sekunder: number | null } | null;
  }[];
  return rader.map((r) => ({
    utfall: r.utfall,
    notat: r.notat,
    tid: r.opprettet,
    selger: r.brukere?.navn ?? null,
    varighetSekunder: r.samtaler?.varighet_sekunder ?? null,
  }));
}

/** Oversikt over køen: hvor mange som kan ringes nå, og hvem som er de neste. */
export async function koOversikt(kunde: Kunde, ringelisteId: string, gruppe: string | null = null) {
  return ok(await db().rpc("ko_oversikt", { p_kunde: kunde.id, p_ringeliste: ringelisteId, p_felt: GRUPPEFELT, p_gruppe: gruppe }));
}

/**
 * Slipper kandidaten selgeren har låst, uten utfall. Den går tilbake i køen.
 * Fra det innebygde panelet settes den til ferdig, for der eier CRM-en køen.
 */
export async function slipp(bruker: Bruker, status: "ko" | "ferdig" = "ko") {
  ok(
    await db()
      .from("kandidater")
      .update({ status, laast_av: null, laast_tid: null, oppdatert: new Date().toISOString() })
      .eq("laast_av", bruker.id)
      .eq("status", "laast"),
  );
}

/** Reglene som gjelder den enkelte kandidaten. Samme regler som i hent_neste_kandidat. */
async function kanRinges(kandidat: Kandidat): Promise<string | null> {
  if (kandidat.reservert) return "Kandidaten er reservert mot telefonsalg.";
  const form = (kandidat.organisasjonsform ?? "").toUpperCase();
  if ((form === "ENK" || form === "PRIVAT") && !kandidat.reservasjon_sjekket) {
    return "Kandidaten er ikke sjekket mot Reservasjonsregisteret.";
  }
  const sperret = ok(
    await db().from("sperreliste").select("telefon").eq("kunde_id", kandidat.kunde_id).eq("telefon", kandidat.telefon).maybeSingle(),
  );
  return sperret ? "Nummeret står på sperrelisten." : null;
}

const LAAS_MINUTTER = 30;

/**
 * Innebygd bruk: CRM-en bestemmer hvem som ringes. Låser en bestemt kandidat
 * til selgeren, etter de samme reglene som gjelder i køen.
 */
export async function taKandidat(bruker: Bruker, kunde: Kunde, eksternId: string) {
  const ringetid = sjekkRingetid(kunde);
  if (!ringetid.tillatt) throw new ApiFeil(409, "utenfor_ringetid", ringetid.grunn);

  const kandidat = ok(
    await db().from("kandidater").select("*").eq("kunde_id", kunde.id).eq("ekstern_id", eksternId).maybeSingle(),
  ) as Kandidat | null;
  if (!kandidat) throw new ApiFeil(404, "ukjent_kandidat", "Kandidaten er ikke sendt til dialeren.");
  if (kandidat.status === "sperret") throw new ApiFeil(409, "sperret", "Kandidaten er tatt ut av ringing.");
  const hinder = await kanRinges(kandidat);
  if (hinder) throw new ApiFeil(409, "sperret", hinder);

  const ferskLaas = !!kandidat.laast_tid && Date.parse(kandidat.laast_tid) > Date.now() - LAAS_MINUTTER * 60_000;
  if (kandidat.status === "laast" && kandidat.laast_av !== bruker.id && ferskLaas) {
    throw new ApiFeil(409, "opptatt", "En kollega ringer denne akkurat nå.");
  }

  // Henger det igjen en låst kandidat fra før, går den tilbake i køen.
  await slipp(bruker);
  const naa = new Date().toISOString();
  ok(
    await db()
      .from("kandidater")
      .update({ status: "laast", laast_av: bruker.id, laast_tid: naa, oppdatert: naa })
      .eq("id", kandidat.id),
  );
  return kandidatUt(kandidat);
}

async function avsendernummer(kunde: Kunde, liste: Ringeliste | null): Promise<string | null> {
  const numre = ok(
    await db().from("numre").select("*").eq("kunde_id", kunde.id).eq("aktiv", true).eq("type", "utgaende"),
  ) as Nummer[];
  const valgt = numre.find((n) => n.id === liste?.nummer_id) ?? numre.find((n) => n.standard) ?? null;
  return valgt?.nummer ?? null;
}

/**
 * Nettleser-telefonen ber om en samtale. Her tas alle avgjørelser på serveren:
 * hvem som ringes, hvilket nummer som vises, og om det er lov å ringe nå.
 */
export async function startSamtale(o: Oppringing, statusUrl: string): Promise<Response> {
  const tlf = telefoni();
  const bruker = ok(await db().from("brukere").select("*").eq("id", o.brukerId).maybeSingle()) as Bruker | null;
  if (!bruker?.aktiv) return tlf.svarAvvis("Brukeren har ikke tilgang.");
  const kunde = ok(await db().from("kunder").select("*").eq("id", bruker.kunde_id).single()) as Kunde;

  const kandidat = ok(
    await db()
      .from("kandidater")
      .select("*")
      .eq("id", o.kandidatId)
      .eq("kunde_id", kunde.id)
      .eq("laast_av", bruker.id)
      .eq("status", "laast")
      .maybeSingle(),
  ) as Kandidat | null;
  if (!kandidat) return tlf.svarAvvis("Kandidaten er ikke tildelt deg.");

  const ringetid = sjekkRingetid(kunde);
  if (!ringetid.tillatt) return tlf.svarAvvis(ringetid.grunn);
  const hinder = await kanRinges(kandidat);
  if (hinder) return tlf.svarAvvis(hinder);

  const liste = ok(await db().from("ringelister").select("*").eq("id", kandidat.ringeliste_id).maybeSingle()) as Ringeliste | null;
  const fra = await avsendernummer(kunde, liste);
  if (!fra) return tlf.svarAvvis("Det er ikke satt opp noe avsendernummer.");
  const opptak = liste?.opptak ?? kunde.opptak_standard;

  const naa = new Date().toISOString();
  ok(
    await db().from("samtaler").insert({
      kunde_id: kunde.id,
      kandidat_id: kandidat.id,
      bruker_id: bruker.id,
      fra,
      til: kandidat.telefon,
      leverandor: tlf.navn,
      leverandor_samtale_id: o.leverandorSamtaleId,
      opptak,
    }),
  );
  ok(
    await db()
      .from("kandidater")
      .update({ antall_forsok: kandidat.antall_forsok + 1, siste_forsok: naa, oppdatert: naa })
      .eq("id", kandidat.id),
  );

  return tlf.svarRingOpp({ til: kandidat.telefon, fra, opptak, statusUrl });
}

export function samtaleUt(s: Samtale) {
  return {
    id: s.id,
    retning: s.retning,
    status: s.status,
    fra: s.fra,
    til: s.til,
    startet: s.startet,
    besvart: s.besvart,
    avsluttet: s.avsluttet,
    varighetSekunder: s.varighet_sekunder,
    opptakUrl: s.opptak_url,
  };
}

/** Oppdaterer samtaleloggen ut fra en statusmelding fra telefonileverandøren. */
export async function oppdaterSamtale(leverandor: string, h: SamtaleHendelse): Promise<void> {
  const samtale = ok(
    await db()
      .from("samtaler")
      .select("*")
      .eq("leverandor", leverandor)
      .eq("leverandor_samtale_id", h.leverandorSamtaleId)
      .maybeSingle(),
  ) as Samtale | null;
  if (!samtale) return;

  const endring: Partial<Samtale> = {};
  const varFerdig = FERDIGE_STATUSER.includes(samtale.status);
  if (h.opptakUrl) {
    endring.opptak_url = h.opptakUrl;
  } else if (!varFerdig) {
    if (h.status === "ringer") {
      if (samtale.status === "startet") endring.status = "ringer";
    } else if (h.status === "besvart") {
      endring.status = "besvart";
      endring.besvart = samtale.besvart ?? h.tidspunkt;
    } else {
      endring.status = h.status;
      endring.avsluttet = h.tidspunkt;
      endring.varighet_sekunder = h.varighetSekunder ?? 0;
    }
  }
  if (!Object.keys(endring).length) return;

  const oppdatert = ok(await db().from("samtaler").update(endring).eq("id", samtale.id).select("*").single()) as Samtale;
  const naaFerdig = FERDIGE_STATUSER.includes(oppdatert.status);
  if (naaFerdig && (!varFerdig || h.opptakUrl)) {
    after(async () => {
      const kunde = ok(await db().from("kunder").select("*").eq("id", oppdatert.kunde_id).single()) as Kunde;
      const kandidat = oppdatert.kandidat_id
        ? (ok(await db().from("kandidater").select("id, ekstern_id").eq("id", oppdatert.kandidat_id).maybeSingle()) as Pick<Kandidat, "id" | "ekstern_id"> | null)
        : null;
      const bruker = oppdatert.bruker_id
        ? (ok(await db().from("brukere").select("id, navn, epost").eq("id", oppdatert.bruker_id).maybeSingle()) as Pick<Bruker, "id" | "navn" | "epost"> | null)
        : null;
      await sendWebhook(kunde, "samtale.avsluttet", {
        kandidat: kandidat && { id: kandidat.id, eksternId: kandidat.ekstern_id },
        brukerId: oppdatert.bruker_id,
        bruker,
        samtale: samtaleUt(oppdatert),
      });
    });
  }
}

/** En id på UUID-form som alltid blir den samme for samme innhold. */
function stabilId(innhold: string): string {
  const h = createHash("sha256").update(innhold).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function tidspunkt(v: unknown, felt: string): string | null {
  if (v == null || v === "") return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new ApiFeil(400, "ugyldig_tid", `${felt} er ikke et gyldig tidspunkt.`);
  return d.toISOString();
}

/**
 * Selgeren lagrer utfallet. Samtalen legges på automatisk, kandidaten får ny
 * status, og utfallet sendes til CRM-en.
 */
export async function registrerUtfall(bruker: Bruker, kunde: Kunde, inn: Record<string, unknown>) {
  const utfall = inn.utfall as Utfall;
  if (!UTFALL.includes(utfall)) throw new ApiFeil(400, "ugyldig_utfall", `utfall må være en av: ${UTFALL.join(", ")}.`);
  const ringTilbakeTid = tidspunkt(inn.ringTilbakeTid, "ringTilbakeTid");
  const moteTid = tidspunkt(inn.moteTid, "moteTid");
  if (utfall === "ring_tilbake" && !ringTilbakeTid) {
    throw new ApiFeil(400, "mangler_tid", "ringTilbakeTid må fylles ut når utfallet er ring tilbake.");
  }

  // Et booket møte må ha nok til at CRM-en kan lage møtet og sende bekreftelse.
  const felt: Record<string, string> = {};
  if (utfall === "mote_booket") {
    const mote = (inn.mote ?? {}) as Record<string, unknown>;
    const kontakt = tekst(mote.kontaktperson);
    const epost = tekst(mote.epost)?.toLowerCase();
    if (!moteTid || Date.parse(moteTid) <= Date.now()) {
      throw new ApiFeil(400, "mangler_motetid", "Velg et tidspunkt for møtet fram i tid.");
    }
    if (!kontakt || !epost || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(epost)) {
      throw new ApiFeil(400, "mangler_kontakt", "Fyll ut kontaktperson og en gyldig e-postadresse for møtet.");
    }
    felt.kontaktperson = kontakt;
    felt.epost = epost;
    const mobil = tekst(mote.mobil);
    if (mobil) felt.mobil = mobil;
    felt.motetype = ["video", "telefon", "fysisk"].includes(String(mote.motetype)) ? String(mote.motetype) : "video";
  }

  const kandidat = ok(
    await db()
      .from("kandidater")
      .select("*")
      .eq("id", String(inn.kandidatId ?? ""))
      .eq("kunde_id", kunde.id)
      .eq("laast_av", bruker.id)
      .eq("status", "laast")
      .maybeSingle(),
  ) as Kandidat | null;
  if (!kandidat) throw new ApiFeil(409, "ikke_din_kandidat", "Kandidaten er ikke tildelt deg lenger.");

  // Siste samtale selgeren hadde med kandidaten i denne økten.
  const samtale = ok(
    await db()
      .from("samtaler")
      .select("*")
      .eq("kandidat_id", kandidat.id)
      .eq("bruker_id", bruker.id)
      .gte("startet", kandidat.laast_tid ?? new Date(0).toISOString())
      .order("startet", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as Samtale | null;

  let status: Kandidat["status"] = "ferdig";
  if (utfall === "ring_tilbake") status = "ring_tilbake";
  else if (utfall === "ikke_svar" && kandidat.antall_forsok < kunde.maks_forsok) status = "ko";

  // Samme møte sendt på nytt skal gi samme id, så CRM-en ikke lager det to ganger.
  const id =
    utfall === "mote_booket"
      ? stabilId(`${kandidat.id}|${kandidat.laast_tid}|${moteTid}|${felt.epost}`)
      : randomUUID();
  const notat = tekst(inn.notat);
  const hendelse = {
    id,
    utfall,
    notat,
    ringTilbakeTid,
    moteTid,
    felt,
    registrert: new Date().toISOString(),
    kandidat: { id: kandidat.id, eksternId: kandidat.ekstern_id, telefon: kandidat.telefon, status, antallForsok: kandidat.antall_forsok },
    bruker: { id: bruker.id, navn: bruker.navn, epost: bruker.epost },
    samtale: samtale && samtaleUt(samtale),
  };

  // Et møte bekreftes av CRM-en før det lagres, så selgeren får vite det mens
  // kunden ennå er på tråden hvis tiden er opptatt. Svarkode 409 eller 422 betyr avvist.
  let advarsel: string | null = null;
  if (utfall === "mote_booket") {
    const svar = await sendWebhook(kunde, "utfall.registrert", hendelse, { timeoutMs: 25_000 });
    if (svar.kode === 409 || svar.kode === 422) {
      throw new ApiFeil(409, "avvist_av_crm", svar.melding ?? "Møtet ble ikke godtatt. Velg en annen tid.");
    }
    if (svar.sendt && !svar.levert) advarsel = "Utfallet er lagret, men møtet ble ikke bekreftet av CRM-en. Sjekk at møtet ligger der.";
  }

  // Automatisk avslutning: legg på hvis samtalen fortsatt er i gang.
  if (samtale && !FERDIGE_STATUSER.includes(samtale.status)) {
    try {
      await telefoni().avsluttSamtale(samtale.leverandor_samtale_id);
    } catch (e) {
      console.error("Kunne ikke legge på samtalen", e);
    }
  }

  ok(
    await db().from("utfall").insert({
      id,
      kunde_id: kunde.id,
      kandidat_id: kandidat.id,
      samtale_id: samtale?.id ?? null,
      bruker_id: bruker.id,
      utfall,
      notat,
      ring_tilbake_tid: ringTilbakeTid,
      mote_tid: moteTid,
      felt,
    }),
  );

  ok(
    await db()
      .from("kandidater")
      .update({
        status,
        siste_utfall: utfall,
        ring_tilbake_tid: utfall === "ring_tilbake" ? ringTilbakeTid : null,
        // Svarte ikke: neste forsøk spres til et annet tidspunkt, se nesteForsokTid.
        ringte_tilbake: null,
        neste_tidligst: utfall === "ikke_svar" && status === "ko" ? nesteForsokTid(new Date(), kandidat.antall_forsok, kunde).toISOString() : null,
        laast_av: null,
        laast_tid: null,
        oppdatert: new Date().toISOString(),
      })
      .eq("id", kandidat.id),
  );

  if (utfall !== "mote_booket") after(() => sendWebhook(kunde, "utfall.registrert", hendelse).then(() => {}));

  return { id, kandidatStatus: status, advarsel };
}
