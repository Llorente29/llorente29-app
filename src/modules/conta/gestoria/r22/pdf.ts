// src/modules/conta/gestoria/r22/pdf.ts
//
// R22a · Las facturas borrador en un solo PDF, para QBO: pdfDeTodas las pinta TODAS, una detrás de otra (cada una en su
// hoja, o en las suyas si no cabe).
// R22c · Con el modelo de la factura de QBO (_shared/facturaQboPdf.ts, fiel a la maqueta aprobada el 28/11), el mismo
// que pinta la pantalla en HTML (FacturaQbo.tsx): datosBorrador pasa cada borrador a sus datos.
//
// El modelo crea su propio documento (`new JsPDF`) y numera «Página N de M» con todas las hojas del documento. Para no
// tocar el modelo, se le da un constructor que devuelve siempre el MISMO documento, con una hoja nueva para cada
// factura, y que le enseña solo sus hojas: así cada factura dice «Página 1 de 1» y su pie se pinta solo en las suyas.
// Las letras se cargan una vez y el documento se saca una vez, al final.

import { jsPDF } from 'jspdf'
import { facturaQboPdf, ibanOculto, periodoDelServicio, type DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { Borrador } from './borradores'

/** Un borrador aún no tiene número ni fecha: los pone Sumied al emitir. */
export const MARCA_BORRADOR = 'Borrador: el número y la fecha se ponen al emitir'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())

/** El emisor de la factura, de la empresa (company): nombre, NIF, la dirección en dos líneas y el contacto. */
export function emisorQbo(emp: Fila, logo: DatosFacturaQbo['emisor']['logo']): DatosFacturaQbo['emisor'] {
  const calle = [s(emp.fiscal_street_type), s(emp.fiscal_street), s(emp.fiscal_number), s(emp.fiscal_extra)].filter(Boolean).join(' ')
  const ciudad = [s(emp.fiscal_postal_code), s(emp.fiscal_city)].filter(Boolean).join(' ')
  return {
    nombre: s(emp.legal_name) ?? s(emp.trade_name) ?? '',
    nif: s(emp.tax_id) ?? '',
    direccion: [calle, ciudad].filter(Boolean),
    contacto: [s(emp.phone), s(emp.email)].filter(Boolean).join(' · ') || null,
    logo,
  }
}

/** La forma de pago de la factura: la domiciliación con el IBAN oculto (el país real del mandato), o su nombre. */
export function pagoDe(f: Borrador): DatosFacturaQbo['pago'] {
  if (f.forma === 'Domiciliación bancaria SEPA') return { forma: f.forma, detalle: ibanOculto(f.cuenta?.pais ?? null, f.cuenta?.final ?? null) }
  return { forma: f.forma, detalle: null }
}

/** Los datos del modelo de una factura borrador (sin número ni fecha: se ponen al emitir). */
export function datosBorrador(f: Borrador, emisor: DatosFacturaQbo['emisor'], cliente: { direccion: string[] } = { direccion: [] }): DatosFacturaQbo {
  return {
    emisor,
    numero: null,
    fecha: null,
    // R23g · El periodo del servicio, de los meses de sus líneas (como en la factura emitida).
    periodo: periodoDelServicio(f.filas.map((x) => x.fila), null),
    cliente: { nombre: f.cliente.nombre, nif: f.cliente.nif, direccion: cliente.direccion, codigo: f.cliente.codigo },
    filas: f.filas.map((x) => x.fila),
    pago: pagoDe(f),
    porTipo: f.porTipo,
    baseCent: f.baseCent,
    ivaCent: f.ivaCent,
    retencion: f.retencion,
    // R22e · Los suplidos, sin IVA y fuera de la base: «Suplidos · <qué es>».
    suplidos: f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent })),
    totalCent: f.totalCent,
    // Lo mandado es lo cobrado: pagada entera el día del último cobro.
    pagado: f.pagadoEl ? { fecha: f.pagadoEl, cent: f.totalCent } : null,
    pie: { registro: null, datos: null },
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any

/** Todas las facturas en un solo PDF, con el modelo de QBO. Lanza (con su porqué) si alguna no cuadra. */
export function pdfDeTodas(datos: readonly DatosFacturaQbo[], Ctor: typeof jsPDF = jsPDF): Uint8Array {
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
  } as unknown as Parameters<typeof facturaQboPdf>[0]
  for (const d of datos) facturaQboPdf(Uno, d)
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
