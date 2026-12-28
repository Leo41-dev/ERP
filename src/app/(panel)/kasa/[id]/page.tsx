import { HesapKarti, type HesapKartiProps } from "../../finans/HesapKarti";

export default function KasaKarti(p: HesapKartiProps) {
  return <HesapKarti bolum="kasa" {...p} />;
}
