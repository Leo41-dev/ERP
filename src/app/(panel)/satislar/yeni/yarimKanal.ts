"use client";
/**
 * Yarım satış hem açık iş olarak ekranda hem tarayıcıda durur (elektrik kesilirse diye). Form bu bilgisayarda, bu ya da
 * başka bir program penceresinde hâlâ açıksa kayıttan geri açma önerilmez; aynı satış iki kez girilmesin.
 */
const KANAL = "erp-yarim-satis";

export function yarimSatisSahibi(yarimMi: () => boolean) {
  const k = new BroadcastChannel(KANAL);
  k.onmessage = (e) => { if (e.data === "var mı" && yarimMi()) k.postMessage("var"); };
  return () => k.close();
}

export function yarimSatisAcikMi(): Promise<boolean> {
  return new Promise((coz) => {
    const k = new BroadcastChannel(KANAL);
    const bitir = (v: boolean) => { clearTimeout(t); k.close(); coz(v); };
    const t = setTimeout(() => bitir(false), 300);
    k.onmessage = (e) => { if (e.data === "var") bitir(true); };
    k.postMessage("var mı");
  });
}
