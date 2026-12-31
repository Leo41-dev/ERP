/** Next'in sayfa parametrelerini (tekrarlı değerler dizi) URLSearchParams'a çevirir */
export function aramaParametreleri(p: Record<string, string | string[] | undefined>) {
  const s = new URLSearchParams();
  for (const [a, d] of Object.entries(p)) for (const x of Array.isArray(d) ? d : d === undefined ? [] : [d]) s.append(a, x);
  return s;
}
