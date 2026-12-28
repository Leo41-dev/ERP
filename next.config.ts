import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // masaüstü paketi (npm run masaustu:derle) bağımsız sunucu çıktısı ister; normal kurulum değişmez
  ...(process.env.ERP_MASAUSTU_DERLE === "1" ? { output: "standalone" as const } : {}),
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
