// supabase/functions/_shared/erp10RecibidasCola.ts
//
// ESP7 (22/12) · LAS RECIBIDAS DE UN AUTÓNOMO SUBEN SOLAS A ERP10, con la misma pieza que el botón (mandarRecibida, SYN2b):
//   · mandarYApuntar: una recibida a ERP10, su vínculo en Sumied y, si su PDF no ha entrado, lo deja apuntado para reponerlo. La usan
//     el botón (conta-erp10-libro-api) y la salida sola (conta-erp10-libro-cola);
//   · pasadaDeRecibidas: lo que le toca ahora (conta_erp10_recibidas_pendientes), por empresa, con el turno de la empresa cogido.
//     Lo que no puede ir se queda parado con su motivo; un fallo de ERP10 vuelve a los cinco minutos. Y con lo que sobre de la
//     pasada, los PDF que faltan (conta_erp10_recibidas_sin_pdf).
// La pasada va con puertos: sin red ni base (tests/unit/modules/conta/erp10/recibidasCola.test.ts).

import type { ClienteErp10 } from './erp10Cliente.ts'
import { cuantasSalen } from './erp10LibroApi.ts'
import { claveRecibida, mandarRecibida, type ResultadoRecibida } from './erp10RecibidaApi.ts'
import type { RecibidaNoSale, RecibidaPorSalir } from './erp10RecibidasLeer.ts'

export const SIN_ACTIVIDAD = 'Su actividad no tiene número de ERP10: ponlo en Ajustes › Actividades.'
export type EstadoCola = 'enviando' | 'fallo' | 'parada' | 'sin_pdf' | 'hecha'
export const SIN_CONEXION = 'No se puede escribir en ERP10: faltan sus claves o el código de empresa.'

/** Lo que ha pasado con una: si entró, si está apuntada en Sumied y si es una decisión (repetirlo ahora da lo mismo). */
export type Mandada = { r: ResultadoRecibida; entro: boolean; decidido: boolean; sinApuntar: boolean }

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** El PDF de una recibida, del almacén. Lanza si no se puede leer. */
export async function pdfDeRecibida(srv: Db, ruta: string): Promise<Uint8Array> {
  const { data, error } = await srv.storage.from('receipt-uploads').download(ruta)
  if (error || !data) throw new Error(error?.message ?? 'está vacío')
  return new Uint8Array(await data.arrayBuffer())
}

/** Apunta el estado de una en conta_erp10_recibida_cola. Si falla, solo se registra: lo que manda es el vínculo. */
export async function marcarRecibida(srv: Db, id: string, estado: EstadoCola, motivo?: string | null, contar = true): Promise<void> {
  const { error } = await srv.rpc('conta_erp10_recibida_cola_marcar', { p_invoice: id, p_estado: estado, p_error: motivo ?? null, p_contar: contar })
  if (error) console.error(`recibida de ERP10 sin marcar (${estado}): ${error.message}`)
}

/** Manda una recibida, apunta su vínculo con ERP10 y la suma a las conocidas. */
export async function mandarYApuntar(
  srv: Db, erp10: Pick<ClienteErp10, 'recibidasEstimacion' | 'altaRecibidaEstimacion' | 'subirPdfRecibidaEstimacion'>,
  x: RecibidaPorSalir, o: { companyId: string; empresa: number; conocidas: Set<string>; reintento?: boolean },
): Promise<Mandada> {
  const act = x.actividadErp10
  if (!act) return { r: { numero: `${x.proveedor.nombre} ${x.numeroFactura}`.trim(), estado: 'no_pudo', motivo: SIN_ACTIVIDAD }, entro: false, decidido: true, sinApuntar: false }
  const { r, entro, fila, decidido } = await mandarRecibida(erp10, x, { actividad: act, empresa: o.empresa, conocidas: o.conocidas, propia: o.reintento === true, pdf: async () => (x.pdfRuta ? await pdfDeRecibida(srv, x.pdfRuta) : null) })
  if (!entro || !r.numeroErp10) return { r, entro, decidido: decidido === true, sinApuntar: entro }
  const ejercicio = Number(x.fecha.slice(0, 4))
  const numero = Number(fila?.Numero ?? r.numeroErp10)
  o.conocidas.add(claveRecibida(ejercicio, act, numero))
  const { error } = await srv.rpc('conta_erp10_vinculo_apuntar', {
    p_company: o.companyId, p_modo: 'estimacion', p_clase: 'recibida', p_doc_tabla: 'supplier_invoice', p_doc_id: x.id, p_origen: 'sumied',
    p_ejercicio: ejercicio, p_serie: null, p_actividad: act, p_numero: numero,
  })
  if (error) r.motivo = `${r.motivo ? r.motivo + ' · ' : ''}Ha entrado en ERP10 pero no ha quedado apuntada en Sumied (${error.message}). Pulsa otra vez: ERP10 la reconoce y no la repite.`
  return { r, entro, decidido: false, sinApuntar: !!error }
}

/** Cómo queda en la cola una que se acaba de mandar. `reintento`: ya se había empezado antes (pudo cortarse sin subir su PDF). */
export function comoQueda(m: Mandada, x: Pick<RecibidaPorSalir, 'numeroLibro' | 'pdfRuta'>, reintento: boolean): { estado: EstadoCola; motivo: string | null } {
  const motivo = m.r.motivo ?? null
  if (m.sinApuntar) return { estado: 'fallo', motivo: motivo ?? 'Ha entrado en ERP10 y no ha quedado apuntada en Sumied.' }
  if (!m.entro) return { estado: m.decidido ? 'parada' : 'fallo', motivo: motivo ?? 'No ha podido salir.' }
  if (m.r.estado === 'no_cuadra') return { estado: 'parada', motivo: motivo ?? 'ERP10 la guarda distinta.' }
  if (m.r.pdf === 'fallo') return { estado: 'sin_pdf', motivo }
  // Estaba, con el número que le toca y tras un intento nuestro: la escribió Sumied y se cortó. Su PDF, por si acaso, otra vez.
  if (m.r.estado === 'ya_estaba' && reintento && x.pdfRuta && (m.r.cortada || m.r.numeroErp10 === x.numeroLibro)) return { estado: 'sin_pdf', motivo: 'Se cortó antes de subir su PDF.' }
  return { estado: 'hecha', motivo: null }
}

export type PendienteRecibida = { invoice_id: string; account_id: string; company_id: string; mes: string; reintento: boolean }
export type SinPdfRecibida = { invoice_id: string; account_id: string; company_id: string; ejercicio: number; actividad: number; numero: number; numero_factura: string; ruta: string }

/** Lo de una empresa: lo que falta de un mes, mandar una y subir un PDF. */
export type EmpresaRecibidas = {
  esPruebas: boolean
  yaSalio(): Promise<boolean>
  delMes(mes: string): Promise<{ lista: RecibidaPorSalir[]; noSalen: RecibidaNoSale[]; conocidas: Set<string> }>
  /** ¿Sigue como se leyó? Falso si alguien la ha cambiado mientras salían las anteriores. */
  sinTocar(id: string): Promise<boolean>
  mandar(x: RecibidaPorSalir, conocidas: Set<string>, reintento: boolean): Promise<Mandada>
  subirPdf(x: SinPdfRecibida): Promise<{ pdf: 'subido' | 'fallo'; motivo?: string }>
}
export interface PuertoRecibidas {
  pendientes(limite: number): Promise<PendienteRecibida[]>
  sinPdf(limite: number): Promise<SinPdfRecibida[]>
  /** `contar` falso: cambia el motivo sin contar otro intento. */
  marcar(id: string, estado: EstadoCola, motivo?: string | null, contar?: boolean): Promise<void>
  /** Null: no se puede escribir en su ERP10 (sin claves o sin código). */
  empresa(companyId: string, accountId: string): Promise<EmpresaRecibidas | null>
  /** El turno de la empresa para escribir en ERP10, o null si lo tiene otro. */
  turno(companyId: string): Promise<{ soltar(): Promise<void> } | null>
}
export type PasadaRecibidas = { escritas: number; ya_estaban: number; fallos: number; paradas: number; saltadas: number; ocupadas: number; pdf_repuestos: number }

/** Una pasada: como mucho `limite` recibidas (comprimir cada PDF gasta CPU, ESP2), y los PDF que falten con lo que sobre. */
export async function pasadaDeRecibidas(p: PuertoRecibidas, o: { limite: number; tope?: () => boolean }): Promise<PasadaRecibidas> {
  const tope = o.tope ?? (() => false)
  const r: PasadaRecibidas = { escritas: 0, ya_estaban: 0, fallos: 0, paradas: 0, saltadas: 0, ocupadas: 0, pdf_repuestos: 0 }
  const cola = await p.pendientes(o.limite)
  const empresas = new Map<string, PendienteRecibida[]>()
  for (const x of cola) empresas.set(x.company_id, [...(empresas.get(x.company_id) ?? []), x])
  let gastadas = 0
  for (const [companyId, ps] of empresas) {
    if (tope()) break
    let turno: { soltar(): Promise<void> } | null = null
    const tocadas = new Set<string>()
    try {
      const e = await p.empresa(companyId, ps[0].account_id)
      // Con su motivo: sin marcarla, sus pendientes ocuparían las plazas de las demás empresas en cada pasada.
      if (!e) { for (const x of ps) await p.marcar(x.invoice_id, 'fallo', SIN_CONEXION); r.saltadas += ps.length; continue }
      if (!(turno = await p.turno(companyId))) { r.ocupadas += ps.length; continue }
      const yaSalio = await e.yaSalio()
      let salen = cuantasSalen({ pendientes: ps.length, yaSalioPorApi: yaSalio, esPruebas: e.esPruebas })
      let conocidas: Set<string> | null = null
      mes: for (const mes of [...new Set(ps.map((x) => x.mes))]) {
        const deLaCola = new Map(ps.filter((x) => x.mes === mes).map((x) => [x.invoice_id, x]))
        const m = await e.delMes(mes)
        conocidas = new Set([...m.conocidas, ...(conocidas ?? [])])
        for (const n of m.noSalen) {
          if (!deLaCola.has(n.id)) continue
          tocadas.add(n.id); await p.marcar(n.id, 'parada', n.porque); r.paradas++
        }
        for (const x of m.lista) {
          const c = deLaCola.get(x.id)
          if (!c) continue
          if (salen <= 0 || tope()) break mes
          if (!(await e.sinTocar(x.id))) { r.saltadas++; continue }
          await p.marcar(x.id, 'enviando')
          tocadas.add(x.id)
          const hecho = await e.mandar(x, conocidas, c.reintento)
          gastadas++
          const q = comoQueda(hecho, x, c.reintento)
          await p.marcar(x.id, q.estado, q.motivo)
          if (hecho.entro) { salen--; if (hecho.r.estado === 'ya_estaba') r.ya_estaban++; else r.escritas++ }
          if (q.estado === 'parada') r.paradas++
          if (q.estado === 'fallo') r.fallos++
          // ERP10 no contesta: las demás de la empresa, en la pasada siguiente. Si ha guardado mal una, no sale ninguna más hasta que
          // alguien la mire (conta_erp10_recibidas_pendientes). Una parada sin escribir es cosa suya y no frena a las otras.
          if (q.estado === 'fallo' || hecho.r.estado === 'no_cuadra') break mes
        }
      }
    } catch (err) {
      // La conexión, o la base: lo que no se ha tocado vuelve a los cinco minutos, con su motivo.
      const motivo = err instanceof Error ? err.message : String(err)
      for (const x of ps) if (!tocadas.has(x.invoice_id)) { await p.marcar(x.invoice_id, 'fallo', motivo); r.fallos++ }
    } finally {
      await turno?.soltar().catch(() => {})
    }
  }
  if (gastadas < o.limite && !tope()) {
    for (const x of await p.sinPdf(o.limite - gastadas)) {
      if (tope()) break
      let turno: { soltar(): Promise<void> } | null = null
      try {
        const e = await p.empresa(x.company_id, x.account_id)
        if (!e || !(turno = await p.turno(x.company_id))) continue
        // El intento se cuenta antes: si comprimirlo corta la función, no vuelve sin fin.
        await p.marcar(x.invoice_id, 'sin_pdf', 'Se cortó al subir su PDF.')
        const s = await e.subirPdf(x)
        await p.marcar(x.invoice_id, s.pdf === 'subido' ? 'hecha' : 'sin_pdf', s.motivo, false)
        if (s.pdf === 'subido') r.pdf_repuestos++
      } catch (err) {
        await p.marcar(x.invoice_id, 'sin_pdf', err instanceof Error ? err.message : String(err), false)
      } finally {
        await turno?.soltar().catch(() => {})
      }
    }
  }
  return r
}
