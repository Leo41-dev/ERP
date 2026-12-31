import { paraYaz } from "@/lib/bicim";

/** dar: dar ekranda yön tutarın altına iner. Carinin bakiyesi (borç − alacak): tutar ve yönü. Artı bakiye carinin bize borcudur. */
export function BakiyeTutari({ tutar, birim = "TRY", dar }: { dar?: boolean; tutar: number; birim?: "TRY" | "USD" | "EUR" }) {
  const yon = tutar > 0.004 ? "borçlu" : tutar < -0.004 ? "alacaklı" : "";
  return <span className={`font-medium tabular-nums ${yon === "borçlu" ? "text-red-600" : yon ? "text-green-700" : "text-zinc-500"}`}>{paraYaz(Math.abs(tutar), birim)}{yon && (dar ? <span className="block text-xs font-normal 2xl:inline 2xl:text-sm 2xl:font-medium"> {yon}</span> : ` ${yon}`)}</span>;
}
