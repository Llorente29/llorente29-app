// supabase/functions/_shared/erp10Sacar.ts
//
// X10f (20/11) · LA MISMA PIEZA PARA EL BOTÓN Y PARA LA COLA. Lo que hacía conta-erp10-escribir
// después de leer la base, aquí, para que conta-erp10-cola (lo validado que sale solo) haga
// exactamente lo mismo:
//   · sacarYApuntar: cada uno de lo que sale (sacarUno: la recibida, la emitida, el asiento o el día
//     del TPV), en orden, y si uno falla los demás siguen; lo que ha entrado (o ya estaba sin apuntar)
//     se apunta en la salida de Sumied en un lote, con la huella de su fila (la misma que el Excel), y el
//     número de ERP10 va a su partida y a su envío;
//   · pasadaDeLaCola: lo que le toca salir solo (conta_erp10_cola, en el orden en que se validó),
//     por empresa y mes, con sacarYApuntar. Lo que no puede salir por la conexión (lleva retención, no
//     cabe su cuenta…) se queda parado con su porqué y no se vuelve a coger.
// Los dos, con puertos: sin red ni base aquí (las pruebas, con el ERP10 simulado).

import { loQueSaleDesdeLaBase, type BaseCruda, type ParaEscribir } from './erp10DesdeLaBase.ts'
import { nombrePdfLibro } from './erp10LibroIngresos.ts'
import { partidasDeLoQueSale, PRIMERA_SUBCLASE, sacarUno, SIN_COMPROBAR_SUBCLASE, subclaseDe, subirPdf, type PuertoEscribir, type Resultado, type Subclase } from './erp10Escribir.ts'

export type Partida = { entry_id: string; clase: 'recibida' | 'emitida' | 'asiento'; huella: string }

/** Cómo se apunta un lote en la salida de Sumied, y qué se hace con cada uno cuando ya está apuntado. */
export interface PuertoApuntar {
  apuntar(partidas: Partida[], huellaLote: string): Promise<{ lote: string } | { error: string }>
  apuntado(lote: string, r: Resultado): Promise<void>
}

/** ESP5 y ESP7 · Lo que corrige otra factura y se vigila al entrar: una rectificativa de venta o un abono de proveedor. */
export type Corrige = 'emitida' | 'recibida'
export function corrige(x: ParaEscribir): Corrige | null {
  if (x.clase === 'emitida') return x.api.rectifica ? 'emitida' : null
  // R16b · Un día del TPV con una devolución: va en negativo y se vigila igual que una rectificativa de venta.
  if (x.clase === 'dia') return x.api.partes?.some((q) => q.clase === 'devolucion') ? 'emitida' : null
  return x.clase === 'recibida' && x.api.abonoPorApi ? 'recibida' : null
}

const huellaDe = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('')

/**
 * Saca a ERP10 lo que sale (armado desde la base) y lo apunta. `tope`: si dice que no queda tiempo, lo
 * que falta vuelve en «quedan» (la siguiente llamada lo saca).
 */
export async function sacarYApuntar(base: Awaited<ReturnType<typeof loQueSaleDesdeLaBase>>, p: PuertoEscribir & PuertoApuntar, tope: () => boolean = () => false): Promise<{
  resultados: Resultado[]; quedan: string[]; sinApuntar: string | null
}> {
  const resultados: Resultado[] = base.noSalen.map((x) => ({ entryId: x.entryId, numero: '', estado: 'no_pudo' as const, porque: x.porque }))
  const quedan: string[] = []
  let parada: string | null = null
  // ESP5 · Y si no ha guardado bien una rectificativa, no se manda ninguna otra; las facturas siguen.
  // ESP7 · Los abonos de proveedor, igual y por su lado.
  const paradaDe: Record<Corrige, string | null> = { emitida: null, recibida: null }
  // FRC2 · Y las de una subclase (con retención, con inversión del sujeto pasivo) si ERP10 ha hecho mal el asiento de una.
  const paradaSub = new Map<Subclase, string>()
  for (const x of base.salen) {
    const sub = subclaseDe(x)
    if (sub && paradaSub.has(sub)) { resultados.push({ entryId: x.entryId, numero: x.numero, clase: 'recibida', estado: 'no_pudo', porque: `No se ha mandado: ${paradaSub.get(sub)}` }); continue }
    const cor = corrige(x)
    if (cor && paradaDe[cor]) { resultados.push({ entryId: x.entryId, numero: x.numero, clase: cor, estado: 'no_pudo', porque: `No se ha mandado: ${paradaDe[cor]}` }); continue }
    // X38 · ERP10 no ha respetado la serie de una: las demás no se mandan (lo que ya ha entrado se apunta igual).
    if (parada) { resultados.push({ entryId: x.entryId, numero: x.numero, clase: x.clase, estado: 'no_pudo', porque: `No se ha mandado: ${parada}` }); continue }
    if (tope()) { quedan.push(x.entryId); continue }
    // Si uno falla, los demás siguen: cada uno dice lo suyo. Un día puede dar dos (su factura y su cobro, si va aparte).
    const rs = await sacarUno(x, base.cuentasNuevas, p)
    resultados.push(...rs)
    const p0 = rs.find((r) => r.parar)
    if (p0) parada = p0.porque ?? 'ERP10 no ha respetado la serie.'
    paradaDe.emitida ??= rs.find((r) => r.pararRectificativas)?.porque ?? null
    paradaDe.recibida ??= rs.find((r) => r.pararAbonos)?.porque ?? null
    for (const r of rs) if (r.pararSubclase) paradaSub.set(r.pararSubclase, r.porque ?? 'ERP10 no ha hecho bien el asiento de otra como ella.')
  }
  // Lo que ha entrado (o ya estaba) y no está apuntado en la salida de Sumied: un lote, con la huella de su fila (de la base).
  // R16b · Un día no se apunta hasta que ha entrado también su cobro: apuntado, dejaría de salir y el cobro se quedaría solo.
  const entrado = (r: Resultado) => r.estado === 'en_erp10' || r.estado === 'ya_estaba'
  const sinCobro = new Set(resultados.filter((r) => r.cobroDe && !entrado(r)).map((r) => r.cobroDe))
  const porApuntar = resultados.filter((r) => entrado(r) && r.sinApuntar && !sinCobro.has(r.entryId))
  let sinApuntar: string | null = null
  if (porApuntar.length) {
    const deLaBase = partidasDeLoQueSale(base.salen)
    const partidas = porApuntar.map((r) => ({ entry_id: r.entryId, clase: deLaBase.get(r.entryId)!.clase, huella: deLaBase.get(r.entryId)!.huella }))
    const l = await p.apuntar(partidas, await huellaDe(partidas.map((x) => x.huella).join('|')))
    if ('error' in l) {
      sinApuntar = `Están en ERP10, pero no se han apuntado en la salida de Sumied (${l.error}). Vuelve a pulsar: no se meten otra vez, solo se apuntan.`
    } else {
      for (const r of porApuntar) { await p.apuntado(l.lote, r); r.sinApuntar = false }
    }
  }
  return { resultados, quedan, sinApuntar }
}

// ── A28 · La primera de una subclase (una recibida con retención), sola ─────────────────────

/** Si ya ha salido una de la subclase (la más antigua) y si se ha dado por igualada después en el paso 3. */
export type Probada = { primera: string | null; igualada: boolean }

/**
 * A28 · El botón: la primera de una subclase (una recibida con retención) sale sola, y las demás de esa subclase después de
 * comprobarla en el paso 3. Lo demás de la salida sigue su camino. Sin probar: sale la primera y las otras vuelven sin
 * mandarse («sale sola, para probar»); con la de prueba sin igualar: no sale ninguna de la subclase. Nada se escribe de las
 * que se apartan (ni en ERP10 ni en su envío): vuelven a salir al pulsar otra vez.
 */
export function apartarSubclase<T extends { clase: string; entryId: string; api?: unknown }>(salen: readonly T[], sub: Subclase, p: Probada):
  { salen: T[]; apartadas: { entryId: string; porque: string }[] } {
  if (p.primera && p.igualada) return { salen: [...salen], apartadas: [] }
  const quedan: T[] = []
  const apartadas: { entryId: string; porque: string }[] = []
  let primeraDentro = false
  for (const x of salen) {
    if (subclaseDe(x) !== sub) { quedan.push(x); continue }
    if (!p.primera && !primeraDentro) { primeraDentro = true; quedan.push(x); continue }
    apartadas.push({ entryId: x.entryId, porque: p.primera ? SIN_COMPROBAR_SUBCLASE[sub] : PRIMERA_SUBCLASE[sub] })
  }
  return { salen: quedan, apartadas }
}
/** A28 · Lo que la cola deja parado de una subclase sin probar: la prueba la hace una persona, con el botón. */
export const PARADA_SUBCLASE: Record<Subclase, string> = {
  recibida_retencion: 'Lleva retención y es de las primeras de esta sociedad: no sale sola. Sácala con «Salida a ERP10» (la primera, sola), compruébala en el paso 3 y después saca las demás con el botón; las siguientes ya saldrán solas.',
  recibida_isp: 'Es de inversión del sujeto pasivo y es de las primeras de esta sociedad: no sale sola. Sácala con «Salida a ERP10» (la primera, sola), compruébala en el paso 3 y después saca las demás con el botón; las siguientes ya saldrán solas.',
  recibida_intra: 'Es intracomunitaria y es de las primeras de esta sociedad: no sale sola. Sácala con «Salida a ERP10» (la primera, sola), compruébala en el paso 3 y después saca las demás con el botón; las siguientes ya saldrán solas.',
}

/**
 * FRC1 (26/12, Julio: «no se pueden quedar pendientes») · Las subclases cuya primera saca la cola, sola: al entrar, Sumied lee el
 * asiento que ha hecho ERP10 y, si es el suyo, la da por probada (subclaseProbada) y las demás salen en la pasada siguiente. Si no,
 * queda por mirar y no sale otra. FRC2 · La inversión del sujeto pasivo, también: ERP10 no le pone su 477, y Sumied se la pone al
 * entrar y lo vuelve a leer (mirarAsiento).
 */
export const SE_PRUEBA_SOLA: ReadonlySet<Subclase> = new Set<Subclase>(['recibida_retencion', 'recibida_isp', 'recibida_intra'])

/** R16b · Lo que la cola deja parado hasta que se comprueba el primer día. */
export const PARADO_PRIMER_DIA = 'Es de los primeros días de ventas del TPV de esta sociedad: no sale solo. Sácalo con «Salida a ERP10» (el primero, solo), compruébalo en el paso 3 y después saca los demás con el botón; los siguientes ya saldrán solos.'

// ── La cola ─────────────────────────────────────────────────────────────────────────

export type EnCola = { entry_id: string; account_id: string; company_id: string; entry_date: string }

/** Lo de una empresa para la cola: su base de un mes y sus puertos de ese mes (o null: ya no está conectada). */
export type EmpresaEnCola = {
  base(mes: string): Promise<BaseCruda>; puerto(mes: string): PuertoEscribir & PuertoApuntar
  /** A28 · Si la subclase ya está probada (salió una y se igualó después). Sin esto, ninguna subclase sale sola. */
  probada?(sub: Subclase): Promise<Probada>
  /** R16b · Si el primer día del TPV ya salió (con el botón, solo) y se igualó después. */
  diaProbado?(): Promise<boolean>
  /** ESP5 · El aviso de una rectificativa (ESP7: o de un abono) que ERP10 no guardó como se mandó: mientras esté sin mirar, no sale ninguna otra de su clase. */
  rectificativaSinMirar?(clase: Corrige): Promise<string | null>
}

/** ESP4 · Una factura que está en ERP10 (la escribió Sumied) sin su PDF. */
export type PdfPendiente = { envio_id: string; account_id: string; company_id: string; entry_date: string; ejercicio: string; serie: string; documento: number; numero: string; ruta: string }

export interface PuertoCola {
  pendientes(limite: number): Promise<EnCola[]>
  /** ESP4 · Las que están en ERP10 sin su PDF (conta_erp10_pdf_pendientes). */
  sinPdf?(limite: number): Promise<PdfPendiente[]>
  /**
   * ESP5 · El turno de la empresa para escribir en ERP10 (conta_erp10_turno_tomar): null si lo tiene otra pasada o el botón, y
   * entonces lo de esa empresa se deja para la siguiente. Se suelta al acabar con la empresa.
   */
  turno?(companyId: string): Promise<{ soltar(): Promise<void> } | null>
  empresa(companyId: string, accountId: string): Promise<EmpresaEnCola | null>
}

export type Pasada = { cogidos: number; en_erp10: number; ya_estaban: number; no_pudo: number; parados: number; sin_conexion: number; para_la_siguiente: number; ocupadas: number; sin_apuntar: number; pdf_repuestos: number }

/**
 * Una pasada de la cola: lo que le toca, agrupado por empresa y mes en el orden en que llegó (el de
 * validar), y cada grupo con sacarYApuntar. Lo que no puede salir por la conexión se deja parado con su
 * porqué. Un fallo de una empresa (su conexión, su base) no para a las demás.
 * ESP2 (22/12) · `pdfs`: cuántos PDF sube como mucho una pasada. Comprimir cada uno gasta CPU, y al pasarse la función se corta
 * a medias (546) con las facturas dentro de ERP10 y sin apuntar. Lo que queda lo coge la pasada siguiente.
 */
export async function pasadaDeLaCola(p: PuertoCola, o: { limite?: number; pdfs?: number; /** SOC6 · Solo los PDF que faltan: no sale ninguna factura ni ningún asiento. */ soloPdf?: boolean; tope?: () => boolean; aviso?: (texto: string) => void } = {}): Promise<Pasada> {
  let subidos = 0
  const tope = () => (o.pdfs != null && subidos >= o.pdfs) || (o.tope?.() ?? false)
  const r: Pasada = { cogidos: 0, en_erp10: 0, ya_estaban: 0, no_pudo: 0, parados: 0, sin_conexion: 0, para_la_siguiente: 0, ocupadas: 0, sin_apuntar: 0, pdf_repuestos: 0 }
  const cola = o.soloPdf ? [] : await p.pendientes(o.limite ?? 20)
  r.cogidos = cola.length
  const grupos = new Map<string, { companyId: string; accountId: string; meses: Map<string, string[]> }>()
  for (const x of cola) {
    const g = grupos.get(x.company_id) ?? { companyId: x.company_id, accountId: x.account_id, meses: new Map() }
    const mes = `${x.entry_date.slice(0, 7)}-01`
    g.meses.set(mes, [...(g.meses.get(mes) ?? []), x.entry_id])
    grupos.set(x.company_id, g)
  }
  for (const g of grupos.values()) {
    let turno: { soltar(): Promise<void> } | null = null
    try {
      const e = await p.empresa(g.companyId, g.accountId)
      if (!e) { r.sin_conexion += [...g.meses.values()].flat().length; continue }
      if (p.turno && !(turno = await p.turno(g.companyId))) { r.ocupadas += [...g.meses.values()].flat().length; continue }
      // ESP5 · ¿Hay una rectificativa que ERP10 guardó mal y nadie ha mirado? Se mira una vez, y solo si sale alguna.
      const sinMirar = new Map<Corrige, string | null>()
      let diaProbado: boolean | null = null
      for (const [mes, ids] of g.meses) {
        if (tope()) { r.para_la_siguiente += ids.length; continue }
        const base = await loQueSaleDesdeLaBase(await e.base(mes), ids)
        const deLaEmpresa = e.puerto(mes)
        const puerto = { ...deLaEmpresa, pdf: (ruta: string) => { subidos++; return deLaEmpresa.pdf(ruta) } }
        // Lo que no puede salir por la conexión: parado con su porqué (y la cola no lo vuelve a coger).
        for (const x of base.noSalen) {
          if (!x.parado) continue
          const t = await puerto.tomar(x.entryId, x.parado)
          if (!t.tomado) {
            // ESP5 · Ya está en ERP10 (la metió una persona) y por aquí no se puede apuntar: que la cola deje de cogerla.
            if (t.envio.estado === 'en_erp10' && !t.envio.lote_id) { await puerto.poner(t.envio.id, { como: 'excel', intentos: Math.max(3, t.envio.intentos) }); r.parados++ }
            continue
          }
          await puerto.poner(t.envio.id, { estado: 'no_pudo', motivo: x.porque, como: 'excel' })
          r.parados++
        }
        // A28 · Una subclase sin probar (una recibida con retención antes de que una se haya comprobado en el paso 3): la cola
        // no la saca; se queda parada con su porqué (no la vuelve a coger) y la saca una persona con el botón.
        const probadas = new Map<Subclase, Probada | null>()
        const enPrueba = new Set<Subclase>()
        const salen = []
        for (const x of base.salen) {
          const cor = corrige(x)
          if (cor && e.rectificativaSinMirar) {
            if (!sinMirar.has(cor)) sinMirar.set(cor, await e.rectificativaSinMirar(cor))
            const aviso = sinMirar.get(cor)
            if (aviso) {
              const t = await puerto.tomar(x.entryId, cor)
              if (!t.tomado) { salen.push(x); continue }
              await puerto.poner(t.envio.id, { estado: 'no_pudo', motivo: `No ha salido: ${aviso}`, intentos: Math.max(3, t.envio.intentos) })
              r.parados++
              continue
            }
          }
          // R16b · El primer día del TPV lo saca una persona, solo, y lo comprueba en el paso 3, como con el botón.
          if (x.clase === 'dia' && e.diaProbado) {
            diaProbado ??= await e.diaProbado()
            if (!diaProbado) {
              const t = await puerto.tomar(x.entryId, 'emitida')
              if (t.tomado) { await puerto.poner(t.envio.id, { estado: 'no_pudo', motivo: PARADO_PRIMER_DIA, intentos: Math.max(3, t.envio.intentos) }); r.parados++ }
              // Con la factura dentro y el cobro sin entrar: también espera a una persona (el botón lo termina).
              else if (t.envio.estado === 'en_erp10' && !t.envio.lote_id) await puerto.poner(t.envio.id, { intentos: Math.max(3, t.envio.intentos), como: 'excel' })
              continue
            }
          }
          const sub = subclaseDe(x)
          if (!sub) { salen.push(x); continue }
          if (!probadas.has(sub)) probadas.set(sub, e.probada ? await e.probada(sub) : null)
          const pr = probadas.get(sub)
          if (pr?.primera && pr.igualada) { salen.push(x); continue }
          // FRC1 · La primera de las que se prueban solas sale, una; las demás esperan a la pasada siguiente, sin cogerlas.
          if (pr && !pr.primera && SE_PRUEBA_SOLA.has(sub)) {
            if (enPrueba.has(sub)) r.para_la_siguiente++
            else { enPrueba.add(sub); salen.push(x) }
            continue
          }
          const t = await puerto.tomar(x.entryId, 'recibida')
          // Si ya está en ERP10 sin apuntar (se cortó al entrar), sigue: se mira su asiento y se apunta, sin mandarla otra vez.
          if (!t.tomado) { if (t.envio.estado === 'en_erp10' && !t.envio.lote_id) salen.push(x); continue }
          await puerto.poner(t.envio.id, { estado: 'no_pudo', motivo: PARADA_SUBCLASE[sub], intentos: Math.max(3, t.envio.intentos) })
          r.parados++
        }
        // Lo que salga ahora puede quedar mal guardado: en el mes siguiente de esta pasada se vuelve a mirar.
        sinMirar.clear()
        const hecho = await sacarYApuntar({ ...base, salen, noSalen: [] }, puerto, tope)
        // ESP4 · Lo que al armarlo no cabe por la conexión (un abono): parado con su porqué, y la cola no lo vuelve a coger.
        for (const x of hecho.resultados) {
          if (!x.noSale || (x.clase !== 'recibida' && x.clase !== 'emitida' && x.clase !== 'dia')) continue
          const t = await puerto.tomar(x.entryId, x.clase === 'dia' ? 'emitida' : x.clase)
          if (!t.tomado) continue
          await puerto.poner(t.envio.id, { estado: 'no_pudo', motivo: x.porque ?? null, como: 'excel' })
          r.parados++
        }
        // R16b · Un día con su factura dentro y el cobro sin entrar se vuelve a intentar, tres veces; después espera a una persona.
        for (const x of hecho.resultados) {
          if (!x.cobroDe || x.estado === 'en_erp10' || x.estado === 'ya_estaba') continue
          const t = await puerto.tomar(x.cobroDe, 'emitida')
          if (t.tomado) continue
          const intentos = t.envio.intentos + 1
          await puerto.poner(t.envio.id, { intentos, ...(intentos > 3 ? { como: 'excel' } : {}) })
        }
        r.en_erp10 += hecho.resultados.filter((x) => x.estado === 'en_erp10').length
        r.ya_estaban += hecho.resultados.filter((x) => x.estado === 'ya_estaba').length
        r.no_pudo += hecho.resultados.filter((x) => x.estado === 'no_pudo' && !x.noSale).length
        r.para_la_siguiente += hecho.quedan.length
        if (hecho.sinApuntar) { r.sin_apuntar++; o.aviso?.(hecho.sinApuntar) }
      }
    } catch (err) {
      // La conexión de esta empresa (un freno, las claves): sus envíos no se han cogido; la siguiente pasada lo intenta.
      r.sin_conexion += [...g.meses.values()].flat().length
      o.aviso?.(`${g.companyId}: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      await turno?.soltar().catch(() => {})
    }
  }
  // ESP4 · Y con lo que sobre de la pasada, los PDF que ERP10 no guardó a la primera.
  if (p.sinPdf && !tope()) {
    const puertos = new Map<string, EmpresaEnCola | null>()
    for (const x of await p.sinPdf(o.pdfs != null ? Math.max(1, o.pdfs - subidos) : 5)) {
      if (tope()) break
      let turno: { soltar(): Promise<void> } | null = null
      try {
        if (!puertos.has(x.company_id)) puertos.set(x.company_id, await p.empresa(x.company_id, x.account_id))
        const e = puertos.get(x.company_id)
        if (!e || (p.turno && !(turno = await p.turno(x.company_id)))) continue
        subidos++
        const puerto = e.puerto(`${x.entry_date.slice(0, 7)}-01`)
        const hecho = await subirPdf({ ruta: x.ruta, nombre: nombrePdfLibro(x.numero) }, x.ejercicio, x.serie, x.documento, puerto)
        await puerto.poner(x.envio_id, { pdf: hecho.estado, motivo: hecho.motivo })
        if (hecho.estado === 'subido') r.pdf_repuestos++
      } catch (err) {
        o.aviso?.(`${x.company_id}: ${err instanceof Error ? err.message : String(err)}`)
      } finally {
        await turno?.soltar().catch(() => {})
      }
    }
  }
  return r
}
