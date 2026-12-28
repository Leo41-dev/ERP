import type { Suzgecler } from "@/lib/liste";
import { BolumSayfasi } from "../finans/BolumSayfasi";

export const metadata = { title: "Banka" };

export default async function Banka({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  return <BolumSayfasi bolum="banka" p={await searchParams} />;
}
