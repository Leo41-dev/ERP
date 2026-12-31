"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { GENEL_ARAMA, kisayolBul, PENCEREDE, type Kisayol } from "@/lib/kisayol";

/** Kaydedince başka ekrana geçen formlar: gönderildiği halde aynı ekrandaysak kayıt olmamıştır, yazılanlar korunur */
const KAYIT_SAYFASI = /\/(yeni|fatura|duzenle)$/;
/** Açılınca imleci listenin arama kutusuna götüren ekranlar */
const ARAMAYLA = "/musteriler";
const aramaKutusu = () => document.querySelector<HTMLInputElement>('main form[role="search"] input[name="q"]');

/** F tuşlarını dinler. Arkası kilitli pencerede çalışmaz; ekranda, açık iş olarak korunmayan kaydedilmemiş yazı varsa ayrılmadan sorar. */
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
      // basılı tutulan Shift sürekli tuş olayı üretir; okuyucu süresi ona göre ölçülmez
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      const oncekiTusMs = e.timeStamp - sonTus.current;
      sonTus.current = e.timeStamp;
      const hedef = e.target instanceof Element ? e.target : null;
      // Ctrl + Enter: yazılan formun Kaydet düğmesi. Arama kutularında bir şey yapmaz.
      if (e.key === "Enter" && e.ctrlKey && !e.altKey && !e.shiftKey) {
        const dugme = hedef?.closest('form:not([role="search"])')?.querySelector<HTMLButtonElement>("button[type=submit]:not(:disabled)");
        if (dugme && !e.repeat) { e.preventDefault(); dugme.click(); }
        return;
      }
      const k = kisayolBul(liste, e, {
        pencereAcik: !!document.querySelector("dialog.kilitli[open]"),
        secimde: !!hedef?.matches('select, input[type="date"]'),
        oncekiTusMs,
      });
      // tuş bizimse tarayıcının kendi işi (F1 yardım, F3 bul, F6 adres çubuğu, F7 imleç) pencere açıkken de olmasın
      if (!k) { if (/^F[1367]$/.test(e.key) && !e.altKey && !e.ctrlKey) e.preventDefault(); return; }
      e.preventDefault();
      if (k.href.startsWith("#")) { const kutu = document.getElementById(k.href.slice(1)) as HTMLInputElement | null; kutu?.focus(); kutu?.select(); return; }
      const odaklanir = k.href === ARAMAYLA;
      if (odaklanir && location.pathname === k.href) { aramaKutusu()?.select(); return; }
      if (location.pathname + location.search === k.href) return;
      if (!PENCEREDE.has(k.href.split("?")[0]) && yazilan.current?.isConnected && !yazilan.current.closest("[data-is]") && !confirm("Yazdıklarınız kaydedilmedi. Bu ekrandan çıkılsın mı?")) return;
      if (odaklanir) odakla.current = k.href;
      // üst çubuk ekranla birlikte yenilenmez; imleç arama kutusunda kalmasın
      if (hedef?.id === GENEL_ARAMA) (hedef as HTMLInputElement).blur();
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
