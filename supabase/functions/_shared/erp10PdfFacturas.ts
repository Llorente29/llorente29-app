// supabase/functions/_shared/erp10PdfFacturas.ts
//
// EMC7 · El PDF de las facturas que el despacho emitió desde Cegid y llegaron a Sumied sin él (conta_emitida_erp10_pdf). Pura, con puertos: sin red
// ni base. Por cada una baja su PDF de ERP10 (solo lee), comprueba que es EL DE ESA FACTURA (dice su número y el N.I.F. del cliente) y lo guarda con
// ella. Va a acabar en los libros de su cliente: uno que no lo diga se queda en «no_es» y no se guarda. En el registro, solo recuentos.

import type { BajadaPdf } from './erp10PdfCola.ts'

export type FacturaSinPdf = { id: string; accountId: string; companyId: string; ejercicio: string; serie: string; documento: number; numero: string; nif: string | null }
type Estado = 'guardado' | 'sin_pdf' | 'no_es' | 'fallo'

export interface PuertoPdfFacturas {
  reclamar(limite: number): Promise<FacturaSinPdf[]>
  /** ERP10 (solo GET). null = la empresa no se puede abrir en ERP10. */
  bajar(f: FacturaSinPdf): Promise<BajadaPdf | null>
  texto(pdf: Uint8Array): Promise<string>
  subir(ruta: string, pdf: Uint8Array): Promise<void>
  sha256(b: Uint8Array): Promise<string>
  apuntar(f: FacturaSinPdf, estado: Estado, x: { ruta?: string; sha256?: string; bytes?: number; motivo?: string }): Promise<void>
  ahora(): number
}

export type ResumenPdfFacturas = { reclamadas: number; porEstado: Partial<Record<Estado, number>>; cortado: boolean }

const pegado = (x: string) => x.toUpperCase().replace(/[^A-Z0-9/]/g, '')

/** Por qué ese PDF no es el de la factura, o null si lo es: tiene que decir su número entero (no «2737» dentro de «27370») y el N.I.F. del cliente. */
export function noEsElSuyo(texto: string, f: { numero: string; nif: string | null }): string | null {
  if (texto.replace(/\s/g, '').length < 20) return 'El PDF no tiene texto: no se puede comprobar que es el de esta factura'
  const cifras = f.numero.split('/').map((x) => x.trim().replace(/[^A-Za-z0-9]/g, '')).filter(Boolean)
  const numero = new RegExp(`(?<![0-9])${cifras.map((x) => `0*${x}`).join('\\s*[/-]\\s*')}(?![0-9])`, 'i')
  if (!numero.test(texto)) return 'El PDF no dice el número de esta factura'
  const nif = pegado(f.nif ?? '').replace(/\//g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '')
  if (nif.length < 8) return 'La factura no tiene el N.I.F. de su cliente'
  if (!pegado(texto).replace(/\//g, '').includes(nif)) return 'El PDF no dice el N.I.F. de su cliente'
  return null
}

export async function pasadaPdfFacturas(p: PuertoPdfFacturas, o: { limite?: number; topeMs?: number } = {}): Promise<ResumenPdfFacturas> {
  const t0 = p.ahora()
  // Pocas: a cada una se le lee el texto, y la función tiene 2 s de CPU.
  const lote = await p.reclamar(o.limite ?? 4)
  const r: ResumenPdfFacturas = { reclamadas: lote.length, porEstado: {}, cortado: false }
  for (const f of lote) {
    if (p.ahora() - t0 > (o.topeMs ?? 40_000)) { r.cortado = true; break }
    let estado: Estado = 'fallo'
    let x: Parameters<PuertoPdfFacturas['apuntar']>[2] = {}
    try {
      const b = await p.bajar(f)
      if (!b) x = { motivo: 'La empresa no se puede abrir en ERP10.' }
      else if (b.resultado === 'sin_pdf') { estado = 'sin_pdf'; x = { motivo: b.motivo } }
      else if (b.resultado === 'reintentar' || !b.pdf?.length) x = { motivo: b.motivo ?? `ERP10 contesta ${b.status}` }
      else if (b.pdf.length > 5_000_000) x = { motivo: 'El PDF pesa más de 5 MB (tope del almacén)' }
      else {
        const no = noEsElSuyo(await p.texto(b.pdf), f)
        if (no) { estado = 'no_es'; x = { motivo: no } }
        else {
          const sha256 = await p.sha256(b.pdf)
          const ruta = `${f.accountId}/ventas/${f.id}/${sha256.slice(0, 16)}.pdf`
          await p.subir(ruta, b.pdf)
          estado = 'guardado'; x = { ruta, sha256, bytes: b.pdf.length }
        }
      }
      await p.apuntar(f, estado, x)
    } catch (e) {
      estado = 'fallo'
      // Si la base tampoco contesta, la reclamación caduca sola a los diez minutos.
      try { await p.apuntar(f, 'fallo', { motivo: String((e as Error)?.message ?? e).slice(0, 160) }) } catch { /* sin apuntar */ }
    }
    r.porEstado[estado] = (r.porEstado[estado] ?? 0) + 1
  }
  return r
}
