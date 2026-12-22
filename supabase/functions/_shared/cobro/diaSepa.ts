// supabase/functions/_shared/cobro/diaSepa.ts
//
// Días hábiles de SEPA (TARGET2, como _conta_dia_sepa de la base). Lo usan el cuadre del cobro, «Trabajo extra» y su aviso.

function pascua(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${y}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}
export const masDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
export function esHabilSepa(iso: string): boolean {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay()
  if (dow === 0 || dow === 6) return false
  const md = iso.slice(5)
  if (['01-01', '05-01', '12-25', '12-26'].includes(md)) return false
  const p = pascua(Number(iso.slice(0, 4)))
  return iso !== masDias(p, -2) && iso !== masDias(p, 1)
}
/** Días hábiles de SEPA después de `desde` hasta `hasta` incluido (0 si hasta ≤ desde). */
export function habilesEntre(desde: string, hasta: string): number {
  let n = 0
  for (let d = masDias(desde, 1); d <= hasta; d = masDias(d, 1)) if (esHabilSepa(d)) n++
  return n
}
/** El día hábil de SEPA `n` días hábiles después de `desde`. */
export function sumarHabiles(desde: string, n: number): string {
  let d = desde
  for (let k = 0; k < n; ) { d = masDias(d, 1); if (esHabilSepa(d)) k++ }
  return d
}

/** ¿Deja el día de cargo los dos días hábiles de margen? La misma regla que conta_extra_nota_candado. */
export const dejaMargenDeCargo = (hoy: string, cargoEl: string): boolean => cargoEl >= sumarHabiles(hoy, 2)
