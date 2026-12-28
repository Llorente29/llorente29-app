// src/modules/conta/services/estimacionService.ts
//
// AUT1 (13/12) · Lo de un autónomo en estimación, contra la base. Nombres comprobados contra producción
// (information_schema, 13/12) y contra la migración 20261213T0745:
//   · company_tax_profile.tax_regime (el régimen; nulo = plan general);
//   · conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130, no_computa, recargo): catálogo global;
//   · company_activity (id, company_id, kind, iae_code, description, is_main, ended_on, erp10_number, vat_regime,
//     income_group, expense_group, erp10_epigrafe —FIX2: el epígrafe tal como vino de ERP10—);
//   · conta_estimacion_grupo (documento, documento_id, actividad_id, grupo, cambiado_por_nombre) y
//     conta_estimacion_grupo_poner(p_company, p_documento, p_documento_id, p_grupo, p_actividad, p_quien_nombre);
//   · conta_otro_movimiento (id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif, cobro_fecha,
//     cobro_medio) y conta_otro_movimiento_linea (movimiento_id, posicion, grupo, concepto, importe), con
//     conta_otro_guardar y conta_otro_borrar;
//   · las emitidas (customer_invoice, como el libro del X39: libroIngresosService) y las recibidas (supplier_invoice:
//     id, company_id, status, doc_kind, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total,
//     tax_total, withholding_amount, grand_total, discarded_at).
//   · GRP1 (14/12): conta_estimacion_linea (grupo_id → conta_estimacion_grupo.id, emitida_id → conta_estimacion_emitida.id,
//     posicion, grupo, concepto, base, iva, recargo, retencion) y conta_estimacion_guardar_lineas(p_company, p_documento,
//     p_documento_id, p_lineas, p_actividad, p_cobro, p_quien_nombre), de la migración 20261214T0850.

import { mensaje, rpc, rpcFilas, tabla } from '@/modules/conta/services/bd'
import { leerTodas, paginas, porTrozos } from '@/modules/conta/lib/leerTodas'
import { epigrafeQueSeEnsena } from '@/modules/conta/empresa/datosEmpresa'
import { leerFacturasLibroEntre, leerModoSalida } from '@/modules/conta/services/libroIngresosService'
import { aRegimen, type Regimen } from '@/modules/conta/estimacion/regimen'
import { actividadPrincipal, cent, conSignoDeAbono, type ActividadLibro, type FacturaParaLibro, type Grupo, type GrupoPuesto, type LineaGuardada, type OtroParaLibro, type ReglasGrupo, type TipoLibro } from '@/modules/conta/estimacion/libro'
import { numeroLibro } from '@/modules/conta/erp10/libroIngresos'
import { origenDe, type CargoBanco } from '@/modules/conta/estimacion/recibidas'
import type { ContextoActividad } from '@/modules/conta/estimacion/actividad'
import { esEstimacion } from '@/modules/conta/estimacion/regimen'

type Fila = Record<string, unknown>
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const noExiste = (e: { code?: string | null; message: string }) => e.code === '42P01' || e.code === '42703' || /does not exist|could not find/i.test(e.message)

/** El régimen de la empresa. En una base sin la 0745, el plan general. */
export async function leerRegimen(accountId: string, companyId: string): Promise<Regimen> {
  const { data, error } = await tabla('company_tax_profile').select('*').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer el régimen de la empresa', error))
  return aRegimen((data as Fila | null)?.tax_regime)
}

/**
 * Lo cambia. Devuelve la frase de lo que ha quedado (regla 8). Al entrar en módulos o salir de ellos cambian sus modelos (el 131 en vez del
 * 130, o al revés): se recalculan aquí, y se dice que su I.V.A. se cambia aparte.
 */
export async function guardarRegimen(accountId: string, companyId: string, userId: string | null, r: Regimen, texto: string, antes: Regimen | null = null): Promise<string> {
  const { data, error } = await tabla('company_tax_profile').update({ tax_regime: r, updated_by: userId })
    .eq('account_id', accountId).eq('company_id', companyId).select('tax_regime')
  if (error) throw new Error(mensaje('No se ha guardado el régimen', error))
  if (!((data ?? []) as Fila[]).length) throw new Error('No se ha guardado el régimen: la empresa aún no tiene sus impuestos puestos. Ponlos en «Tus impuestos».')
  const hecho = `Guardado: tipo de régimen «${texto}».`
  if (antes === r || (antes !== 'objetiva' && r !== 'objetiva')) return hecho
  const iva = r === 'objetiva' ? 'En módulos, su I.V.A. es el simplificado (o el recargo de equivalencia): míralo en «Tus impuestos».' : 'Si su I.V.A. era el simplificado, cámbialo en «Tus impuestos».'
  try {
    // Sin pasar por impuestosService: importarlo aquí hace un ciclo entre trozos del build y la app no arranca (e2e 51210357280).
    const filas = await rpc<{ modelo: string; presenta: boolean }[]>('conta_impuesto_obligaciones_calcular', { p_company: companyId })
    const modelos = filas.filter((f) => f.presenta).map((f) => f.modelo).sort()
    return `${hecho} Sus modelos ahora: ${modelos.join(', ') || 'ninguno'}. ${iva}`
  } catch (e) {
    return `${hecho} No se han podido recalcular sus modelos (${e instanceof Error ? e.message : String(e)}): cámbialos en «Tus impuestos». ${iva}`
  }
}

/** El catálogo de grupos de un tipo, en orden. */
export async function leerGrupos(tipo: TipoLibro): Promise<Grupo[]> {
  const { data, error } = await tabla('conta_grupo_estimacion').select('codigo, descripcion, tipo_oficial, casilla_130, no_computa').eq('tipo', tipo).order('codigo')
  if (error) throw new Error(mensaje(`No se han podido leer los grupos de ${tipo}`, error))
  return ((data ?? []) as Fila[]).map((g) => ({ codigo: String(g.codigo), descripcion: String(g.descripcion ?? ''), tipoOficial: String(g.tipo_oficial ?? ''), casilla130: txt(g.casilla_130), noComputa: g.no_computa === true }))
}

export interface ActividadFicha extends ActividadLibro {
  kind: string; iae: string | null
  /** FIX2 · El epígrafe como se enseña: el de ERP10 tal cual («849.5»), o el del catálogo escrito con su punto. */
  epigrafe: string | null
  principal: boolean; viva: boolean; regimenIva: string | null
}

/** Las actividades de la empresa, con lo de ERP10. */
export async function leerActividades(accountId: string, companyId: string): Promise<ActividadFicha[]> {
  const { data, error } = await tabla('company_activity').select('*').eq('account_id', accountId).eq('company_id', companyId)
    .order('is_main', { ascending: false }).order('started_on')
  if (error) throw new Error(mensaje('No se han podido leer las actividades', error))
  return ((data ?? []) as Fila[]).map((a) => ({
    id: String(a.id), numero: a.erp10_number == null ? null : Number(a.erp10_number), descripcion: String(a.description ?? ''),
    grupoIngresos: txt(a.income_group), grupoGastos: txt(a.expense_group), kind: String(a.kind ?? ''), iae: txt(a.iae_code),
    epigrafe: epigrafeQueSeEnsena(txt(a.erp10_epigrafe), txt(a.iae_code)),
    principal: a.is_main === true, viva: !a.ended_on, regimenIva: txt(a.vat_regime),
    // ACT1 · Desde y hasta cuándo está activa: decide «una sola actividad activa» en la fecha de cada factura.
    inicio: txt(a.started_on), fin: txt(a.ended_on),
  }))
}

/** Guarda lo de ERP10 de una actividad. Devuelve la frase. */
export async function guardarActividadErp10(accountId: string, a: { id: string; descripcion: string; numero: number | null; regimenIva: string | null; grupoIngresos: string | null; grupoGastos: string | null }): Promise<string> {
  const { error } = await tabla('company_activity').update({ erp10_number: a.numero, vat_regime: a.regimenIva, income_group: a.grupoIngresos, expense_group: a.grupoGastos })
    .eq('account_id', accountId).eq('id', a.id)
  if (error) throw new Error(mensaje('No se ha guardado la actividad', error))
  return `Guardado: actividad ${a.numero ?? 'sin número'} «${a.descripcion}», grupo de ingresos ${a.grupoIngresos ?? 'sin poner'}, grupo de gastos ${a.grupoGastos ?? 'sin poner'}.`
}

/** Las reglas del grupo: las de la serie (lo que sale hoy a ERP10) y la actividad por defecto (la principal viva; sin vivas, la principal de baja). */
export async function leerReglas(accountId: string, companyId: string, actividades: ActividadFicha[]): Promise<ReglasGrupo> {
  const modo = await leerModoSalida(accountId, companyId)
  const principal = actividadPrincipal(actividades)
  // El número de ERP10 de la actividad: el suyo; si no lo tiene, el de la salida a ERP10 (la actividad que puso Julio).
  const conNumero = principal && principal.numero == null && modo.actividad ? { ...principal, numero: Number(modo.actividad) } : principal
  return { porSerie: modo.grupos, actividadPorDefecto: conNumero, contexto: await leerContextoActividad(accountId, companyId, actividades) }
}

/**
 * ACT1 · Lo que decide la actividad de una factura (estimacion/actividad.ts): las actividades, las series con su actividad
 * (invoice_series.actividad_id) y los productos o servicios del catálogo con la suya (conta_servicio.actividad_id). En una base
 * sin la 2245 (sin las columnas), sin series ni catálogo: decide solo «una sola actividad activa».
 */
export async function leerContextoActividad(accountId: string, companyId: string, actividades: readonly ActividadFicha[]): Promise<ContextoActividad> {
  const [ss, cs] = await Promise.all([
    tabla('invoice_series').select('code, actividad_id').eq('account_id', accountId).eq('company_id', companyId).not('actividad_id', 'is', null),
    tabla('conta_servicio').select('nombre, actividad_id').eq('account_id', accountId).eq('company_id', companyId).not('actividad_id', 'is', null),
  ])
  for (const r of [ss, cs]) if (r.error && !noExiste(r.error as { code?: string; message: string })) throw new Error(mensaje('No se han podido leer las actividades de las series y del catálogo', r.error))
  const porSerie: Record<string, string> = {}
  for (const x of (ss.error ? [] : (ss.data ?? [])) as Fila[]) if (txt(x.code)) porSerie[String(x.code).trim()] = String(x.actividad_id)
  const catalogo = ((cs.error ? [] : (cs.data ?? [])) as Fila[]).filter((x) => txt(x.nombre)).map((x) => ({ nombre: String(x.nombre), actividadId: String(x.actividad_id) }))
  return { actividades, porSerie, catalogo }
}

/**
 * ACT1 · Las actividades de la empresa para elegir la de una serie o la de un servicio del catálogo: solo si lleva sus libros en
 * estimación (directa o módulos). Una sociedad en plan general no tiene «actividad de la factura»: lista vacía y el campo no sale.
 */
export async function leerActividadesSiEstimacion(accountId: string, companyId: string): Promise<ActividadFicha[]> {
  const [regimen, actividades] = await Promise.all([leerRegimen(accountId, companyId), leerActividades(accountId, companyId)])
  return esEstimacion(regimen) ? actividades : []
}

/**
 * Las facturas GUARDADAS en los libros (conta_estimacion_grupo): su grupo, su actividad y, desde el AUT1b, su número y su
 * cobro o pago. Sin fila, la factura es una propuesta de Sumied y no entra en los libros.
 *
 * LEC1 (16/12) · Todas: con `ids` (las facturas del periodo que se van a enseñar o a contar), solo esas, por trozos; sin
 * ellos, la empresa entera por páginas, y se comprueba contra el recuento de la base. Antes se leían de una vez y la base
 * daba las 1.000 primeras: el 130 del 1T de Anny (1.239 recibidas guardadas, 21.117 emitidas traídas) dejaba fuera gastos
 * guardados y daba «actividad por asignar» a emitidas que la tenían.
 */
export async function leerGruposPuestos(accountId: string, companyId: string, documento: 'emitida' | 'recibida', ids?: readonly string[]): Promise<Map<string, GrupoPuesto>> {
  const columnas = 'id, documento_id, actividad_id, grupo, cambiado_por_nombre, cambiado_en, numero, cobro_vence, cobro_fecha, cobro_medio, cobro_datos, cobro_importe'
  const base = (cs: string) => tabla('conta_estimacion_grupo').select(cs).eq('account_id', accountId).eq('company_id', companyId).eq('documento', documento)
  const pedir = (cs: string) => ids
    ? porTrozos<Fila>(ids, (trozo, a, b) => base(cs).in('documento_id', trozo).order('id').range(a, b))
    : paginas<Fila>((a, b) => base(cs).order('id').range(a, b))
  // REC1 · Con el cargo del banco (la 1305); en una base sin ella, sin él (nunca «ninguna guardada» por una columna que falta).
  let { filas: data, error } = await pedir(`${columnas}, cobro_movimiento_id`)
  if (error && error.code === '42703') ({ filas: data, error } = await pedir(columnas))
  if (error) {
    if (noExiste(error)) return new Map()
    throw new Error(mensaje('No se han podido leer las facturas guardadas en los libros', error))
  }
  if (!ids) await cuadraConLaBase(tabla('conta_estimacion_grupo').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('company_id', companyId).eq('documento', documento), data.length, 'facturas guardadas en los libros')
  const puestos = new Map(data.map((x) => [String(x.documento_id), {
    grupo: String(x.grupo), actividadId: txt(x.actividad_id), quien: txt(x.cambiado_por_nombre), cuando: txt(x.cambiado_en),
    numero: x.numero == null ? null : Number(x.numero),
    cobro: { vence: txt(x.cobro_vence), fecha: txt(x.cobro_fecha), medio: txt(x.cobro_medio), datos: txt(x.cobro_datos), importe: x.cobro_importe == null ? null : cent(x.cobro_importe as number), movimiento: txt(x.cobro_movimiento_id) },
  } as GrupoPuesto]))
  // GRP1 · Las líneas de cada guardada (la primera, la factura entera; varias, repartida en varios grupos).
  const deGuardada = new Map(data.filter((x) => txt(x.id)).map((x) => [String(x.id), String(x.documento_id)]))
  for (const [padre, ls] of await leerLineas(accountId, companyId, 'grupo_id', [...deGuardada.keys()])) {
    const p = puestos.get(deGuardada.get(padre) ?? '')
    if (p) p.lineas = ls
  }
  // IMP2 · Las emitidas traídas de ERP10 llegan ya guardadas: su grupo, su actividad, su número y su cobro van en su fila.
  if (documento === 'emitida') {
    const cols = 'id, numero, actividad_id, grupo, cobro_fecha, cobro_importe, cobro_datos, creado_por_nombre, creado_en'
    const deEmitida = () => tabla('conta_estimacion_emitida').select(cols).eq('account_id', accountId).eq('company_id', companyId)
    const { filas: es, error: ee } = ids
      ? await porTrozos<Fila>(ids, (trozo, a, b) => deEmitida().in('id', trozo).order('id').range(a, b))
      : await paginas<Fila>((a, b) => deEmitida().order('id').range(a, b))
    if (ee && !noExiste(ee)) throw new Error(mensaje('No se han podido leer las emitidas traídas de ERP10', ee))
    if (!ee && !ids) await cuadraConLaBase(tabla('conta_estimacion_emitida').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('company_id', companyId), es.length, 'emitidas traídas de ERP10')
    for (const x of ee ? [] : es) puestos.set(String(x.id), {
      grupo: String(x.grupo), actividadId: txt(x.actividad_id), quien: txt(x.creado_por_nombre), cuando: txt(x.creado_en), numero: Number(x.numero),
      cobro: { vence: null, fecha: txt(x.cobro_fecha), medio: null, datos: txt(x.cobro_datos), importe: x.cobro_importe == null ? null : cent(x.cobro_importe as number), movimiento: null },
    })
    for (const [id, ls] of await leerLineas(accountId, companyId, 'emitida_id', (ee ? [] : es).map((x) => String(x.id)))) {
      const p = puestos.get(id)
      if (p) p.lineas = ls
    }
  }
  return puestos
}

/**
 * LEC1 · El bloqueo: lo leído tiene que ser todo lo que hay. Si la base cuenta más filas de las que han llegado, no se
 * sigue con datos a medias (el 130 y los libros darían cifras falsas sin avisar): se dice cuántas faltan.
 */
async function cuadraConLaBase(consulta: PromiseLike<{ count?: number | null; error: unknown }>, leidas: number, que: string): Promise<void> {
  const { count, error } = await consulta
  if (error || count == null) return
  if (count !== leidas) throw new Error(`Sumied ha leído ${leidas} de las ${count} ${que}: no se enseña nada con datos a medias. Vuelve a cargar la pantalla; si sigue, avisa.`)
}

/** GRP1 · Las líneas de las facturas guardadas (por la guardada o por la emitida traída), en orden. En una base sin la 0850, ninguna. */
async function leerLineas(accountId: string, companyId: string, por: 'grupo_id' | 'emitida_id', ids: readonly string[]): Promise<Map<string, LineaGuardada[]>> {
  const fuera = new Map<string, LineaGuardada[]>()
  // LEC1 · Por trozos de ids y cada trozo por páginas (en orden: la factura, su posición y el id).
  const { filas, error } = await porTrozos<Fila>(ids, (trozo, a, b) => tabla('conta_estimacion_linea').select(`id, ${por}, posicion, grupo, concepto, base, iva, recargo, retencion`)
    .eq('account_id', accountId).eq('company_id', companyId).in(por, trozo).order(por).order('posicion').order('id').range(a, b))
  if (error) {
    if (noExiste(error)) return fuera
    throw new Error(mensaje('No se han podido leer las líneas de las facturas guardadas', error))
  }
  for (const x of filas) {
    const k = String(x[por])
    fuera.set(k, [...(fuera.get(k) ?? []), { grupo: String(x.grupo), concepto: txt(x.concepto), base: cent(x.base as number), iva: cent(x.iva as number), recargo: cent(x.recargo as number), retencion: cent(x.retencion as number) }])
  }
  return fuera
}

/** Quita lo guardado de una factura (conta_estimacion_grupo_poner sin grupo): la recibida vuelve a ser propuesta; la expedida, a lo de su serie. */
export async function quitarDeLosLibros(companyId: string, documento: 'emitida' | 'recibida', id: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_grupo_poner', { p_company: companyId, p_documento: documento, p_documento_id: id, p_grupo: null, p_actividad: null, p_quien_nombre: null })
  // Una expedida sigue en el libro (con lo de su serie); una recibida sale de él y vuelve a ser propuesta.
  return documento === 'emitida' ? String(r.texto).replace('vuelve al grupo', 'sin la corrección, vuelve al grupo')
    : String(r.texto).replace('vuelve al grupo de su serie o de su actividad', 'fuera de los libros; vuelve a ser una propuesta de Sumied')
}

export interface CobroAGuardar { vence: string; fecha: string; medio: string; datos: string; importe: string; /** REC1 · El cargo del banco que la paga. */ movimiento?: string | null }

/** GRP1 · Una línea de la ficha: su grupo, su concepto (opcional) y su importe (la base de esa línea, como se escribe: «60,00»). */
export interface LineaAGuardar { grupo: string; concepto: string; importe: string }

/** «1.234,56» → «1234.56» (lo que entiende la base). */
export const importeParaLaBase = (x: string): string => x.trim().replace(/\./g, '').replace(',', '.')

/**
 * Guarda una factura en los libros (AUT1b): actividad, cobro o pago y, desde el GRP1, sus líneas (una o varias, cada una con
 * su grupo y su importe; el I.V.A., el recargo y la retención los reparte la base). La primera vez coge su número.
 */
export async function guardarFactura(companyId: string, documento: 'emitida' | 'recibida', id: string, lineas: readonly LineaAGuardar[], actividad: string | null, c: CobroAGuardar): Promise<{ numero: number; lineas: number; texto: string }> {
  const r = await rpc<{ numero: number; lineas: number; texto: string }>('conta_estimacion_guardar_lineas', {
    p_company: companyId, p_documento: documento, p_documento_id: id,
    p_lineas: lineas.map((l) => ({ grupo: l.grupo, concepto: l.concepto.trim() || null, importe: importeParaLaBase(l.importe) })),
    p_actividad: actividad, p_cobro: aCobro(c), p_quien_nombre: null,
  })
  return { numero: Number(r.numero), lineas: Number(r.lineas ?? 1), texto: String(r.texto) }
}

const aCobro = (c: CobroAGuardar) => {
  const importe = c.importe.trim().replace(/\./g, '').replace(',', '.')
  return { vence: c.vence || null, fecha: c.fecha || null, medio: c.medio.trim() || null, datos: c.datos.trim() || null, importe: importe || null, movimiento: c.movimiento || null }
}

/** AUT1b · «Guardar N marcadas»: todo o nada, en una transacción. Devuelve los ids guardados (para «Deshacer») y la frase. */
export async function guardarVarias(companyId: string, documento: 'emitida' | 'recibida', facturas: { id: string; grupo: string; actividad: string | null; cobro: CobroAGuardar }[]): Promise<{ ids: string[]; texto: string }> {
  const r = await rpc<{ ids: string[]; texto: string }>('conta_estimacion_guardar_varias', {
    p_company: companyId, p_documento: documento, p_facturas: facturas.map((f) => ({ id: f.id, grupo: f.grupo, actividad: f.actividad, cobro: aCobro(f.cobro) })), p_quien_nombre: null,
  })
  return { ids: (r.ids ?? []).map(String), texto: String(r.texto) }
}

/** AUT1b · El «Deshacer» del bloque: vuelven a ser propuestas. */
export async function quitarVarias(companyId: string, documento: 'emitida' | 'recibida', ids: string[]): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_estimacion_quitar_varias', { p_company: companyId, p_documento: documento, p_ids: ids })
  return String(r.texto)
}

/** Lo que Sumied sabe de una emitida además de lo del libro: su cliente, su vencimiento, su país y lo cobrado. */
export interface ExtraEmitida { partyId: string | null; vence: string | null; pais: string | null; emitidaEl: string | null; pdf: string | null; suplidos: number; recargo: number; cobros: { fecha: string; importe: number; medio: string | null; nota: string | null }[] }

export async function leerExtrasEmitidas(accountId: string, companyId: string, ids: string[]): Promise<Map<string, ExtraEmitida>> {
  const fuera = new Map<string, ExtraEmitida>()
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100)
    const [fs, ps] = await Promise.all([
      tabla('customer_invoice').select('id, party_id, due_date, customer, issued_at, pdf_path, suplidos, surcharge_amount').eq('account_id', accountId).eq('company_id', companyId).in('id', trozo),
      tabla('customer_invoice_payment').select('invoice_id, paid_on, amount, method, note').eq('account_id', accountId).eq('company_id', companyId).in('invoice_id', trozo).order('paid_on'),
    ])
    if (fs.error) throw new Error(mensaje('No se han podido leer los datos de las facturas', fs.error))
    if (ps.error) throw new Error(mensaje('No se han podido leer los cobros de las facturas', ps.error))
    for (const f of (fs.data ?? []) as Fila[]) {
      const c = (f.customer && typeof f.customer === 'object' ? f.customer : {}) as Fila
      fuera.set(String(f.id), { partyId: txt(f.party_id), vence: txt(f.due_date), pais: txt(c.pais), emitidaEl: txt(f.issued_at), pdf: txt(f.pdf_path), suplidos: cent(f.suplidos as number), recargo: cent(f.surcharge_amount as number), cobros: [] })
    }
    for (const p of (ps.data ?? []) as Fila[]) fuera.get(String(p.invoice_id))?.cobros.push({ fecha: String(p.paid_on), importe: cent(p.amount as number), medio: txt(p.method), nota: txt(p.note) })
  }
  return fuera
}

/** Las facturas emitidas del periodo, como las lee el libro. */
export async function leerEmitidas(accountId: string, companyId: string, desde: string, hasta: string): Promise<FacturaParaLibro[]> {
  const [fs, deErp10] = await Promise.all([leerFacturasLibroEntre(accountId, companyId, desde, hasta), leerEmitidasErp10(accountId, companyId, desde, hasta)])
  return [...fs.map((f) => ({
    id: f.id, fecha: f.fecha, numero: numeroLibro(f), serie: f.serie, tercero: f.nombre ?? '', nif: f.nif ?? '',
    base: cent(f.base), iva: cent(f.iva), retencion: cent(f.retencion), total: cent(f.total),
    concepto: f.lineas.map((l) => l.concepto).filter(Boolean).join(' · '),
    ivas: [...f.lineas.reduce((m, l) => {
      const x = m.get(l.ivaPct) ?? { pct: l.ivaPct, base: 0, cuota: 0 }
      x.base += cent(l.base); x.cuota += cent(l.cuota); m.set(l.ivaPct, x); return m
    }, new Map<number, { pct: number; base: number; cuota: number }>()).values()].sort((a, b) => b.pct - a.pct),
    retencionPct: f.lineas.find((l) => l.retencionPct != null)?.retencionPct ?? null,
    // ACT1 · Para decidir la actividad: el concepto de cada línea (el catálogo) y si entró por una importación.
    conceptos: f.lineas.map((l) => l.concepto).filter(Boolean), importada: f.importada === true,
    // CUA1 · Los suplidos cuentan en la 01 del 130, como en ERP10.
    suplido: cent(f.suplidos),
  })), ...deErp10].sort((a, b) => a.fecha.localeCompare(b.fecha))
}

const COLUMNAS_EMITIDA_ERP10 = 'id, ejercicio, numero, factura, fecha, actividad_id, actividad_erp10, cliente_nombre, cliente_nif, grupo, concepto, tramos, base, iva, retencion_pct, retencion, total, cobro_fecha, cobro_importe, cobro_datos, creado_por_nombre, creado_en, suplido, suplido_no_computa, iva_ingreso'

/** IMP2 · Las emitidas traídas de ERP10 del periodo (conta_estimacion_emitida). En una base sin la 2015, ninguna. */
export async function leerEmitidasErp10(accountId: string, companyId: string, desde: string, hasta: string): Promise<FacturaParaLibro[]> {
  const { filas: data, error } = await paginas<Fila>((a, b) => tabla('conta_estimacion_emitida').select(COLUMNAS_EMITIDA_ERP10)
    .eq('account_id', accountId).eq('company_id', companyId).gte('fecha', desde).lte('fecha', hasta).order('fecha').order('id').range(a, b))
  if (error) {
    if (noExiste(error)) return []
    throw new Error(mensaje('No se han podido leer las emitidas traídas de ERP10', error))
  }
  return data.map((f) => {
    const tramos = (Array.isArray(f.tramos) ? f.tramos : []) as { base?: number; pct?: number; cuota?: number }[]
    return {
      id: String(f.id), fecha: String(f.fecha), numero: txt(f.factura) ?? String(f.numero), serie: '', tercero: txt(f.cliente_nombre) ?? '', nif: txt(f.cliente_nif) ?? '',
      base: cent(f.base as number), iva: cent(f.iva as number), retencion: cent(f.retencion as number), total: cent(f.total as number), concepto: txt(f.concepto) ?? '',
      ivas: tramos.map((t) => ({ pct: Number(t.pct ?? 0), base: cent(t.base ?? 0), cuota: cent(t.cuota ?? 0) })).sort((a, b) => b.pct - a.pct),
      retencionPct: f.retencion_pct == null ? null : Number(f.retencion_pct),
      emitida: { origen: 'erp10' as const, erp10: { ejercicio: Number(f.ejercicio), actividad: Number(f.actividad_erp10), numero: Number(f.numero) } },
      // DIF10 · El que ERP10 lleva en un grupo que no computa: en el listado de suplidos, pero fuera de la 01 del 130.
      ...(f.suplido_no_computa === true ? { suplidoFuera: cent(f.suplido as number) } : { suplido: cent(f.suplido as number) }),
      ...(f.iva_ingreso != null ? { ivaIngreso: cent(f.iva_ingreso as number) } : {}),   // VEN1
    }
  })
}

/**
 * Las recibidas del periodo (por la fecha de la factura; las que llegaron sin fecha leída, por el día que llegaron), en
 * cualquier estado salvo anuladas y descartadas: las leídas del PDF (Documentos) y las de Compras por revisar también, porque
 * en estimación la aprobación de una persona es «Guardar» (REC1, 13/12). Solo entran en los libros las guardadas
 * (conta_estimacion_grupo). Cada una dice de dónde vino (leída del PDF, traída de ERP10 —con su clave— o de Compras). Un
 * abono, en negativo.
 */
export async function leerRecibidas(accountId: string, companyId: string, desde: string, hasta: string): Promise<FacturaParaLibro[]> {
  const columnas = 'id, status, doc_kind, invoice_number, code, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, withholding_amount, grand_total, discarded_at, created_at, approved_at, due_date, paid_at, paid_method, payment_method, raw_document_url, supplier_id, surcharge_total, source, inbox_id, vat_prorrata'
  // LEC1 · Por páginas: un autónomo con más de 1.000 recibidas en el periodo las tiene todas.
  const [conFecha, sinFecha] = await Promise.all([
    paginas<Fila>((a, b) => tabla('supplier_invoice').select(columnas).eq('account_id', accountId).eq('company_id', companyId).gte('invoice_date', desde).lte('invoice_date', hasta).order('invoice_date').order('id').range(a, b)),
    paginas<Fila>((a, b) => tabla('supplier_invoice').select(columnas).eq('account_id', accountId).eq('company_id', companyId).is('invoice_date', null).gte('created_at', `${desde}T00:00:00`).lte('created_at', `${hasta}T23:59:59`).order('id').range(a, b)),
  ])
  if (conFecha.error) throw new Error(mensaje('No se han podido leer las facturas recibidas', conFecha.error))
  if (sinFecha.error) throw new Error(mensaje('No se han podido leer las facturas recibidas sin fecha', sinFecha.error))
  // Una vez cada una (por su id), aunque salga en las dos lecturas.
  const filas = [...new Map([...conFecha.filas, ...sinFecha.filas].map((f) => [String(f.id), f])).values()]
    .filter((f) => !f.discarded_at && f.status !== 'anulada' && f.status !== 'descartada')
  if (!filas.length) return []
  const ids = filas.map((f) => String(f.id))
  const buzones = [...new Set(filas.map((f) => txt(f.inbox_id)).filter((x): x is string => !!x))]
  const conProveedor = [...new Set(filas.map((f) => txt(f.supplier_id)).filter((x): x is string => !!x))]
  const nada = Promise.resolve({ data: [] as Fila[], error: null })
  const [claves, nombres, proveedores, gastoErp10] = await Promise.all([
    leerTraidas(accountId, companyId, 'recibida', ids),
    buzones.length ? tabla('document_inbox').select('id, file_name').eq('account_id', accountId).in('id', buzones) : nada,
    conProveedor.length ? tabla('supplier').select('id, name, tax_id').eq('account_id', accountId).in('id', conProveedor) : nada,
    leerGastoErp10(companyId),
  ])
  if (nombres.error) throw new Error(mensaje('No se han podido leer los PDF de las facturas', nombres.error))
  if (proveedores.error) throw new Error(mensaje('No se han podido leer los proveedores de las facturas', proveedores.error))
  const archivo = new Map(((nombres.data ?? []) as Fila[]).map((x) => [String(x.id), txt(x.file_name)]))
  const prov = new Map(((proveedores.data ?? []) as Fila[]).map((x) => [String(x.id), { nombre: txt(x.name), nif: txt(x.tax_id) }]))
  return filas.map((f) => {
    // ABO1 · Un abono resta, venga en positivo (ERP10) o en negativo (leído del PDF).
    const s = (x: unknown) => conSignoDeAbono(f.doc_kind === 'credit_note', cent(x as number))
    const p = f.supplier_id ? prov.get(String(f.supplier_id)) : undefined
    const sinFechaLeida = !f.invoice_date
    return {
      id: String(f.id), fecha: sinFechaLeida ? String(f.created_at).slice(0, 10) : String(f.invoice_date), numero: txt(f.invoice_number) ?? '', serie: '',
      tercero: txt(f.issuer_name) ?? p?.nombre ?? '', nif: txt(f.issuer_tax_id) ?? p?.nif ?? '',
      base: s(f.tax_base_total), iva: s(f.tax_total), retencion: s(f.withholding_amount), total: s(f.grand_total), concepto: '',
      // REQ3 · Lo que ERP10 lleva al gasto de una traída, si no es la base (compra en recargo: base + I.V.A. + recargo).
      ...(gastoErp10.has(String(f.id)) ? { gastoErp10: conSignoDeAbono(f.doc_kind === 'credit_note', Math.abs(gastoErp10.get(String(f.id))!.gasto)) } : {}),
      // COM1 · Y la parte que es su I.V.A., que ERP10 lleva en el grupo 19. VEN1 · Con su signo: en una con descuentos puede restar.
      ...(gastoErp10.get(String(f.id))?.iva ? { ivaGasto: conSignoDeAbono(f.doc_kind === 'credit_note', gastoErp10.get(String(f.id))!.iva) } : {}),
      recibida: {
        introducida: txt(f.created_at)?.slice(0, 10) ?? null, aprobada: txt(f.approved_at)?.slice(0, 10) ?? null, vence: txt(f.due_date), pagada: txt(f.paid_at),
        medio: txt(f.paid_method) ?? txt(f.payment_method), documento: txt(f.raw_document_url), proveedorId: txt(f.supplier_id), recargo: s(f.surcharge_total),
        origen: origenDe(txt(f.source)), erp10: claves.get(String(f.id)) ?? null, archivo: f.inbox_id ? archivo.get(String(f.inbox_id)) ?? null : null, sinFecha: sinFechaLeida, prorrata: f.vat_prorrata === true,
      },
    }
  })
}

/**
 * REQ3 · De las recibidas traídas de ERP10, lo que ERP10 lleva al gasto cuando no es la base (en céntimos, sin signo), por documento
 * (conta_estimacion_gasto_erp10). En una base sin la 20261221T1000, nada: el 130 cuenta la base, como antes.
 * COM1 · Con la parte que es su I.V.A. (conta_estimacion_iva_al_gasto_erp10); si no se puede leer, 0: el total del gasto es el mismo.
 */
export async function leerGastoErp10(companyId: string): Promise<Map<string, { gasto: number; iva: number }>> {
  try {
    // Por páginas: un minorista pasa de las 1.000 filas que da la base de una vez.
    const leer = (fn: string, campo: string) => paginas<Fila>((a, b) => rpcFilas(fn, { p_company: companyId }).select(`documento_id, ${campo}`).order('documento_id').range(a, b))
    const g = await leer('conta_estimacion_gasto_erp10', 'gasto')
    if (g.error) return new Map()
    const filas = g.filas.filter((x) => x.gasto !== null && x.gasto !== undefined)
    if (!filas.length) return new Map()
    const i = await leer('conta_estimacion_iva_al_gasto_erp10', 'iva_gasto')
    const iva = new Map((i.error ? [] : i.filas).map((x) => [String(x.documento_id), cent(Number(x.iva_gasto))]))
    return new Map(filas.map((x) => [String(x.documento_id), { gasto: cent(Number(x.gasto)), iva: iva.get(String(x.documento_id)) ?? 0 }]))
  } catch {
    return new Map()
  }
}

/** REC1 · La clave de ERP10 de lo traído (conta_estimacion_erp10), por documento. En una base sin la 1305, nada. */
export async function leerTraidas(accountId: string, companyId: string, tipo: 'recibida' | 'otro_gasto', ids: readonly string[]): Promise<Map<string, { ejercicio: number; actividad: number; numero: number }>> {
  const fuera = new Map<string, { ejercicio: number; actividad: number; numero: number }>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await tabla('conta_estimacion_erp10').select('documento_id, ejercicio, actividad, numero')
      .eq('account_id', accountId).eq('company_id', companyId).eq('tipo', tipo).in('documento_id', ids.slice(i, i + 100))
    if (error) {
      if (noExiste(error as { code?: string; message: string })) return fuera
      throw new Error(mensaje('No se ha podido leer lo traído de ERP10', error))
    }
    for (const x of (data ?? []) as Fila[]) fuera.set(String(x.documento_id), { ejercicio: Number(x.ejercicio), actividad: Number(x.actividad), numero: Number(x.numero) })
  }
  return fuera
}

/** REC1 · Lo subido a Documentos que no es una factura (un extracto, un recibo, un justificante): no entra como gasto. */
/** AUT2 · De qué empresa y de qué día es una recibida, para abrirla en la pantalla de quien es. null: no está o no se ve. */
export async function leerEmpresaDeRecibida(accountId: string, id: string): Promise<{ companyId: string | null; fecha: string } | null> {
  const { data, error } = await tabla('supplier_invoice').select('company_id, invoice_date, created_at').eq('account_id', accountId).eq('id', id).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer de qué empresa es la factura', error))
  const f = data as Fila | null
  return f ? { companyId: txt(f.company_id), fecha: String(f.invoice_date ?? f.created_at).slice(0, 10) } : null
}

/** AUT2 · Lo que llegó y aún no es una factura ni se ha descartado (un correo sin PDF, un papel sin leer): cuántos esperan. */
export async function contarPapelesSueltos(accountId: string, companyId: string): Promise<number> {
  const { count, error } = await tabla('document_inbox').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('company_id', companyId)
    .is('supplier_invoice_id', null).not('status', 'in', '(descartado,no_es_factura,repetida)')
  if (error) throw new Error(mensaje('No se han podido contar los documentos por aclarar', error))
  return count ?? 0
}

export interface NoFactura { id: string; nombre: string; llegada: string; porque: string | null }
export async function leerNoFacturas(accountId: string, companyId: string): Promise<NoFactura[]> {
  const { data, error } = await tabla('document_inbox').select('id, file_name, created_at, reason')
    .eq('account_id', accountId).eq('company_id', companyId).eq('status', 'no_es_factura').order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(mensaje('No se han podido leer los documentos que no son facturas', error))
  return ((data ?? []) as Fila[]).map((x) => ({ id: String(x.id), nombre: txt(x.file_name) ?? 'documento sin nombre', llegada: String(x.created_at).slice(0, 10), porque: txt(x.reason) }))
}

/** REC1 · Los cargos del banco de la empresa entre dos días (para casar el pago de una recibida). */
export async function leerCargosBanco(accountId: string, companyId: string, desde: string, hasta: string): Promise<CargoBanco[]> {
  const filas = await leerTodas<Fila>((a, b) => tabla('bank_movement').select('id, op_date, amount, clean_concept, bank_concept, counterparty, card_id, common_code, status')
    .eq('account_id', accountId).eq('company_id', companyId).lt('amount', 0).gte('op_date', desde).lte('op_date', hasta).order('op_date').order('id').range(a, b), 'los cargos del banco')
  return filas.filter((m) => m.status !== 'ignorado').map((m) => {
    const concepto = [txt(m.counterparty), txt(m.clean_concept) ?? txt(m.bank_concept)].filter(Boolean).join(' · ')
    return { id: String(m.id), fecha: String(m.op_date), importe: cent(m.amount as number), concepto, tarjeta: !!m.card_id, recibo: m.common_code === '03' || /RECIBO|ADEUDO|DOMICILIA/i.test(concepto) }
  })
}

export interface OtroFicha extends OtroParaLibro { ejercicio: number; /** M130 · Cuándo entró en Sumied (para la fecha del gasto en el 130). */ creadoEn: string | null; cobroFecha: string | null; cobroMedio: string | null; cobroVence: string | null; cobroDatos: string | null; creadoPor: string | null; /** REC1 · Traído de ERP10: su clave de allí (el número de ERP10 se enseña al lado del de Sumied). */ erp10: { ejercicio: number; actividad: number; numero: number } | null }

/** Los otros ingresos o gastos del periodo, con sus líneas. En una base sin la 0745, ninguno. */
export async function leerOtros(accountId: string, companyId: string, tipo: 'ingreso' | 'gasto', desde: string, hasta: string): Promise<OtroFicha[]> {
  const { filas: ms, error } = await paginas<Fila>((a, b) => tabla('conta_otro_movimiento').select('*')
    .eq('account_id', accountId).eq('company_id', companyId).eq('tipo', tipo).gte('fecha', desde).lte('fecha', hasta).order('fecha').order('numero').order('id').range(a, b))
  if (error) {
    if (noExiste(error)) return []
    throw new Error(mensaje(`No se han podido leer los otros ${tipo}s`, error))
  }
  if (!ms.length) return []
  // LEC1 · Las líneas, por trozos de 100 movimientos (antes, todos los ids en una petición y las 1.000 primeras líneas).
  const { filas: ls, error: el } = await porTrozos<Fila>(ms.map((m) => String(m.id)), (trozo, a, b) => tabla('conta_otro_movimiento_linea').select('id, movimiento_id, posicion, grupo, concepto, importe')
    .eq('account_id', accountId).in('movimiento_id', trozo).order('movimiento_id').order('posicion').order('id').range(a, b))
  if (el) throw new Error(mensaje('No se han podido leer las líneas', el))
  // REC1 · Lo traído de ERP10 (solo los gastos se traen).
  const traidos = tipo === 'gasto' ? await leerTraidas(accountId, companyId, 'otro_gasto', ms.map((m) => String(m.id))) : new Map()
  const porM = new Map<string, Fila[]>()
  for (const l of ls) porM.set(String(l.movimiento_id), [...(porM.get(String(l.movimiento_id)) ?? []), l])
  return ms.map((m) => ({
    id: String(m.id), ejercicio: Number(m.ejercicio), numero: Number(m.numero), fecha: String(m.fecha), actividadId: txt(m.actividad_id), creadoEn: txt(m.creado_en),
    tercero: txt(m.tercero_nombre) ?? '', nif: txt(m.tercero_nif) ?? '', cobroFecha: txt(m.cobro_fecha), cobroMedio: txt(m.cobro_medio), cobroVence: txt(m.cobro_vence), cobroDatos: txt(m.cobro_datos), creadoPor: txt(m.creado_por_nombre), erp10: traidos.get(String(m.id)) ?? null,
    lineas: (porM.get(String(m.id)) ?? []).map((l) => ({ grupo: String(l.grupo), concepto: String(l.concepto ?? ''), importe: cent(l.importe as number) })),
  }))
}

export interface OtroAGuardar {
  id: string | null; fecha: string; actividadId: string | null; tercero: string; nif: string; cobroFecha: string | null; cobroMedio: string; cobroVence: string | null; cobroDatos: string
  lineas: { grupo: string; concepto: string; importe: string }[]
}

export async function guardarOtro(companyId: string, tipo: 'ingreso' | 'gasto', o: OtroAGuardar): Promise<{ id: string; numero: number; texto: string }> {
  // AUT1b · conta_otro_guardar_entero: lo de siempre más el vencimiento y los datos del cobro o del pago, en una transacción.
  const r = await rpc<{ id: string; numero: number; texto: string }>('conta_otro_guardar_entero', {
    p_company: companyId, p_tipo: tipo, p_id: o.id, p_fecha: o.fecha, p_actividad: o.actividadId,
    p_lineas: o.lineas.map((l) => ({ grupo: l.grupo, concepto: l.concepto.trim(), importe: l.importe.trim().replace(/\./g, '').replace(',', '.') })),
    p_tercero_nombre: o.tercero || null, p_tercero_nif: o.nif || null, p_cobro_fecha: o.cobroFecha || null, p_cobro_medio: o.cobroMedio || null,
    p_cobro_vence: o.cobroVence || null, p_cobro_datos: o.cobroDatos.trim() || null, p_quien_nombre: null,
  })
  return { id: String(r.id), numero: Number(r.numero), texto: String(r.texto) }
}

export async function borrarOtro(companyId: string, id: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_otro_borrar', { p_company: companyId, p_id: id })
  return String(r.texto)
}

/** Los asientos que tiene la empresa (para decir que siguen ahí aunque con estimación no se vean). */
export async function contarAsientos(accountId: string, companyId: string): Promise<number> {
  const { count, error } = await tabla('journal_entry').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('company_id', companyId)
  if (error) return 0
  return count ?? 0
}
