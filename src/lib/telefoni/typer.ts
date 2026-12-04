// Telefonimodulen: dialer-motoren snakker bare med dette grensesnittet.
// Twilio er første leverandør. Andre (46elks, Telnyx, egen SIP-trunk) kan
// legges til senere uten at resten av systemet endres.

export type SamtaleStatus = "ringer" | "besvart" | "opptatt" | "ikke_svar" | "feilet" | "avsluttet";

export interface StartSamtale {
  /** Kunden (tenant) samtalen tilhører. */
  kundeId: string;
  /** Selgeren som ringer, koblet til nettleser-telefonen. */
  brukerId: string;
  /** Nummeret som ringes, i E.164-format (+47...). */
  til: string;
  /** Avsendernummeret den som blir ringt ser. */
  fra: string;
  /** Om samtalen skal tas opp. Av som standard. */
  opptak?: boolean;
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
  /** Starter en utgående samtale og returnerer leverandørens samtale-id. */
  startSamtale(input: StartSamtale): Promise<{ leverandorSamtaleId: string }>;
  /** Legger på en pågående samtale. */
  avsluttSamtale(leverandorSamtaleId: string): Promise<void>;
  /** Sjekker signaturen på en webhook og oversetter den til en felles hendelse. */
  tolkWebhook(request: Request): Promise<SamtaleHendelse | null>;
}
