import "server-only";
import type { Prisma } from "@prisma/client";
import { yetkiVar, type Yetkili } from "./yetki";

/** Kişinin görebildiği görevler: kendine verilenler ve kendi verdikleri; yetkisi varsa hepsi */
export const gorevSuzgeci = (k: Yetkili): Prisma.GorevWhereInput => (yetkiVar(k, "gorev.tumu") ? {} : { OR: [{ kisiId: k.id }, { verenId: k.id }] });
export const gorevKisisi = (k: Yetkili) => ({ id: k.id, tumu: yetkiVar(k, "gorev.tumu") });
export const ACIK_GOREV = { bitis: null, iptalZamani: null } satisfies Prisma.GorevWhereInput;
export const GOREV_ICERIK = {
  kisi: { select: { adSoyad: true } }, veren: { select: { adSoyad: true } }, cari: { select: { id: true, unvan: true, telefon: true } }, servis: { select: { id: true, servisNo: true, belgeNo: true } },
} satisfies Prisma.GorevInclude;
