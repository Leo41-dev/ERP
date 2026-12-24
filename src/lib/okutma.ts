/**
 * Okutulan ürün kodu. Barkod okuyucu ABD klavyesi gibi yazar; Windows'ta Türkçe Q klavye seçiliyken
 * etiketteki "YP-00012" ekrana "YP*00012" düşer. Rakamlardan oluşan barkodlar bundan etkilenmez.
 */
export const okutulanKod = (s: string) => s.trim().toUpperCase().replaceAll("*", "-");
