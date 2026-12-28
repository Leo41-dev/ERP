import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { denemeMi } from "@/lib/deneme";
import { GirisFormu } from "./GirisFormu";

export const dynamic = "force-dynamic";

export default async function GirisSayfasi() {
  return <GirisFormu ad={await uygulamaAdi()} deneme={denemeMi()} />;
}
