// supabase/functions/_shared/erp10PdfCola.ts
//
// ALT4b · La cola de los PDF de lo traído de ERP10 (conta_estimacion_erp10_pdf). Pura: quien la llama le da un puerto (la base, el
// almacén y ERP10), así se prueba sin red. Solo LEE de ERP10 (getfile) y guarda en conta-documentos; nunca sube nada a ERP10.
//   · reclama una tanda (la cola se alimenta sola desde lo traído);
//   · por cada documento baja su PDF: pdf → se sube y se apunta «guardado»; ERP10 no lo tiene → «sin_pdf» (no es un fallo);
//     500 u otro fallo → «fallo» (la base lo reintenta con espera y, a los 6, se queda en fallo con su motivo);
//   · al acercarse el tope de tiempo, para; lo que quede lo coge la pasada siguiente.
// En el registro solo recuentos: ni números, ni nombres, ni rutas.

export type DocPdf = { companyId: string; accountId: string; libro: 'emitida' | 'recibida'; ejercicio: number; actividad: number; numero: number }
export type BajadaPdf = { resultado: 'pdf' | 'sin_pdf' | 'reintentar'; status: number; pdf?: Uint8Array; motivo?: string }

export interface PuertoPdfErp10 {
  reclamar(limite: number): Promise<DocPdf[]>
  /** ERP10 (solo GET). null = esta empresa no se puede abrir en ERP10 (sin conexión o sin código). */
  bajar(d: DocPdf): Promise<BajadaPdf | null>
  subir(ruta: string, pdf: Uint8Array): Promise<void>
  sha256(b: Uint8Array): Promise<string>
  apuntar(d: DocPdf, estado: 'guardado' | 'sin_pdf' | 'fallo', x: { ruta?: string; sha256?: string; bytes?: number; motivo?: string }): Promise<void>
  ahora(): number
}

export type ResumenPdf = { reclamados: number; guardados: number; sin_pdf: number; fallos: number; cortado: boolean }

export function rutaPdfErp10(d: DocPdf): string {
  return `${d.accountId}/${d.companyId}/erp10/${d.libro}/${d.ejercicio}/${d.actividad}/${d.numero}.pdf`
}

export async function pasadaPdfErp10(p: PuertoPdfErp10, o: { limite?: number; topeMs?: number } = {}): Promise<ResumenPdf> {
  const t0 = p.ahora()
  const tope = o.topeMs ?? 100_000
  const lote = await p.reclamar(o.limite ?? 15)
  const r: ResumenPdf = { reclamados: lote.length, guardados: 0, sin_pdf: 0, fallos: 0, cortado: false }
  for (const d of lote) {
    if (p.ahora() - t0 > tope) { r.cortado = true; break }
    try {
      const b = await p.bajar(d)
      if (!b) { await p.apuntar(d, 'fallo', { motivo: 'Esta empresa no se puede abrir en ERP10 (sin conexión o sin código).' }); r.fallos++; continue }
      if (b.resultado === 'sin_pdf') { await p.apuntar(d, 'sin_pdf', { motivo: b.motivo }); r.sin_pdf++; continue }
      if (b.resultado === 'reintentar' || !b.pdf || b.pdf.length === 0) { await p.apuntar(d, 'fallo', { motivo: b.motivo ?? `ERP10 contesta ${b.status}` }); r.fallos++; continue }
      if (b.pdf.length > 5_000_000) { await p.apuntar(d, 'fallo', { motivo: 'El PDF pesa más de 5 MB (tope del almacén)' }); r.fallos++; continue }
      const ruta = rutaPdfErp10(d)
      const sha = await p.sha256(b.pdf)
      await p.subir(ruta, b.pdf)
      await p.apuntar(d, 'guardado', { ruta, sha256: sha, bytes: b.pdf.length })
      r.guardados++
    } catch (e) {
      // Cualquier otra cosa (red, almacén, la base): el fallo se apunta con su motivo y se sigue con el resto.
      try { await p.apuntar(d, 'fallo', { motivo: String((e as Error)?.message ?? e).slice(0, 160) }) } catch { /* la base no contesta: la reclamación caduca sola a los 10 minutos */ }
      r.fallos++
    }
  }
  return r
}
