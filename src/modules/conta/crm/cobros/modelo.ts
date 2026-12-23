// src/modules/conta/crm/cobros/modelo.ts
//
// C7a · El tablero del embudo «Cobros» (plan «Enero de Anny desde Sumied», maqueta aprobada por Julio el 17/12). Una tarjeta
// por nota de cargo; la mueve la base (20261217T0920_02yr8f_c7a_embudo_cobros) con lo que ya pasa en Cobros. Aquí solo se
// ordena lo leído: columnas por paso, cifras de arriba y tarjetas paradas. Núcleo puro: se prueba sin base ni navegador
// (tests/unit/modules/conta/crm/cobros/modelo.test.ts). La pantalla es la pestaña «Cobros» de «Embudos» (EMB1).

export interface PasoCobro { id: string; clave: string; nombre: string; orden: number; color: string | null; dias_max: number | null; cierre: 'ganado' | 'perdido' | null }

export interface TarjetaCobro {
  id: string; titulo: string; importe: number | null; paso_id: string | null; paso_desde: string; responsable_id: string | null; party_id: string | null
  datos: { recibo_id?: string; company_id?: string; numero?: string; mes?: string; cargo_el?: string | null; motivo?: string | null }
}

export interface TareaDeTarjeta { id?: string; registro_id: string; titulo: string; responsable_id: string | null; vence_at: string | null }

export interface Columna { paso: PasoCobro; tarjetas: (TarjetaCobro & { dias: number; parada: boolean; tarea: TareaDeTarjeta | null })[]; totalCent: number }

export interface Cifras { notas: number; totalCent: number; cobradoCent: number; pendienteCent: number; devueltas: number }

const DIA = 86_400_000
const cent = (n: number | null | undefined) => Math.round((n ?? 0) * 100)
/** Lo cobrado: las columnas que cierran ganando (Cobrado y Cerrado). Lo anulado no cuenta en nada. */
const cobrada = (p: PasoCobro | undefined) => p?.cierre === 'ganado'
/** El grupo del recobro: lo que se ha devuelto y aún no se ha cobrado. */
export const RECOBRO = ['devuelto', 'aviso_1', 'aviso_2_3', 'suspendido'] as const

/** La próxima tarea de cada tarjeta: la que antes vence; las que no tienen fecha, detrás. */
export function proximas(tareas: readonly TareaDeTarjeta[]): Map<string, TareaDeTarjeta> {
  const r = new Map<string, TareaDeTarjeta>()
  const cuando = (t: TareaDeTarjeta) => (t.vence_at ? new Date(t.vence_at).getTime() : Infinity)
  for (const t of tareas) { const otra = r.get(t.registro_id); if (!otra || cuando(t) < cuando(otra)) r.set(t.registro_id, t) }
  return r
}

/** Las tarjetas de una empresa y un mes, por paso y en orden; dentro de cada columna, primero la que más días lleva. */
export function columnas(pasos: readonly PasoCobro[], tarjetas: readonly TarjetaCobro[], tareas: readonly TareaDeTarjeta[], ahora: Date): Columna[] {
  const tareaDe = proximas(tareas)
  return [...pasos].sort((a, b) => a.orden - b.orden).map((paso) => {
    const suyas = tarjetas.filter((t) => t.paso_id === paso.id).map((t) => {
      const dias = Math.max(0, Math.floor((ahora.getTime() - new Date(t.paso_desde).getTime()) / DIA))
      return { ...t, dias, parada: paso.dias_max != null && dias > paso.dias_max, tarea: tareaDe.get(t.id) ?? null }
    }).sort((a, b) => b.dias - a.dias || a.titulo.localeCompare(b.titulo, 'es'))
    return { paso, tarjetas: suyas, totalCent: suyas.reduce((s, t) => s + cent(t.importe), 0) }
  })
}

/** Lo de arriba: notas (sin las anuladas), total, cobrado, pendiente y cuántas están en recobro. */
export function cifras(pasos: readonly PasoCobro[], tarjetas: readonly TarjetaCobro[]): Cifras {
  const porId = new Map(pasos.map((p) => [p.id, p]))
  let notas = 0, totalCent = 0, cobradoCent = 0, devueltas = 0
  for (const t of tarjetas) {
    const p = t.paso_id ? porId.get(t.paso_id) : undefined
    if (p?.cierre === 'perdido') continue
    notas++
    totalCent += cent(t.importe)
    if (cobrada(p)) cobradoCent += cent(t.importe)
    if (p && (RECOBRO as readonly string[]).includes(p.clave)) devueltas++
  }
  return { notas, totalCent, cobradoCent, pendienteCent: totalCent - cobradoCent, devueltas }
}

/** Los meses que tienen notas, del más nuevo al más viejo («2027-01»). */
export function mesesDe(tarjetas: readonly TarjetaCobro[]): string[] {
  return [...new Set(tarjetas.map((t) => t.datos.mes).filter((m): m is string => !!m && /^\d{4}-\d{2}$/.test(m)))].sort().reverse()
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2027-01» → «enero 2027». */
export const nombreMes = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : m)

/** «53,00 €». */
export const euros = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`

/** El cliente, sin el número de la nota del título («NC-2027-00012 · Cliente» → «Cliente»). */
export const clienteDe = (t: Pick<TarjetaCobro, 'titulo' | 'datos'>) =>
  (t.datos.numero && t.titulo.startsWith(`${t.datos.numero} · `) ? t.titulo.slice(t.datos.numero.length + 3) : t.titulo)

/** «04/01». */
export const diaMes = (f: string | null | undefined) => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : null)
