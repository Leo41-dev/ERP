import type { NextConfig } from "next";

/**
 * Güvenlik başlıkları. Masaüstü sürümü yerel ağda http ile çalıştığı için HSTS ve upgrade-insecure-requests bilerek yok:
 * eklenirse diğer bilgisayarlar programı açamaz. İnternete https ile açılan kurulumda HSTS'yi ters vekil (proxy) ekler.
 */
const GUVENLIK_BASLIKLARI = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Next sayfa verisini satır içi betikle taşır; geliştirmede ayrıca eval kullanır
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'self'", // tarayıcının PDF görüntüleyicisi
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  // masaüstü paketi (npm run masaustu:derle) bağımsız sunucu çıktısı ister; normal kurulum değişmez
  ...(process.env.ERP_MASAUSTU_DERLE === "1" ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  headers: async () => [{ source: "/:yol*", headers: GUVENLIK_BASLIKLARI }],
  // Banka ve kasa tek ekranken kullanılan adresler (yer imleri); hesap kartı kendi bölümüne yönlenir
  redirects: async () => [
    { source: "/finans", destination: "/kasa", permanent: false },
    { source: "/finans/cariler", destination: "/tahsilat/cariler", permanent: false },
    { source: "/finans/:id(\\d+)", destination: "/kasa/:id", permanent: false },
  ],
  experimental: {
    // tedarikçi e-Fatura XML'leri gömülü PDF/XSLT nedeniyle birkaç MB olabiliyor
    serverActions: { bodySizeLimit: "20mb" },
  },
};

export default nextConfig;
