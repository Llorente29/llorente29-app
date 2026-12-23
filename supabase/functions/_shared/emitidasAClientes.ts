// supabase/functions/_shared/emitidasAClientes.ts
//
// EMC1 · Una pasada: por cada emitida del despacho que le falta a su cliente, lee su PDF, comprueba que es el de la factura (su huella), lo copia
// en la carpeta de las compras del cliente y lo apunta (la base decide si entra, si solo le pone el PDF o si queda en duda). Pura, con puertos: sin
// red ni base. En el registro solo recuentos: ni números, ni nombres, ni rutas.

export type EmitidaPorPasar = { emitida_id: string; account_id: string; company_id: string; pdf_ruta: string; pdf_sha256: string; destino: string }

export interface PuertoEmitidas {
  pendientes(limite: number): Promise<EmitidaPorPasar[]>
  leer(ruta: string): Promise<Uint8Array>
  copiar(ruta: string, pdf: Uint8Array): Promise<void>
  sha256(b: Uint8Array): Promise<string>
  apuntar(f: EmitidaPorPasar, x: { bytes: number } | { fallo: string }): Promise<string>
  ahora(): number
}

export type ResumenEmitidas = { pedidas: number; porEstado: Record<string, number>; cortado: boolean }

export async function pasadaEmitidas(p: PuertoEmitidas, o: { limite?: number; topeMs?: number } = {}): Promise<ResumenEmitidas> {
  const t0 = p.ahora()
  const lote = await p.pendientes(o.limite ?? 25)
  const r: ResumenEmitidas = { pedidas: lote.length, porEstado: {}, cortado: false }
  const suma = (e: string) => { r.porEstado[e] = (r.porEstado[e] ?? 0) + 1 }
  for (const f of lote) {
    if (p.ahora() - t0 > (o.topeMs ?? 90_000)) { r.cortado = true; break }
    try {
      const pdf = await p.leer(f.pdf_ruta)
      if (new TextDecoder('latin1').decode(pdf.subarray(0, 5)) !== '%PDF-') throw new Error('lo guardado con la factura no es un PDF')
      if (await p.sha256(pdf) !== f.pdf_sha256) throw new Error('el PDF guardado no es el de la factura (su huella no coincide)')
      await p.copiar(f.destino, pdf)
      suma(await p.apuntar(f, { bytes: pdf.length }))
    } catch (e) {
      suma('fallo')
      // Si la base tampoco contesta, no se apunta: la pasada siguiente la vuelve a coger.
      try { await p.apuntar(f, { fallo: String((e as Error)?.message ?? e).slice(0, 200) }) } catch { /* sin apuntar */ }
    }
  }
  return r
}
