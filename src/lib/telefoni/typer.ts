// Telefonimodulen: dialer-motoren snakker bare med dette grensesnittet.
// Twilio er første leverandør. Andre (46elks, Telnyx, egen SIP-trunk) kan
// legges til senere uten at resten av systemet endres.
//
// Flyten for en utgående samtale:
//   1. Nettleseren henter et klienttoken og kobler seg til som telefon.
//   2. Nettleseren ber om en samtale til en kandidat. Leverandøren spør
//      dialeren hva som skal skje (tolkOppringing).
//   3. Dialeren sjekker reglene og svarer med nummeret som skal ringes
//      (svarRingOpp) eller avviser (svarAvvis).
//   4. Leverandøren melder fra om status underveis (tolkStatus).

export type SamtaleStatus = "ringer" | "besvart" | "opptatt" | "ikke_svar" | "feilet" | "avsluttet";

/** En forespørsel fra nettleser-telefonen om å ringe en kandidat. */
export interface Oppringing {
  leverandorSamtaleId: string;
  /** Selgeren som ringer. */
  brukerId: string;
  /** Kandidaten selgeren vil ringe. Nummeret slås opp på serveren, aldri i nettleseren. */
  kandidatId: string;
}

export interface RingOpp {
  /** Nummeret som ringes, i E.164-format (+47...). */
  til: string;
  /** Avsendernummeret den som blir ringt ser. */
  fra: string;
  /** Om samtalen skal tas opp. Av som standard. */
  opptak: boolean;
  /** Adressen leverandøren sender statusoppdateringer til. */
  statusUrl: string;
}

export interface SamtaleHendelse {
  leverandorSamtaleId: string;
  status: SamtaleStatus;
  varighetSekunder?: number;
  opptakUrl?: string;
  tidspunkt: string;
}

/** En samtale inn til et av numrene våre, eller et svar på hvordan forsøket på å sette den over gikk. */
export interface Innkommende {
  leverandorSamtaleId: string;
  /** Nummeret til den som ringer, i E.164-format. */
  fra: string;
  /** Nummeret vårt som ble ringt. */
  til: string;
  /** Satt i meldingen etter et forsøk: svarte noen, og hvor lenge varte samtalen. */
  besvart?: boolean;
  varighetSekunder?: number;
}

export interface TelefoniLeverandor {
  navn: string;
  /** Lager et kortlevd token som nettleseren bruker for å koble seg til som telefon. */
  lagKlientToken(brukerId: string): Promise<string>;
  /** Sjekker signaturen og leser en forespørsel om utgående samtale. Null hvis ugyldig. */
  tolkOppringing(request: Request, url: string): Promise<Oppringing | null>;
  /** Svaret som får leverandøren til å ringe opp kandidaten. */
  svarRingOpp(input: RingOpp): Response;
  /** Svaret som avviser samtalen. Meldingen leses opp for selgeren. */
  svarAvvis(melding: string): Response;
  /** Legger på en pågående samtale. */
  avsluttSamtale(leverandorSamtaleId: string): Promise<void>;
  /** Sjekker signaturen og leser en innkommende samtale. Null hvis ugyldig. */
  tolkInnkommende(request: Request, url: string): Promise<Innkommende | null>;
  /** Ringer i nettleseren til selgeren. etterUrl får beskjed om hvordan det gikk. */
  svarTilSelger(input: { brukerId: string; samtaleId: string; etterUrl: string }): Response;
  /** Setter samtalen over til et vanlig telefonnummer. */
  svarViderekoble(input: { til: string; fra: string; etterUrl: string }): Response;
  /** Avslutter uten å si noe. */
  svarTom(): Response;
  /** Peker numrene våre hos leverandøren til adressen for innkommende samtaler. Gir antall numre som ble koblet. */
  kobleNumre(numre: string[], url: string): Promise<number>;
  /** Sjekker signaturen på en statusmelding og oversetter den til en felles hendelse. */
  tolkStatus(request: Request, url: string): Promise<SamtaleHendelse | null>;
}
