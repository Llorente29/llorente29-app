// supabase/functions/_shared/erp10Puerto.ts
//
// X10f (20/11) · Los puertos de verdad del envío a ERP10 (la base y el cliente de ERP10), los mismos
// para el botón (conta-erp10-escribir) y para la cola (conta-erp10-cola). Solo cambia «cómo»: el
// botón apunta «a_mano» y con la sesión de quien pulsa; la cola, «sola» y con la clave de servicio.

import { clienteErp10 } from './erp10Despacho.ts'
import { carpetaDe, type BaseCruda } from './erp10DesdeLaBase.ts'
import { marcarIspInterior } from './erp10IspInterior.ts'
import { contenidoDeAsiento, huellaAsiento } from './erp10Huella.ts'
import { todas } from './erp10LibroLeer.ts'
import { numeroErp10, OTRO_ABONO, type Envio, type ParteEnviada, type PuertoEscribir, type Subclase } from './erp10Escribir.ts'
import type { Probada, PuertoApuntar } from './erp10Sacar.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

/** Lo que sale ese mes, DESDE LA BASE: las cinco funciones de la pantalla y la carpeta de los PDF. */
// EMC13 · `delDespacho`: las facturas del despacho a su cliente, con la salida de la sociedad apagada. Sus abonos también van por la conexión.
export async function leerLaBase(db: Db, companyId: string, mes: string, o: { delDespacho?: boolean } = {}): Promise<BaseCruda> {
  const leer = async (fn: string) => {
    const { data, error } = await db.rpc(fn, { p_company: companyId, p_mes: mes })
    if (error) throw new Error(`no se ha podido leer lo que sale (${fn}): ${error.message}`)
    return (data ?? {}) as Record<string, unknown>
  }
  const { data: sal } = await db.from('conta_erp10_salida_empresa').select('carpeta_pdf, codigo_erp10').eq('company_id', companyId).maybeSingle()
  // ESP7 · Si los abonos de proveedor suben por la conexión. Aparte: si no se puede leer (staging antes de la tanda), siguen con el Excel.
  const { data: ab } = await db.from('conta_erp10_salida_empresa').select('abonos_solos').eq('company_id', companyId).maybeSingle()
  // R16 · Y el libro de IVA de cada día del TPV (conta_erp10_dias_tpv_libro, de la 20261122T0810): un día repartido no sale por
  // la conexión como una sola factura (Julio, 22/11).
  // R16b · Y cuánto vende cada una de sus facturas en cada cuenta.
  const [porSalir, recibidas, emitidas, asientos, dias, libroDias, ventasDias] = await Promise.all([
    leer('conta_erp10_por_salir'), leer('conta_erp10_recibidas_por_salir'), leer('conta_erp10_emitidas_por_salir'),
    leer('conta_erp10_asientos_por_salir'), leer('conta_erp10_dias_tpv_por_salir'), leer('conta_erp10_dias_tpv_libro'), leer('conta_erp10_dias_tpv_ventas'),
  ])
  // A30 · Las ISP, si son de España (las únicas que salen por la conexión).
  return { porSalir, recibidas: await marcarIspInterior(db, companyId, recibidas), emitidas, asientos, dias, libroDias, ventasDias, abonosSolos: o.delDespacho === true || ab?.abonos_solos === true, carpeta: carpetaDe(sal?.carpeta_pdf ?? null, sal?.codigo_erp10 ?? null) }
}

/**
 * Los números de ERP10 que ya son de otro asiento de Sumied (numeroErp10: con su ejercicio), TODOS: la base corta en 1.000 filas sin avisar,
 * y al pasar QBO de 1.000 envíos (22/12) lo que la propia salida había metido parecía de otro y los cobros quedaban en duda. Si no se
 * pueden leer, lanza: sin saber cuáles son nuestros no se decide si un asiento ya está.
 * Solo los de asientos que siguen validados: si uno se anuló en Sumied, el suyo sigue en ERP10 (el contraasiento no viaja) y el cobro
 * que se rehace puede ser ese mismo. Queda en duda para una persona, no se manda otra vez.
 */
export async function numerosUsados(srv: Db, o: { accountId: string; companyId: string }, entryId: string): Promise<Set<string>> {
  const filas = await todas((a, b) => srv.from('conta_erp10_envio').select('erp10_ejercicio, erp10_serie, erp10_documento, cobro_serie, cobro_documento, partes, journal_entry!inner(status)').eq('company_id', o.companyId).eq('account_id', o.accountId)
    .eq('estado', 'en_erp10').eq('journal_entry.status', 'validado').neq('entry_id', entryId).order('id').range(a, b), 'los números de ERP10 que ya son de Sumied')
  return new Set(filas.flatMap((x) => [numeroErp10(x.erp10_ejercicio, x.erp10_serie, x.erp10_documento), ...(x.cobro_documento ? [numeroErp10(x.erp10_ejercicio, x.cobro_serie, x.cobro_documento)] : []),
    ...((x.partes ?? []) as ParteEnviada[]).filter((q) => q.documento).map((q) => numeroErp10(q.ejercicio, q.serie, q.documento))]))
}

/** EMC13 · Los números de ERP10 que Sumied ya conoce de esa empresa: los que mandó (numerosUsados) y los que trajo de allí. */
export async function numerosConocidos(srv: Db, o: { accountId: string; companyId: string }, entryId: string): Promise<Set<string>> {
  const filas = await todas((a, b) => srv.from('journal_entry').select('external_year, external_series, external_number').eq('company_id', o.companyId).eq('account_id', o.accountId)
    .not('external_program', 'is', null).gte('entry_date', '2026-07-01').order('id').range(a, b), 'los asientos que Sumied trajo de ERP10')
  return new Set([...await numerosUsados(srv, o, entryId), ...filas.map((x) => numeroErp10(x.external_year, String(x.external_series ?? '').trim(), x.external_number))])
}

/**
 * El puerto del servidor para una empresa: su cliente de ERP10 (null si ya no está conectada), el envío
 * en conta_erp10_envio (con «como») y el lote en la salida de Sumied (con `apuntaCon`: la sesión de quien
 * pulsa, o el servidor en la cola).
 */
export async function puertosDelServidor(srv: Db, o: { accountId: string; companyId: string; quien: string | null; como: 'sola' | 'a_mano'; apuntaCon: Db; /** EMC13 · Leer el asiento de cada recibida que entra. */ comprobarAsiento?: boolean }):
  Promise<((mes: string) => PuertoEscribir & PuertoApuntar) | null> {
  const c = await clienteErp10(srv, o.accountId, o.companyId, { escribir: true })
  if (!c) return null
  return (mes) => ({
    hoy: hoyMadrid(),
    ...(o.comprobarAsiento ? { comprobarAsiento: true, conocidos: (entryId: string) => numerosConocidos(srv, o, entryId) } : {}),
    empresa: c.cliente.codEmpresa,
    tomar: async (entryId, clase) => {
      const { data, error } = await srv.rpc('conta_erp10_envio_tomar', { p_company: o.companyId, p_entry: entryId, p_clase: clase, p_quien_nombre: o.quien })
      if (error) throw new Error(`no se ha podido coger el asiento: ${error.message}`)
      return data as { tomado: boolean; envio: Envio }
    },
    poner: async (id, cambios) => {
      const { error } = await srv.from('conta_erp10_envio').update({ como: o.como, ...cambios, cambiado_en: new Date().toISOString() }).eq('id', id).eq('account_id', o.accountId)
      if (error) throw new Error(`no se ha podido apuntar lo que ha pasado: ${error.message}`)
    },
    pdf: async (ruta) => {
      const { data, error } = await srv.storage.from('conta-documentos').download(ruta)
      if (error || !data) throw new Error(`no se ha podido leer el PDF guardado: ${error?.message ?? 'vacío'}`)
      return new Uint8Array(await data.arrayBuffer())
    },
    erp10: {
      tieneSubcuenta: (k) => c.cliente.tieneSubcuenta(k),
      fichaSubcuenta: (k) => c.cliente.fichaSubcuenta(k),
      crearSubcuenta: (sc) => c.cliente.crearSubcuenta(sc),
      facturasDelMes: (m) => c.cliente.facturasDelMes(m),
      altaFactura: (fd) => c.cliente.altaFactura(fd),
      facturaSuelta: (e, s, d) => c.cliente.facturaSuelta(e, s, d),
      asientoSuelto: (e, s, d) => c.cliente.asientoSuelto(e, s, d),
      corregirAsiento: (ap) => c.cliente.corregirAsiento(ap),
      series: () => c.cliente.series(),
      subirDocumento: (d) => c.cliente.subirDocumento(d),
      apuntesDelMes: (m) => c.cliente.apuntesDelMes(m),
      apuntesDelDia: (d) => c.cliente.apuntesEntre(d, d),
      altaApunte: (ap) => c.cliente.altaApunte(ap),
    },
    // Los números de ERP10 que ya son de otro asiento de Sumied (y el cobro de un día de un solo asiento): un asiento no se enlaza a su gemelo.
    usados: (entryId) => numerosUsados(srv, o, entryId),
    apuntar: async (partidas, huellaLote) => {
      const { data, error } = await o.apuntaCon.rpc('conta_erp10_lote_apuntar', {
        p_company: o.companyId, p_mes: mes, p_partidas: partidas, p_quien_nombre: o.quien,
        p_ficheros: [{ nombre: o.como === 'sola' ? 'ERP10 (salida sola)' : 'ERP10 (por la conexión)', filas: partidas.length, huella: huellaLote }],
      })
      if (error) return { error: String(error.message) }
      return { lote: String((data as { lote: string }).lote) }
    },
    apuntado: async (lote, r) => {
      await srv.from('conta_erp10_salida_partida').update({ erp10_serie: r.serie ?? null, erp10_documento: r.documento ?? null })
        .eq('lote_id', lote).eq('entry_id', r.entryId).eq('account_id', o.accountId)
      await srv.from('conta_erp10_envio').update({ lote_id: lote, cambiado_en: new Date().toISOString() }).eq('entry_id', r.entryId).eq('account_id', o.accountId)
      await vincularAsiento(srv, o, r)
    },
  })
}

/** ESP5 · Cuánto vale un turno sin soltar (la función se cortó): más de lo que puede vivir una función (150 s). */
export const TURNO_S = 200

/**
 * ESP5 · El turno de una empresa para escribir en ERP10: uno solo a la vez, sea la cola o el botón (22/12: dos pasadas a la vez
 * pidieron número con 0,08 s de diferencia y ERP10 echó atrás la 2026/1/3127). Nulo si lo tiene otro. Si la base falla, lanza:
 * sin turno no se escribe.
 */
export async function tomarTurno(srv: Db, companyId: string, quien: 'cola' | 'boton'): Promise<string | null> {
  const { data, error } = await srv.rpc('conta_erp10_turno_tomar', { p_company: companyId, p_quien: quien, p_segundos: TURNO_S })
  if (error) throw new Error(`no se ha podido coger el turno para escribir en ERP10: ${error.message}`)
  return typeof data === 'string' ? data : null
}
/** Suelta el turno. Si falla, caduca solo. */
export async function soltarTurno(srv: Db, companyId: string, turno: string): Promise<void> {
  const { error } = await srv.rpc('conta_erp10_turno_soltar', { p_company: companyId, p_turno: turno })
  if (error) console.error(`turno de ERP10 sin soltar (caduca solo): ${error.message}`)
}

/**
 * ESP5 · El aviso de la última rectificativa de la empresa que ERP10 no guardó como se mandó, o null: mientras esté, no sale otra.
 * ESP7 · Las de venta (emitida) y los abonos de proveedor (recibida), cada uno por su lado: uno no para al otro.
 * Se libera como la prueba de una clase: al dar por igualado en el paso 3 después de esa.
 */
export async function rectificativaSinMirar(srv: Db, o: { accountId: string; companyId: string; clase: 'emitida' | 'recibida' }): Promise<string | null> {
  let q = srv.from('conta_erp10_envio').select('por_mirar, creado_en').eq('company_id', o.companyId).eq('account_id', o.accountId)
    // R16b · Sin mirar el estado: la devolución de un día que se cortó después también cuenta.
    .eq('clase', o.clase).not('por_mirar', 'is', null)
  // FRC2 · Una recibida con retención o con inversión del sujeto pasivo por mirar no para a los abonos: solo a las suyas (subclaseProbada).
  if (o.clase === 'recibida') q = q.like('por_mirar', `%${OTRO_ABONO}%`)
  const { data, error } = await q.order('creado_en', { ascending: false }).limit(1)
  if (error) throw new Error(`no se ha podido mirar cómo quedaron ${o.clase === 'emitida' ? 'las rectificativas' : 'los abonos'} en ERP10: ${error.message}`)
  const ultima = ((data ?? []) as { por_mirar: string; creado_en: string }[])[0]
  if (!ultima) return null
  const { data: ig, error: e2 } = await srv.from('conta_erp10_igualado').select('id').eq('company_id', o.companyId).eq('account_id', o.accountId).gt('igualado_en', ultima.creado_en).limit(1)
  if (e2) throw new Error(`no se ha podido leer el paso 3: ${e2.message}`)
  return ((ig ?? []) as unknown[]).length ? null : ultima.por_mirar
}

/**
 * A28 · ¿Ha salido ya a ERP10 una de esta subclase (una recibida con retención) y se ha dado por igualada después en el paso 3?
 * Sin columna nueva: las recibidas de la sociedad que están en ERP10 y cuyo asiento lleva una 4751 (la retención), desde que la
 * sociedad sale a ERP10. La primera, la más antigua; igualada, si hay un igualado posterior.
 * A30 · La recibida con inversión del sujeto pasivo, igual: por la 477 de su asiento (el IVA autoliquidado). Una recibida que no
 * es ISP no lleva 477 (leerRecibida no la deja salir). ESP9 · La intracomunitaria también lleva 477: se distingue por el tipo de IVA
 * de su asiento (tax_rate.treatment = intra_eu), y cada una se prueba por su lado.
 * FRC1 (26/12) · Igualada, también si Sumied leyó su asiento en ERP10 al entrar y es el suyo (asiento_visto_en). Si alguna salió con
 * el asiento mal (por_mirar), no lo está hasta que se dé por igualado después de esa.
 */
/** A30b · Desde cuándo vale la prueba de la ISP (la forma con ProrrataIva). */
export const ISP_PRUEBA_DESDE = '2026-12-05T17:30:00Z'

const CUENTA_DE_LA_SUBCLASE: Record<Subclase, { cuenta: string; que: string; desde?: string }> = {
  recibida_retencion: { cuenta: '4751%', que: 'llevan retención' },
  // A30b · Desde aquí la ISP se manda distinta (con ProrrataIva): la prueba de antes (la 2/418, que salió sin su 477 y QBO
  // completó a mano) no vale para esta forma. Cuenta como primera la primera ISP mandada desde esta fecha.
  recibida_isp: { cuenta: '477%', que: 'son de inversión del sujeto pasivo', desde: ISP_PRUEBA_DESDE },
  recibida_intra: { cuenta: '477%', que: 'son intracomunitarias' },
}
export async function subclaseProbada(db: Db, o: { accountId: string; companyId: string }, sub: Subclase): Promise<Probada> {
  const marca = CUENTA_DE_LA_SUBCLASE[sub]
  if (!marca) return { primera: null, igualada: false }
  const { data: z } = await db.from('conta_erp10_salida_empresa').select('desde').eq('company_id', o.companyId).eq('account_id', o.accountId).maybeSingle()
  let q = db.from('journal_ledger').select('entry_id').eq('company_id', o.companyId).eq('account_id', o.accountId).like('account_code', marca.cuenta)
  if (z?.desde) q = q.gte('entry_date', z.desde)
  const { data: ls, error: e1 } = await q.limit(5000)
  if (e1) throw new Error(`no se ha podido leer qué recibidas ${marca.que}: ${e1.message}`)
  let ids = [...new Set(((ls ?? []) as { entry_id: string }[]).map((l) => l.entry_id))]
  if (ids.length && marca.cuenta === '477%') {
    const { data: tipos, error: e3 } = await db.from('tax_rate').select('id').eq('treatment', 'intra_eu')
    if (e3) throw new Error(`no se ha podido leer qué recibidas ${marca.que}: ${e3.message}`)
    let q2 = db.from('journal_ledger').select('entry_id').eq('company_id', o.companyId).eq('account_id', o.accountId).in('tax_rate_id', ((tipos ?? []) as { id: string }[]).map((t) => t.id))
    if (z?.desde) q2 = q2.gte('entry_date', z.desde)
    const { data: ue, error: e4 } = await q2.limit(5000)
    if (e4) throw new Error(`no se ha podido leer qué recibidas ${marca.que}: ${e4.message}`)
    const intra = new Set(((ue ?? []) as { entry_id: string }[]).map((l) => l.entry_id))
    ids = ids.filter((id) => intra.has(id) === (sub === 'recibida_intra'))
  }
  let primera: string | null = null, mala: string | null = null, vista = false
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from('conta_erp10_envio').select('creado_en, por_mirar, asiento_visto_en').eq('company_id', o.companyId).eq('account_id', o.accountId)
      .eq('clase', 'recibida').eq('estado', 'en_erp10').in('entry_id', ids.slice(i, i + 100)).gte('creado_en', marca.desde ?? '1970-01-01T00:00:00Z').order('creado_en', { ascending: true }).limit(100)
    if (error) throw new Error(`no se ha podido leer lo que ya ha salido a ERP10: ${error.message}`)
    for (const x of (data ?? []) as { creado_en: string; por_mirar?: string | null; asiento_visto_en?: string | null }[]) {
      if (!primera || x.creado_en < primera) primera = x.creado_en
      if (x.por_mirar && (!mala || x.creado_en > mala)) mala = x.creado_en
      if (x.asiento_visto_en) vista = true
    }
  }
  if (!primera) return { primera: null, igualada: false }
  if (vista && !mala) return { primera, igualada: true }
  const { data: ig, error: e2 } = await db.from('conta_erp10_igualado').select('id').eq('company_id', o.companyId).eq('account_id', o.accountId).gt('igualado_en', mala ?? primera).limit(1)
  if (e2) throw new Error(`no se ha podido leer el paso 3: ${e2.message}`)
  return { primera, igualada: ((ig ?? []) as unknown[]).length > 0 }
}
/**
 * R16b · ¿Ha salido ya a ERP10 un día del TPV de esta sociedad y se ha dado por igualada después en el paso 3? Es la misma puerta que
 * pone el botón al primer día (conta-erp10-escribir): sin ella, la cola sacaría sola la primera de una forma que nadie ha comprobado.
 */
export async function diaProbado(db: Db, o: { accountId: string; companyId: string }): Promise<boolean> {
  const { data, error } = await db.from('conta_erp10_envio').select('creado_en').eq('company_id', o.companyId).eq('account_id', o.accountId)
    .eq('clase', 'emitida').eq('dia', true).eq('estado', 'en_erp10').order('creado_en', { ascending: true }).limit(1)
  if (error) throw new Error(`no se ha podido leer qué días del TPV han salido ya a ERP10: ${error.message}`)
  const primero = ((data ?? []) as { creado_en: string }[])[0]?.creado_en
  if (!primero) return false
  const { data: ig, error: e2 } = await db.from('conta_erp10_igualado').select('id').eq('company_id', o.companyId).eq('account_id', o.accountId).gt('igualado_en', primero).limit(1)
  if (e2) throw new Error(`no se ha podido leer el paso 3: ${e2.message}`)
  return ((ig ?? []) as unknown[]).length > 0
}


/**
 * SYN1 · Apunta el vínculo de un asiento de sociedad que ya está en ERP10 (clave: ejercicio, serie y documento) con la huella de
 * su contenido en Sumied. La de ERP10 se pone cuando se lea (SYN4). Si falla, no falla el envío: se registra y lo rellena
 * conta_erp10_vinculo_rellenar desde conta_erp10_envio.
 */
async function vincularAsiento(srv: Db, o: { companyId: string }, r: { entryId: string; clase?: string; ejercicio?: string; serie?: string; documento?: number; estado: string }): Promise<void> {
  if ((r.estado !== 'en_erp10' && r.estado !== 'ya_estaba') || !r.documento || !r.serie || !/^\d{4}$/.test(String(r.ejercicio ?? ''))) return
  try {
    const { data: e } = await srv.from('journal_entry').select('entry_date').eq('id', r.entryId).maybeSingle()
    const { data: ls } = await srv.from('journal_line').select('debit, credit, company_account:company_account_id(code)').eq('entry_id', r.entryId)
    let huella: string | null = null
    if (e?.entry_date && Array.isArray(ls) && ls.length) {
      huella = await huellaAsiento(contenidoDeAsiento(String(e.entry_date), ls.map((l: { debit: number; credit: number; company_account: { code: string } | null }) => ({ cuenta: l.company_account?.code ?? '', debit: Number(l.debit), credit: Number(l.credit) }))))
    }
    const { error } = await srv.rpc('conta_erp10_vinculo_apuntar', {
      p_company: o.companyId, p_modo: 'sociedad', p_clase: r.clase === 'recibida' || r.clase === 'emitida' ? r.clase : 'asiento', p_doc_tabla: 'journal_entry', p_doc_id: r.entryId,
      p_origen: 'sumied', p_ejercicio: Number(r.ejercicio), p_serie: r.serie, p_actividad: null, p_numero: r.documento, p_huella_sumied: huella, p_huella_erp10: null,
    })
    if (error) console.log(JSON.stringify({ vinculo_sin_apuntar: String(error.message) }))
  } catch (e) {
    console.log(JSON.stringify({ vinculo_sin_apuntar: e instanceof Error ? e.message : String(e) }))
  }
}
