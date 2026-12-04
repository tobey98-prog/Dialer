"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/klient/supabase";
import { ekteKilde } from "./kilde";
import Ringemodus from "./ringemodus";

/**
 * Kommer selgeren fra CRM-en, ligger en engangskode etter # i adressen.
 * Den byttes mot en innlogging før ringesiden vises.
 */
export default function Ekte() {
  const [klar, setKlar] = useState(false);
  useEffect(() => {
    (async () => {
      const kode = new URLSearchParams(window.location.hash.slice(1)).get("kode");
      if (kode) {
        history.replaceState(null, "", window.location.pathname);
        try {
          const auth = supabase().auth;
          const forste = await auth.verifyOtp({ token_hash: kode, type: "email" });
          if (forste.error) await auth.verifyOtp({ token_hash: kode, type: "magiclink" });
        } catch {}
      }
      setKlar(true);
    })();
  }, []);
  return klar ? <Ringemodus kilde={ekteKilde} /> : null;
}
