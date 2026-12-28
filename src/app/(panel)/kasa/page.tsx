import type { Suzgecler } from "@/lib/liste";
import { BolumSayfasi } from "../finans/BolumSayfasi";

export const metadata = { title: "Kasa" };

export default async function Kasa({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  return <BolumSayfasi bolum="kasa" p={await searchParams} />;
}
