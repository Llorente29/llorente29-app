// src/modules/conta/lib/inicio.ts
//
// El saludo, el día y el trimestre de los Inicios. Núcleo puro, con pruebas en tests/unit/modules/conta/inicioC06.test.ts.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** «Buenos días» hasta las 14:00 de Madrid, «Buenas tardes» hasta las 21:00, después «Buenas noches». */
export function saludo(horaMadrid: number): string {
  if (horaMadrid >= 6 && horaMadrid < 14) return 'Buenos días'
  if (horaMadrid >= 14 && horaMadrid < 21) return 'Buenas tardes'
  return 'Buenas noches'
}

/** La hora de Madrid (regla 4), 0–23. */
export function horaEnMadrid(ahora: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ahora))
}

/** «Marta Inventada» → «Marta». Sin nombre, null (y el saludo va sin él). */
export function primerNombre(nombre: string | null | undefined): string | null {
  const p = (nombre ?? '').trim().split(/\s+/)[0]
  return p ? p : null
}

/** '2026-10-13' → «Martes 13 de octubre». */
export function diaDeHoy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const dia = DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${mayuscula(dia)} ${d} de ${MESES[m - 1]}`
}

/** El último día del mes 'YYYY-MM-01'. */
export function finDeMes(mes: string): string {
  const y = Number(mes.slice(0, 4)); const m = Number(mes.slice(5, 7))
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** El trimestre natural de un mes: desde, hasta y su nombre («3.er trimestre»). */
export function trimestreDe(mes: string): { desde: string; hasta: string; nombre: string } {
  const y = Number(mes.slice(0, 4)); const q = Math.floor((Number(mes.slice(5, 7)) - 1) / 3)
  const desde = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`
  const ORD = ['1.er', '2.º', '3.er', '4.º']
  return { desde, hasta: finDeMes(`${y}-${String(q * 3 + 3).padStart(2, '0')}-01`), nombre: `${ORD[q]} trimestre` }
}
