// src/modules/conta/gestoria/f3/revisarYEmitir.ts
//
// F3b-2 · El paso 3 «Revisar y emitir», puro (lo prueba tests/unit/modules/conta/f3b2/revisarYEmitir.test.ts):
//   · una fila por factura que se va a emitir YA (sin pasos intermedios): las de la serie 1 (lo que entró solo en lo que se emite,
//     F3b-1: la revisión de lo nuevo, soloLoNuevo) y las de Contasimple (serie 3, las arma la base), con su fecha, su número previsto,
//     cliente, NIF, concepto, base, IVA y total;
//   · la fecha de cada una: la de su cobro (si junta varios, la del último) o, si es anterior, la de la última factura de su serie
//     (decisión 6), como la pone la base al emitir; y el número previsto, en el orden de esas fechas, a continuación del último;
//   · el visto bueno de la gestoría vale solo para la lista que se ve (mismo número de facturas y mismo total);
//   · después de emitir, cuántas se pueden enviar ya y cuántas no tienen correo en la ficha.
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Borrador } from '../r22/borradores'
import type { FacturaAEmitir } from '../r23/emitir'
import type { NumeracionSumied } from '../r23/numeracion'
import { numeroQbo } from '../r23/numeracion'
import type { FechasDeSerie } from '../r23/lote'
import type { FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'
import { situacion } from '../r23i/enviar'

export interface FilaPaso3 {
  /** La clave de su borrador (para «Ver»). */
  clave: string
  serie: string
  cliente: string
  nif: string
  concepto: string
  baseCent: number
  ivaCent: number
  totalCent: number
  conSuplido: boolean
  /** El día de su cobro (AAAA-MM-DD), o null si no se sabe. */
  cobro: string | null
  /** La fecha que llevará: la de su cobro o la de la última factura de la serie, si es posterior. */
  fecha: string | null
  /** Lleva la fecha de la última factura de la serie, no la de su cobro. */
  ajustada: boolean
  /** El número que le toca, si se emitiera ahora («2026/1/412»), o null si no se sabe la numeración. */
  numero: string | null
}

/** «Asesoría laboral · diciembre» o «Asesoría laboral · diciembre y 2 más». */
function conceptoDe(b: Borrador): string {
  const nombres = [...new Set(b.lineas.map((l) => (l.textoFactura?.trim() || l.concepto.nombre || l.texto || l.concepto.codigo).trim()).filter(Boolean))]
  if (!nombres.length) return ''
  return nombres.length === 1 ? nombres[0] : `${nombres[0]} y ${nombres.length - 1} más`
}

/** Las facturas que se emiten, en el orden en que se numeran (el de sus fechas), con su número previsto. */
export function filasPaso3(e: {
  serie1: readonly FacturaAEmitir[]
  borradores: readonly Borrador[]
  contasimple: readonly { cliente: number; nombre: string; cobros: string[]; lineas: FacturaAEmitir['lineas']; total_cent: number }[]
  /** El día de cada cobro de GoCardless (para la fecha de Contasimple). */
  fechaCobro?: (gcId: string) => string | null
  numeracion: NumeracionSumied | null
  fechas: readonly FechasDeSerie[] | null
}): FilaPaso3[] {
  const porCliente = new Map(e.borradores.map((b) => [b.cliente.codigo, b]))
  const ultima = (s: string) => e.fechas?.find((x) => x.serie === s)?.ultima ?? null
  const fecha = (s: string, cobro: string | null) => {
    const u = ultima(s)
    if (!cobro) return { fecha: u, ajustada: false }
    return u && u > cobro ? { fecha: u, ajustada: true } : { fecha: cobro, ajustada: false }
  }
  const de1: FilaPaso3[] = e.serie1.map((f) => {
    const b = porCliente.get(f.cliente)
    const cobro = b?.pagadoEl ?? null
    return { clave: b?.clave ?? `1|${f.cliente}`, serie: '1', cliente: f.nombre, nif: b?.cliente.nif ?? '', concepto: b ? conceptoDe(b) : '',
      baseCent: f.lineas.reduce((t, l) => t + l.base_cent, 0), ivaCent: f.lineas.reduce((t, l) => t + l.iva_cent, 0), totalCent: f.total_cent,
      conSuplido: f.suplidos.length > 0, cobro, ...fecha('1', cobro), numero: null }
  })
  const de3: FilaPaso3[] = e.contasimple.map((f) => {
    const cobro = f.cobros.map((g) => e.fechaCobro?.(g) ?? null).filter((x): x is string => !!x).sort().at(-1) ?? null
    return { clave: `3|${f.cliente}`, serie: '3', cliente: f.nombre, nif: '', concepto: [...new Set(f.lineas.map((l) => l.concepto))].join(' · '),
      baseCent: f.lineas.reduce((t, l) => t + l.base_cent, 0), ivaCent: f.lineas.reduce((t, l) => t + l.iva_cent, 0), totalCent: f.total_cent,
      conSuplido: false, cobro, ...fecha('3', cobro), numero: null }
  })
  // Los números, por serie, en el orden de sus fechas (sin fecha, al final), como numera la base (_conta_qbo_por_fecha).
  const numerar = (fs: FilaPaso3[], serie: string): FilaPaso3[] => {
    const s = e.numeracion?.series.find((x) => x.serie === serie)
    const orden = fs.map((f, i) => ({ f, i })).sort((a, b) => (a.f.cobro ?? '9999') .localeCompare(b.f.cobro ?? '9999') || a.i - b.i).map((x) => x.f)
    return orden.map((f, i) => ({ ...f, numero: s && e.numeracion ? numeroQbo(e.numeracion.ejercicio, serie, s.siguiente + i) : null }))
  }
  return [...numerar(de1, '1'), ...numerar(de3, '3')].sort((a, b) => (a.fecha ?? '9999').localeCompare(b.fecha ?? '9999') || a.serie.localeCompare(b.serie) || a.cliente.localeCompare(b.cliente, 'es'))
}

/** «2026/1/0412 – 2026/1/0418» de una serie, para el resumen (o la única). */
export function rangoDeSerie(filas: readonly FilaPaso3[], serie: string): string | null {
  const ns = filas.filter((f) => f.serie === serie && f.numero).map((f) => f.numero!)
    .sort((a, b) => Number(a.split('/').at(-1)) - Number(b.split('/').at(-1)))
  if (!ns.length) return null
  return ns.length === 1 ? ns[0] : `${ns[0]} – ${ns.at(-1)}`
}

export const NOMBRE_SERIE: Record<string, string> = { '1': 'Serie 1 · general', '3': 'Serie 3 · Contasimple', S: 'Serie S · simplificadas' }

/** ¿El visto bueno guardado es de esta misma lista? */
export const vistoBuenoVale = (vb: { totalCent: number; facturas: number } | null | undefined, n: number, totalCent: number) =>
  !!vb && n > 0 && vb.facturas === n && vb.totalCent === totalCent

/** Lo emitido del mes, por serie: «2026/1/0412 a la 2026/1/0418». */
export function rangosEmitidos(emitidas: readonly { serie: string; numero: string | null }[]): string {
  const por = new Map<string, number[]>()
  const ej = new Map<string, string>()
  for (const e of emitidas) {
    if (!e.numero) continue
    const partes = e.numero.split('/')
    const n = Number(partes.at(-1))
    if (!Number.isFinite(n)) continue
    por.set(e.serie, [...(por.get(e.serie) ?? []), n])
    ej.set(e.serie, partes.slice(0, -1).join('/'))
  }
  return [...por].sort(([a], [b]) => a.localeCompare(b)).map(([s, ns]) => {
    const o = [...ns].sort((a, b) => a - b)
    return o.length === 1 ? `${ej.get(s)}/${o[0]}` : `${ej.get(s)}/${o[0]} a la ${ej.get(s)}/${o.at(-1)}`
  }).join(' · ')
}

/** Lo que se puede enviar ya, y cuántas no tienen correo (o lo tienen mal) en la ficha. */
export function paraEnviar(fs: readonly FacturaParaEnviar[]): { listas: FacturaParaEnviar[]; sinCorreo: number; enviadas: number; sinPdf: number } {
  const t = fs.map((f) => situacion(f).tipo)
  return { listas: fs.filter((_, i) => t[i] === 'lista'), sinCorreo: t.filter((x) => x === 'sin_correo' || x === 'correo_malo').length,
    enviadas: t.filter((x) => x === 'enviada').length, sinPdf: t.filter((x) => x === 'sin_pdf').length }
}

/** «Se emiten 23 facturas por 4.200,00 €» para el pie y el resumen. */
export const textoTotal = (n: number, cent: number) => `${n} ${n === 1 ? 'factura' : 'facturas'} · ${euros(cent)}`
