/** Müşteri seçilmeden yapılan satışların bağlandığı ortak kart; üzerine borç ya da kişisel bilgi yazılmaz */
export const PERAKENDE = "PERAKENDE MÜŞTERİ";
export const perakendeMi = (c: { unvan: string; tckn: string | null; vkn: string | null }) => c.unvan === PERAKENDE && !c.tckn && !c.vkn;
