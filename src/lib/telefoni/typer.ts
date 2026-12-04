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
  /** Sjekker signaturen på en statusmelding og oversetter den til en felles hendelse. */
  tolkStatus(request: Request, url: string): Promise<SamtaleHendelse | null>;
}
