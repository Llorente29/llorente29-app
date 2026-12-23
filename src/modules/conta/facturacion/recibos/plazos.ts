// src/modules/conta/facturacion/recibos/plazos.ts
//
// RS4 (Julio, 19/12) · Lo puro del pago a plazos: el reparto que se propone, lo que se escribe en euros y por qué un plan aún no
// se puede guardar. La base comprueba lo mismo (conta_recobro_plan_crear).
import type { PlanPlazos } from '@/modules/conta/services/cobrosService'

export interface Plazo { fecha: string; cent: number }

const sumar = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10)

/** n pagos iguales cada 30 días desde hoy; los céntimos que sobran, al primero. */
export function repartir(total: number, n: number, hoy: string): Plazo[] {
  const parte = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => ({ fecha: sumar(hoy, i * 30), cent: i === 0 ? total - parte * (n - 1) : parte }))
}

/** «43,70» o «43.70» → 4370. Null si no es un importe. */
export function aCentimos(texto: string): number | null {
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(texto.trim())
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null
}

export const enEuros = (cent: number) => `${cent < 0 ? '-' : ''}${Math.floor(Math.abs(cent) / 100)},${String(Math.abs(cent) % 100).padStart(2, '0')}`

export function frenoDelPlan(plazos: { fecha: string; cent: number | null }[], total: number, minCent: number, hoy: string): string | null {
  if (plazos.some((p) => !p.fecha || p.cent === null || p.cent <= 0)) return 'Cada plazo lleva su fecha y su importe.'
  if (plazos.some((p) => p.cent! < minCent)) return `Cada plazo es de al menos ${enEuros(minCent)} €.`
  if (plazos.some((p) => p.fecha < hoy || p.fecha > sumar(hoy, 100))) return 'Las fechas van de hoy a 100 días.'
  if (plazos.some((p, i) => i > 0 && p.fecha <= plazos[i - 1].fecha)) return 'Cada plazo va después del anterior.'
  const suma = plazos.reduce((s, p) => s + p.cent!, 0)
  if (suma !== total) return `Los plazos suman ${enEuros(suma)} € y debe ${enEuros(total)} €: tienen que cuadrar al céntimo.`
  return null
}

/** La marca de la fila: «plan 1/3 al día». Vacía sin plan vivo. */
export function marcaDelPlan(p: PlanPlazos | undefined): string {
  if (!p || p.estado === 'saldado' || (p.estado === 'cerrado' && !p.freno)) return ''
  if (p.estado === 'cerrado') return 'plan cerrado con pago a cuenta'
  if (p.estado === 'pagado') return 'plan pagado, falta registrar el cobro'
  const pagados = p.plazos.filter((x) => x.cubierto).length
  return `plan ${pagados}/${p.plazos.length} ${p.estado === 'al_dia' ? 'al día' : 'incumplido'}`
}
