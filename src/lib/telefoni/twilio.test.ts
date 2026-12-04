import twilio from "twilio";
import { beforeAll, describe, expect, it } from "vitest";
import { twilioLeverandor } from "./twilio";

const TOKEN = "test-token-finnes-ikke-hos-twilio";
const URL_TALE = "https://dialer.test/api/telefoni/twilio/tale";
const URL_STATUS = "https://dialer.test/api/telefoni/twilio/status";
const BRUKER = "0a1b2c3d-1111-2222-3333-444455556666";

function melding(url: string, felter: Record<string, string>, signer = true): Request {
  const signatur = signer ? twilio.getExpectedTwilioSignature(TOKEN, url, felter) : "feil";
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": signatur },
    body: new URLSearchParams(felter),
  });
}

beforeAll(() => {
  process.env.TWILIO_AUTH_TOKEN = TOKEN;
});

describe("twilio", () => {
  const felter = { CallSid: "CA123", From: `client:${BRUKER.replaceAll("-", "_")}`, kandidatId: "k1" };

  it("leser en signert oppringing og finner brukeren", async () => {
    expect(await twilioLeverandor.tolkOppringing(melding(URL_TALE, felter), URL_TALE)).toEqual({
      leverandorSamtaleId: "CA123",
      brukerId: BRUKER,
      kandidatId: "k1",
    });
  });

  it("avviser feil signatur og meldinger uten signatur", async () => {
    expect(await twilioLeverandor.tolkOppringing(melding(URL_TALE, felter, false), URL_TALE)).toBeNull();
    const uten = new Request(URL_TALE, { method: "POST", body: new URLSearchParams(felter) });
    expect(await twilioLeverandor.tolkOppringing(uten, URL_TALE)).toBeNull();
  });

  it("avviser en melding som er signert for en annen adresse", async () => {
    expect(await twilioLeverandor.tolkOppringing(melding(URL_STATUS, felter), URL_TALE)).toBeNull();
  });

  it("oversetter status til felles hendelser", async () => {
    const svar = await twilioLeverandor.tolkStatus(
      melding(URL_STATUS, { CallSid: "CAbarn", ParentCallSid: "CA123", CallStatus: "completed", CallDuration: "42" }),
      URL_STATUS,
    );
    expect(svar).toMatchObject({ leverandorSamtaleId: "CA123", status: "avsluttet", varighetSekunder: 42 });
    const ikkeSvar = await twilioLeverandor.tolkStatus(
      melding(URL_STATUS, { CallSid: "CAbarn", ParentCallSid: "CA123", CallStatus: "no-answer" }),
      URL_STATUS,
    );
    expect(ikkeSvar?.status).toBe("ikke_svar");
  });

  it("leser ferdig opptak", async () => {
    const url = `${URL_STATUS}?type=opptak`;
    const svar = await twilioLeverandor.tolkStatus(
      melding(url, { CallSid: "CA123", RecordingStatus: "completed", RecordingUrl: "https://api.twilio.com/opptak" }),
      url,
    );
    expect(svar).toMatchObject({ leverandorSamtaleId: "CA123", opptakUrl: "https://api.twilio.com/opptak" });
  });

  it("ringer opp med riktig avsender, uten opptak som standard", async () => {
    const xml = await twilioLeverandor
      .svarRingOpp({ til: "+4722334455", fra: "+4721000000", opptak: false, statusUrl: URL_STATUS })
      .text();
    expect(xml).toContain('callerId="+4721000000"');
    expect(xml).toContain(">+4722334455</Number>");
    expect(xml).toContain(`statusCallback="${URL_STATUS}"`);
    expect(xml).not.toContain("record");
  });

  it("tar opp når opptak er valgt", async () => {
    const xml = await twilioLeverandor
      .svarRingOpp({ til: "+4722334455", fra: "+4721000000", opptak: true, statusUrl: URL_STATUS })
      .text();
    expect(xml).toContain('record="record-from-answer-dual"');
  });

  it("lager klienttoken med brukerens identitet", async () => {
    Object.assign(process.env, {
      TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32),
      TWILIO_API_KEY_SID: "SK" + "0".repeat(32),
      TWILIO_API_KEY_SECRET: "hemmelig-testverdi",
      TWILIO_TWIML_APP_SID: "AP" + "0".repeat(32),
    });
    const jwt = await twilioLeverandor.lagKlientToken(BRUKER);
    const innhold = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
    expect(innhold.grants.identity).toBe(BRUKER.replaceAll("-", "_"));
    expect(innhold.grants.voice.outgoing.application_sid).toBe("AP" + "0".repeat(32));
    expect(innhold.grants.voice.incoming).toBeUndefined();
  });
});
