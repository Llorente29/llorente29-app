// src/modules/conta/gestoria/r22/pdf.ts
//
// R22a · Las facturas borrador con el modelo de factura de Sumied (_shared/facturaSumiedPdf.ts, el mismo de Q10 y de las
// facturas de un recibo), sin cambiarlo: datosBorrador las pasa a sus datos y pdfDeTodas las pinta TODAS en un solo PDF,
// una detrás de otra (cada una en su hoja, o en las suyas si no cabe), para QBO.
//
// El modelo crea su propio documento (`new JsPDF`) y numera «Hoja N de M» con todas las hojas del documento. Para no
// tocar el modelo (lo usan funciones del servidor), se le da un constructor que devuelve siempre el MISMO documento,
// con una hoja nueva para cada factura, y que le enseña solo sus hojas: así cada factura dice «Hoja 1 de 1» y su pie
// se pinta solo en las suyas. Las letras se cargan una vez y el documento se saca una vez, al final.

import { jsPDF } from 'jspdf'
import { facturaSumiedPdf, type DatosFacturaSumied } from '../../../../../supabase/functions/_shared/facturaSumiedPdf'
import { mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Borrador } from './borradores'

export const MARCA_BORRADOR = 'Borrador: el número se pone al emitir'

/** El último día del mes (AAAA-MM-DD): el modelo pide una fecha; la de verdad la pone Cegid al generar. */
export const finDeMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}

/** Los datos del modelo de una factura borrador. */
export function datosBorrador(f: Borrador, mes: string, emisor: DatosFacturaSumied['emisor']): DatosFacturaSumied {
  const periodo = mesLargo(mes).toLowerCase()
  return {
    emisor,
    numero: MARCA_BORRADOR,
    fecha: finDeMes(mes),
    pagadaEl: null,
    periodo: `Servicios de ${periodo} · la fecha la pone Cegid`,
    cliente: { nombre: f.cliente.nombre, nif: f.cliente.nif ?? 'sin NIF en Cegid', codigo: f.cliente.codigo, direccion: null },
    pago: { forma: f.forma, cuenta: null, texto: `Cobrado en ${periodo}` },
    lineas: f.lineas.map((l) => ({ concepto: l.texto, explicacion: `Concepto de Cegid ${l.concepto.codigo}${l.concepto.nombre ? ` · ${l.concepto.nombre}` : ''}`,
      cantidad: 1, precioCent: l.baseCent, importeCent: l.baseCent, trabajadores: null, trabajadoresEn: null })),
    porTipo: f.porTipo,
    baseCent: f.baseCent,
    ivaCent: f.ivaCent,
    retencion: f.retencion,
    totalCent: f.totalCent,
    verifactu: 'no',
    demo: false,
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any

/** Todas las facturas en un solo PDF, con el modelo de Sumied. Lanza (con su porqué) si alguna no cuadra. */
export function pdfDeTodas(datos: readonly DatosFacturaSumied[], Ctor: typeof jsPDF = jsPDF): Uint8Array {
  if (!datos.length) throw new Error('No hay facturas que bajar.')
  const real: Doc = new Ctor({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  let antes = 0
  let primera = true
  const letras = new Set<string>()
  const vista: Doc = new Proxy(real, {
    get(t, k) {
      if (k === 'getNumberOfPages') return () => t.getNumberOfPages() - antes
      if (k === 'setPage') return (p: number) => t.setPage(p + antes)
      if (k === 'output') return () => new ArrayBuffer(0)
      if (k === 'addFileToVFS') return (f: string, b: string) => { if (!letras.has(`vfs:${f}`)) { letras.add(`vfs:${f}`); t.addFileToVFS(f, b) } }
      if (k === 'addFont') return (f: string, n: string, s: string) => { if (!letras.has(`font:${n}`)) { letras.add(`font:${n}`); t.addFont(f, n, s) } }
      const v = t[k]
      return typeof v === 'function' ? v.bind(t) : v
    },
  })
  const Uno = function () {
    if (primera) primera = false
    else { antes = real.getNumberOfPages(); real.addPage() }
    return vista
  } as unknown as Parameters<typeof facturaSumiedPdf>[0]
  for (const d of datos) facturaSumiedPdf(Uno, d)
  return new Uint8Array(real.output('arraybuffer') as ArrayBuffer)
}

/** Baja unos bytes como fichero. */
export function bajarBytes(bytes: Uint8Array, fichero: string, tipo = 'application/pdf') {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }))
  const a = document.createElement('a')
  a.href = url; a.download = fichero
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
