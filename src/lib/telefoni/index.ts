import "server-only";
import { twilioLeverandor } from "./twilio";
import type { TelefoniLeverandor } from "./typer";

/** Leverandøren som brukes nå. Byttes her når flere kommer til. */
export function telefoni(): TelefoniLeverandor {
  return twilioLeverandor;
}

export type * from "./typer";
