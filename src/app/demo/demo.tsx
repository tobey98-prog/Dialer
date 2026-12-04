"use client";

import { useState } from "react";
import Ringemodus from "@/app/ring/ringemodus";
import { lagDemoKilde } from "./demo-kilde";

export default function Demo() {
  const [kilde] = useState(lagDemoKilde);
  return <Ringemodus kilde={kilde} />;
}
