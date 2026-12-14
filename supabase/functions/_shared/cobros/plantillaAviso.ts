// supabase/functions/_shared/cobros/plantillaAviso.ts
//
// FP2g (Julio, 14/12: «este correo no se parece en nada al previsto en los pdf») · LA PLANTILLA DEL AVISO DE IMPAGADO, POR
// EMPRESA. Puro: lo usan la pantalla (Ajustes › Pagos y TPV: editar y vista previa), «Reclamar ahora» y el envío de
// verdad (conta-recobro-enviar). Nada a medida de una empresa: cada una pone lo suyo, y sin plantilla sale con su nombre.
//   · Cómo se llama la empresa en el aviso (y como titular de la transferencia): de serie, su nombre de Ajustes.
//   · El color de lo que se destaca (el IBAN y quien firma): de serie, el color de la empresa (company.color).
//   · La firma: quien firma, los teléfonos y el correo de contacto.
//   · Los días para pagar: {fecha_limite} = hoy + esos días (de serie, 3).
//   · El logo es el de la empresa en Ajustes (company.logo_path), el mismo de sus facturas: no se guarda aquí.

export interface Plantilla {
  /** Cómo se nombra la empresa en el aviso; vacío: su nombre. */
  nombre: string
  /** Quien firma («Anny Zerpa», «El equipo de cobros»…); vacío: el nombre de la empresa. */
  firma: string
  /** Los teléfonos, tal cual se escriben («654 713 843 · 633 010 460»). */
  telefonos: string
  /** El correo de contacto de la firma; vacío: no sale. */
  correo: string
  /** #RRGGBB; vacío: el de la empresa o, sin él, el de serie. */
  color: string
  /** Días para pagar desde el aviso (1–30). */
  dias_limite: number
}

export const COLOR_DE_SERIE = '#0B1F3B'
export const DIAS_LIMITE_DE_SERIE = 3
export const PLANTILLA_VACIA: Readonly<Plantilla> = { nombre: '', firma: '', telefonos: '', correo: '', color: '', dias_limite: DIAS_LIMITE_DE_SERIE }

export const MAX_CAMPO = 120
const RE_COLOR = /^#[0-9a-fA-F]{6}$/
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const txt = (v: unknown, max = MAX_CAMPO) => (typeof v === 'string' ? v.replace(/\p{Cc}/gu, ' ').trim().slice(0, max) : '')

/** La plantilla tal como venga de la base (o null): lo que no se entiende, de serie. */
export function plantillaDe(bruto: unknown): Plantilla {
  const b = (bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {}) as Record<string, unknown>
  const dias = Number(b.dias_limite)
  const color = txt(b.color, 7)
  return {
    nombre: txt(b.nombre), firma: txt(b.firma), telefonos: txt(b.telefonos), correo: txt(b.correo),
    color: RE_COLOR.test(color) ? color : '',
    dias_limite: Number.isInteger(dias) && dias >= 1 && dias <= 30 ? dias : DIAS_LIMITE_DE_SERIE,
  }
}

/** Si la plantilla no vale, la frase de por qué; si vale, null. La base dice lo mismo al guardar. */
export function errorDePlantilla(p: Plantilla): string | null {
  for (const [campo, nombre] of [['nombre', 'El nombre'], ['firma', 'La firma'], ['telefonos', 'Los teléfonos'], ['correo', 'El correo']] as const) {
    if (p[campo].length > MAX_CAMPO) return `${nombre} es demasiado largo (máximo ${MAX_CAMPO} letras).`
  }
  if (p.correo && !RE_CORREO.test(p.correo)) return 'El correo de la firma no parece un correo.'
  if (p.color && !RE_COLOR.test(p.color)) return 'El color, como #0B6B67.'
  if (!Number.isInteger(p.dias_limite) || p.dias_limite < 1 || p.dias_limite > 30) return 'Los días para pagar, de 1 a 30.'
  return null
}

/** El color que sale: el de la plantilla, el de la empresa o el de serie. */
export function colorDe(p: Plantilla, colorEmpresa: string | null | undefined): string {
  if (p.color) return p.color
  return colorEmpresa && RE_COLOR.test(colorEmpresa) ? colorEmpresa : COLOR_DE_SERIE
}

/** {fecha_limite}: hoy (AAAA-MM-DD) más los días, como dd/mm/aaaa. Con día de suspensión (Julio, 14/12: «si son 3
 *  mensajes cada 3 días pasamos del día 17»), nunca después de la víspera de la próxima suspensión: un aviso no puede
 *  dar de plazo un día en que el servicio ya estaría suspendido. */
export function fechaLimite(hoy: string, dias: number, suspensionDia?: number | null): string {
  const base = new Date(`${hoy.slice(0, 10)}T12:00:00Z`)
  const d = new Date(base)
  d.setUTCDate(d.getUTCDate() + dias)
  if (suspensionDia) {
    const s = new Date(base)
    if (s.getUTCDate() >= suspensionDia) s.setUTCMonth(s.getUTCMonth() + 1, 1)
    s.setUTCDate(suspensionDia - 1)
    if (s < base) s.setTime(base.getTime())
    if (s < d) d.setTime(s.getTime())
  }
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`
}

/** Hoy en Madrid, AAAA-MM-DD. */
export function hoyEnMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)
}
