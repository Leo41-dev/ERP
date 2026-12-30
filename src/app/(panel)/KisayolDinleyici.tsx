"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { kisayolBul, type Kisayol } from "@/lib/kisayol";

/** Kaydedince başka ekrana geçen formlar: gönderildiği halde aynı ekrandaysak kayıt olmamıştır, yazılanlar korunur */
const KAYIT_SAYFASI = /\/(yeni|fatura|duzenle)$/;
const aramaKutusu = () => document.querySelector<HTMLInputElement>('main form[role="search"] input[name="q"]');

/** F tuşlarını dinler. Açık pencerede çalışmaz; ekranda kaydedilmemiş yazı varsa ayrılmadan sorar. */
export function KisayolDinleyici({ liste }: { liste: Kisayol[] }) {
  const router = useRouter();
  const yol = usePathname();
  // yazı yazılan kayıt formu; ekran değişince form sayfadan kalkar, üstte pencere açılınca kalır
  const yazilan = useRef<Element | null>(null);
  const odakla = useRef<string | null>(null);
  const sonTus = useRef(-Infinity);

  useEffect(() => {
    if (odakla.current === yol) {
      odakla.current = null;
      aramaKutusu()?.focus();
    }
  }, [yol]);

  useEffect(() => {
    // arama kutuları (role="search") kayıt değildir
    const kayitFormu = (e: Event) => (e.target as Element).closest?.('main form:not([role="search"])') ?? null;
    const yazildi = (e: Event) => { yazilan.current = kayitFormu(e) ?? yazilan.current; };
    const gonderildi = (e: Event) => { if (kayitFormu(e) === yazilan.current && !KAYIT_SAYFASI.test(location.pathname)) yazilan.current = null; };
    const tus = (e: KeyboardEvent) => {
      const oncekiTusMs = e.timeStamp - sonTus.current;
      sonTus.current = e.timeStamp;
      const hedef = e.target instanceof Element ? e.target : null;
      const k = kisayolBul(liste, e, {
        pencereAcik: !!document.querySelector("dialog[open]"),
        secimde: !!hedef?.matches('select, input[type="date"]'),
        oncekiTusMs,
      });
      // tuş bizimse tarayıcının kendi işi (F1 yardım, F3 bul) pencere açıkken de olmasın
      if (!k) { if (/^F[137]$/.test(e.key) && !e.altKey && !e.ctrlKey) e.preventDefault(); return; }
      e.preventDefault();
      if (k.href.startsWith("#")) { const kutu = document.getElementById(k.href.slice(1)) as HTMLInputElement | null; kutu?.focus(); kutu?.select(); return; }
      if (location.pathname === k.href) { if (k.odakla) aramaKutusu()?.select(); return; }
      if (!k.pencere && yazilan.current?.isConnected && !confirm("Yazdıklarınız kaydedilmedi. Bu ekrandan çıkılsın mı?")) return;
      if (k.odakla) odakla.current = k.href;
      router.push(k.href);
    };
    document.addEventListener("input", yazildi);
    document.addEventListener("submit", gonderildi);
    window.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("input", yazildi);
      document.removeEventListener("submit", gonderildi);
      window.removeEventListener("keydown", tus);
    };
  }, [liste, router]);
  return null;
}
