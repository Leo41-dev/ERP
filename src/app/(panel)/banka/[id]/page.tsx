import { HesapKarti, type HesapKartiProps } from "../../finans/HesapKarti";

export default function BankaKarti(p: HesapKartiProps) {
  return <HesapKarti bolum="banka" {...p} />;
}
