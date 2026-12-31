/** Uyumsoft'taki gelen faturayı, bilgisayardan seçilmiş XML dosyası gibi mevcut giriş formlarına verir (tarayıcıda çalışır) */
export async function gelenFaturaDosyasi(uuid: string): Promise<File> {
  const y = await fetch(`/efatura/xml?uuid=${encodeURIComponent(uuid)}`);
  if (!y.ok || !y.headers.get("content-type")?.includes("xml")) throw new Error(y.ok ? "Fatura alınamadı; sayfayı yenileyip tekrar deneyin." : await y.text());
  return new File([await y.blob()], `${uuid}.xml`, { type: "text/xml" });
}
