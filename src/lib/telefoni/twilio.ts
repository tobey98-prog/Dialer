import "server-only";
import twilio from "twilio";
import { krev } from "@/lib/env";
import type { Innkommende, Oppringing, RingOpp, SamtaleHendelse, SamtaleStatus, TelefoniLeverandor } from "./typer";

// Twilio tillater bare bokstaver, tall og understrek i identiteten.
const tilIdentitet = (brukerId: string) => brukerId.replaceAll("-", "_");
const fraIdentitet = (identitet: string) => identitet.replace(/^client:/, "").replaceAll("_", "-");

const STATUS: Record<string, SamtaleStatus> = {
  initiated: "ringer",
  ringing: "ringer",
  "in-progress": "besvart",
  completed: "avsluttet",
  busy: "opptatt",
  "no-answer": "ikke_svar",
  failed: "feilet",
  canceled: "avsluttet",
};

/** Leser skjemadata og sjekker at meldingen faktisk kommer fra Twilio. */
async function lesSignert(request: Request, url: string): Promise<Record<string, string> | null> {
  const signatur = request.headers.get("x-twilio-signature");
  if (!signatur) return null;
  const skjema = await request.formData();
  const felter: Record<string, string> = {};
  for (const [navn, verdi] of skjema) if (typeof verdi === "string") felter[navn] = verdi;
  return twilio.validateRequest(krev("TWILIO_AUTH_TOKEN"), signatur, url, felter) ? felter : null;
}

function twiml(svar: { toString(): string }): Response {
  return new Response(svar.toString(), { headers: { "Content-Type": "text/xml; charset=utf-8" } });
}

export const twilioLeverandor: TelefoniLeverandor = {
  navn: "twilio",

  async lagKlientToken(brukerId) {
    const { AccessToken } = twilio.jwt;
    const token = new AccessToken(krev("TWILIO_ACCOUNT_SID"), krev("TWILIO_API_KEY_SID"), krev("TWILIO_API_KEY_SECRET"), {
      identity: tilIdentitet(brukerId),
      ttl: 3600,
    });
    token.addGrant(
      new AccessToken.VoiceGrant({ outgoingApplicationSid: krev("TWILIO_TWIML_APP_SID"), incomingAllow: true }),
    );
    return token.toJwt();
  },

  async tolkOppringing(request, url): Promise<Oppringing | null> {
    const felter = await lesSignert(request, url);
    if (!felter?.CallSid || !felter.From?.startsWith("client:") || !felter.kandidatId) return null;
    return {
      leverandorSamtaleId: felter.CallSid,
      brukerId: fraIdentitet(felter.From),
      kandidatId: felter.kandidatId,
    };
  },

  svarRingOpp({ til, fra, opptak, statusUrl }: RingOpp) {
    const svar = new twilio.twiml.VoiceResponse();
    const ring = svar.dial({
      callerId: fra,
      answerOnBridge: true,
      timeout: 30,
      ...(opptak
        ? { record: "record-from-answer-dual" as const, recordingStatusCallback: `${statusUrl}?type=opptak` }
        : {}),
    });
    ring.number(
      {
        statusCallback: statusUrl,
        statusCallbackMethod: "POST",
        statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      },
      til,
    );
    return twiml(svar);
  },

  svarAvvis(melding) {
    const svar = new twilio.twiml.VoiceResponse();
    svar.say({ language: "nb-NO" }, melding);
    svar.hangup();
    return twiml(svar);
  },

  async tolkInnkommende(request, url): Promise<Innkommende | null> {
    const felter = await lesSignert(request, url);
    if (!felter?.CallSid || !felter.From || !felter.To) return null;
    return {
      leverandorSamtaleId: felter.CallSid,
      fra: felter.From,
      til: felter.To,
      besvart: felter.DialCallStatus ? felter.DialCallStatus === "completed" : undefined,
      varighetSekunder: felter.DialCallDuration ? Number(felter.DialCallDuration) : undefined,
    };
  },

  svarTilSelger({ brukerId, samtaleId, etterUrl }) {
    const svar = new twilio.twiml.VoiceResponse();
    const klient = svar.dial({ timeout: 20, action: etterUrl, method: "POST", answerOnBridge: true }).client();
    klient.identity(tilIdentitet(brukerId));
    klient.parameter({ name: "samtaleId", value: samtaleId });
    return twiml(svar);
  },

  svarViderekoble({ til, fra, etterUrl }) {
    const svar = new twilio.twiml.VoiceResponse();
    svar.dial({ timeout: 25, action: etterUrl, method: "POST", callerId: fra, answerOnBridge: true }).number(til);
    return twiml(svar);
  },

  svarTom() {
    const svar = new twilio.twiml.VoiceResponse();
    svar.hangup();
    return twiml(svar);
  },

  async kobleNumre(numre, url) {
    const klient = twilio(krev("TWILIO_API_KEY_SID"), krev("TWILIO_API_KEY_SECRET"), { accountSid: krev("TWILIO_ACCOUNT_SID") });
    let antall = 0;
    for (const nummer of numre) {
      const [treff] = await klient.incomingPhoneNumbers.list({ phoneNumber: nummer, limit: 1 });
      if (!treff) continue;
      await klient.incomingPhoneNumbers(treff.sid).update({ voiceUrl: url, voiceMethod: "POST" });
      antall++;
    }
    return antall;
  },

  async avsluttSamtale(leverandorSamtaleId) {
    const klient = twilio(krev("TWILIO_API_KEY_SID"), krev("TWILIO_API_KEY_SECRET"), {
      accountSid: krev("TWILIO_ACCOUNT_SID"),
    });
    try {
      await klient.calls(leverandorSamtaleId).update({ status: "completed" });
    } catch (feil) {
      // 404 betyr at samtalen allerede er over. Det er ikke en feil for oss.
      if ((feil as { status?: number }).status !== 404) throw feil;
    }
  },

  async tolkStatus(request, url): Promise<SamtaleHendelse | null> {
    const felter = await lesSignert(request, url);
    if (!felter) return null;
    const tidspunkt = new Date().toISOString();

    // Opptak er ferdig: meldingen gjelder samtalen fra nettleseren (CallSid).
    if (felter.RecordingUrl && felter.RecordingStatus) {
      if (felter.RecordingStatus !== "completed" || !felter.CallSid) return null;
      return { leverandorSamtaleId: felter.CallSid, status: "avsluttet", opptakUrl: felter.RecordingUrl, tidspunkt };
    }

    // Status for samtalen ut til kandidaten. Den henger under samtalen fra nettleseren.
    const status = STATUS[felter.CallStatus];
    if (!status || !felter.ParentCallSid) return null;
    return {
      leverandorSamtaleId: felter.ParentCallSid,
      status,
      varighetSekunder: felter.CallDuration ? Number(felter.CallDuration) : undefined,
      tidspunkt,
    };
  },
};
