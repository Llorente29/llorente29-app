// supabase/functions/_shared/cobro/reintento.ts
//
// C6 (17/12/2026) · VOLVER A PASAR EL CARGO DEVUELTO DE UNA NOTA DE CARGO. Puro: lo usan el servidor (conta-cobro,
// «pasar_de_nuevo») y la pantalla (Revisar el cobro), con las mismas reglas, para que lo que se elige sea lo que sale.
// Decidido por Julio (16/12 9:47): el reintento del devuelto, OTRO día; cargo a cargo, nunca dos el mismo día.
//   · El día: un día hábil de SEPA (TARGET2: ni sábado ni domingo, ni 1/1, Viernes Santo, Lunes de Pascua, 1/5, 25/12 ni
//     26/12), desde pasado mañana y como mucho a 30 días; distinto del día en que se devolvió y de cualquier otro cargo
//     vivo del mismo mandato. GoCardless puede retrasarlo si su banco necesita más plazo: lo dice al contestar.
//   · Con la cuenta real, la persona confirma la nota, el día y el importe, y el servidor lo vuelve a comparar.

export const MAX_DIAS_REINTENTO = 30

const iso = (d: Date) => d.toISOString().slice(0, 10)
const fecha = (s: string) => new Date(`${s}T12:00:00Z`)
const masDias = (s: string, n: number) => { const d = fecha(s); d.setUTCDate(d.getUTCDate() + n); return iso(d) }

/** El domingo de Pascua (algoritmo anónimo gregoriano), como _conta_pascua de la base. */
export function pascua(anio: number): string {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** ¿Día hábil de SEPA? El mismo calendario que _conta_dia_sepa. */
export function esDiaSepa(dia: string): boolean {
  const d = fecha(dia)
  const sem = d.getUTCDay()
  if (sem === 0 || sem === 6) return false
  if (['01-01', '05-01', '12-25', '12-26'].includes(dia.slice(5))) return false
  const p = pascua(Number(dia.slice(0, 4)))
  return dia !== masDias(p, -2) && dia !== masDias(p, 1)
}

/** El primer día que se ofrece: el primer día hábil de SEPA desde pasado mañana que no esté ocupado. */
export function primerDiaLibre(hoy: string, ocupados: readonly string[], devueltoEl: string | null): string | null {
  for (let n = 2; n <= MAX_DIAS_REINTENTO; n++) {
    const d = masDias(hoy, n)
    if (esDiaSepa(d) && !ocupados.includes(d) && d !== devueltoEl) return d
  }
  return null
}

export type DiaDeReintento = { ok: true; dia: string } | { ok: false; porque: string }

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** ¿Vale ese día para volver a pasar el cargo? Si no, por qué, en palabras. */
export function diaDeReintento(p: { dia: unknown; hoy: string; ocupados: readonly string[]; cargadoEl: string | null }): DiaDeReintento {
  const dia = typeof p.dia === 'string' ? p.dia : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(fecha(dia).getTime()) || iso(fecha(dia)) !== dia) return { ok: false, porque: 'Falta el día en que se vuelve a pasar (AAAA-MM-DD).' }
  if (dia < masDias(p.hoy, 2)) return { ok: false, porque: `El ${ddmm(dia)} es muy pronto: GoCardless necesita al menos dos días. Elige desde el ${ddmm(masDias(p.hoy, 2))}.` }
  if (dia > masDias(p.hoy, MAX_DIAS_REINTENTO)) return { ok: false, porque: `El ${ddmm(dia)} es muy tarde: como mucho, a ${MAX_DIAS_REINTENTO} días.` }
  if (!esDiaSepa(dia)) return { ok: false, porque: `El ${ddmm(dia)} no es día hábil para los bancos (fin de semana o festivo SEPA). Elige otro.` }
  if (dia === p.cargadoEl) return { ok: false, porque: `El ${ddmm(dia)} es el día del cargo devuelto: se vuelve a pasar otro día.` }
  if (p.ocupados.includes(dia)) return { ok: false, porque: `El ${ddmm(dia)} ya tiene otro cargo de este cliente: nunca dos el mismo día. Elige otro.` }
  return { ok: true, dia }
}

/** Con la cuenta real, lo que confirmó la persona tiene que ser lo que sale: la nota, el día y el importe. */
export function reintentoConfirmado(confirmar: unknown, sale: { nota: string; dia: string; cent: number }): boolean {
  const c = (confirmar ?? {}) as { nota?: unknown; dia?: unknown; cent?: unknown }
  return c.nota === sale.nota && c.dia === sale.dia && Number(c.cent) === sale.cent
}

/** Los días que se pueden elegir en la pantalla: los que da por buenos diaDeReintento, de pasado mañana a 30 días. */
export function diasElegibles(hoy: string, o: { ocupados: readonly string[]; cargadoEl: string | null }): string[] {
  const out: string[] = []
  for (let n = 2; n <= MAX_DIAS_REINTENTO; n++) {
    const dia = masDias(hoy, n)
    if (diaDeReintento({ dia, hoy, ocupados: o.ocupados, cargadoEl: o.cargadoEl }).ok) out.push(dia)
  }
  return out
}
