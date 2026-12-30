import { belgeKimligi } from "@/lib/belgeKimligi";
import { KimlikGorunumu } from "./KimlikGorunumu";

export { BelgeLogosu } from "./KimlikGorunumu";

/** Yazdırılan belgelerin sol üst köşesi: logo, başlık, unvan, adres ve vergi bilgisi. Yeni belge de bunu kullanır. */
export async function BelgeKimligi({ firmaId, boy = "normal", logo }: { firmaId: number | null; boy?: "normal" | "kucuk"; logo?: boolean }) {
  return <KimlikGorunumu kimlik={await belgeKimligi(firmaId)} boy={boy} logo={logo} />;
}
