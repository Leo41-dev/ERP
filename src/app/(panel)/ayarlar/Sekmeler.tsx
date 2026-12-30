"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Ayar bölümleri: her modül kendi sekmesinde. Yeni modül (teknik servis vb.) buraya bir satır ve kendi sayfasıyla eklenir. */
export const AYAR_BOLUMLERI = [
  { href: "/ayarlar", ad: "Genel", yollar: ["/ayarlar"] },
  { href: "/ayarlar/satis", ad: "Satış", yollar: ["/ayarlar/satis", "/ayarlar/hedefler"] },
  { href: "/ayarlar/akis", ad: "İş akışı ve izinler", yollar: ["/ayarlar/akis"] },
  { href: "/ayarlar/stok", ad: "Stok", yollar: ["/ayarlar/stok"] },
  { href: "/ayarlar/araclar", ad: "Araçlar", yollar: ["/ayarlar/araclar"] },
  { href: "/ayarlar/finans", ad: "Finans", yollar: ["/ayarlar/finans"] },
  { href: "/ayarlar/belgeler", ad: "Belge serileri", yollar: ["/ayarlar/belgeler"] },
  { href: "/ayarlar/yazdirma", ad: "Yazdırılan belgeler", yollar: ["/ayarlar/yazdirma"] },
  { href: "/ayarlar/efatura", ad: "E-fatura", yollar: ["/ayarlar/efatura"] },
  { href: "/ayarlar/servis", ad: "Teknik servis", yollar: ["/ayarlar/servis"] },
  { href: "/ayarlar/sms", ad: "SMS", yollar: ["/ayarlar/sms"] },
  { href: "/ayarlar/personel", ad: "Personel", yollar: ["/ayarlar/personel"] },
  { href: "/ayarlar/kullanicilar", ad: "Kullanıcılar", yollar: ["/ayarlar/kullanicilar"] },
  { href: "/ayarlar/kisayollar", ad: "Kısayol tuşları", yollar: ["/ayarlar/kisayollar"] },
  { href: "/ayarlar/lisans", ad: "Lisans", yollar: ["/ayarlar/lisans"] },
];

export function AyarSekmeleri({ ayarlar, kullanicilar }: { ayarlar: boolean; kullanicilar: boolean }) {
  const yol = usePathname();
  const aktif = AYAR_BOLUMLERI.find((b) => b.yollar.some((y) => (y === "/ayarlar" ? yol === y : yol.startsWith(y))))?.href;
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-zinc-200">
      {AYAR_BOLUMLERI.filter((b) => (b.href === "/ayarlar/kullanicilar" ? kullanicilar : ayarlar)).map((b) => (
        <Link
          key={b.href}
          href={b.href}
          className={`-mb-px whitespace-nowrap border-b-2 px-2.5 py-2 text-sm ${b.href === aktif ? "border-marka font-medium text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}
        >
          {b.ad}
        </Link>
      ))}
    </nav>
  );
}
