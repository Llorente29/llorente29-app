// src/modules/conta/gestoria/g05/modeloCobro.ts
//
// G05 · Tarea 4 · «REVISAR EL COBRO», sin pintar. Recibe la lectura única de
// la pantalla (conta_pantalla_cobro, de la base: el mes, los ajustes, la
// conexión y los recibos ya preparados por el servidor) y devuelve lo que pinta
// la maqueta aprobada (Cobro.dc.html): antes de enviar, la revisión (los que
// cambian uno a uno, los iguales de una vez, los que no entran y «Enviar el
// cobro» con su aviso); después de enviar, cómo va cada recibo. Las cuentas y
// los textos son los de los núcleos de la T2 (_shared/cobro/revision.ts y
// gocardless.ts): aquí solo se traduce la fila de la base a su forma.
// Lo prueba tests/unit/modules/conta/gestoria/g05/modeloCobro.test.ts.

import { revision, type Revision, type ReciboEnRevision, type SinReciboEnRevision } from '../../../../../supabase/functions/_shared/cobro/revision'
import { ESTADO_EN_PALABRAS, type EstadoDelRecibo } from '../../../../../supabase/functions/_shared/cobro/gocardless'
import { nombreDelMes, type Cambio, type LineaDeRecibo } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'

/** Un recibo como lo devuelve conta_pantalla_cobro. */
export interface FilaRecibo {
  id: string
  cliente_id: string
  cliente: string
  clave: string
  lineas: LineaDeRecibo[]
  total_cent: number
  cobrar_cent: number | null
  anterior_cent: number | null
  cambios: Cambio[]
  pide_clic: string | null
  parado: string[]
  decision: 'pendiente' | 'aprobado' | 'este_mes_no'
  estado: EstadoDelRecibo
  cargo_el: string | null
  confirmado_el: string | null
  factura: string | null
  factura_id: string | null
  /** C1 · El número de la nota de cargo (NC-AAAA-nnnnn); null mientras el recibo solo está preparado. */
  numero?: string | null
  emitida_at?: string | null
  /** C1 · Por qué se anuló la nota (se queda con su número y no se carga). */
  anulada_motivo?: string | null
}

/** Lo que devuelve conta_pantalla_cobro (una sola lectura por pantalla). */
export interface DatosCobro {
  mes: {
    mes: string
    /** Los que se cobraban y este mes no tienen recibo; con su cliente, para el botón. */
    sin_recibo: (SinReciboEnRevision & { cliente_id?: string })[] | null
    iguales_aprobados: boolean
    aviso_el: string | null
    cargo_el: string | null
    preparado_at: string | null
    preparado_por_name: string | null
    enviado_at: string | null
    enviado_por_name: string | null
  } | null
  ajustes: { dia_aviso: number; dia_cargo: number } & Record<string, unknown> | null
  /** C3 · cobro_real: el interruptor de la empresa (lo enciende Julio); clave_cobro: si hay clave de escritura guardada. */
  conexion: { entorno: 'real' | 'pruebas'; cobro_real?: boolean; clave_cobro?: boolean } | null
  recibos: FilaRecibo[]
}

export type Tono = 'neutro' | 'aviso' | 'bien' | 'mal'

/** Una fila de «Cómo va cada recibo». */
export interface FilaSeguimiento { id: string; cliente: string; importe: string; estado: string; detalle: string; tono: Tono; factura: string; nota: string
  /** CAN1 · Su cargo se canceló en GoCardless: se puede volver a cobrar. */ volverACobrar: boolean }

/** C1 · Una nota de cargo emitida, en «Notas de cargo». */
export interface FilaNota { id: string; clave: string; numero: string; cliente: string; importe: string; anulada: string | null; puedeAnular: boolean
  /** Lo que se carga, en céntimos. */ cent: number
  /** EP1 · Aprobada, sin cargo y sin nada que la pare: es la que se avisa y se carga (lo mismo que mira conta_cobro_para_enviar). */ porEnviar: boolean }

/** C1 · Las notas de cargo del mes: las emitidas, las que se pueden emitir y su frase. */
export interface NotasDelMes {
  emitidas: FilaNota[]
  /** Aprobadas, sin nada que las pare y sin número: las que numera «Emitir». */
  porEmitir: number
  porEmitirCent: number
  /** SEL2 · Los mismos recibos por emitir, uno a uno: para emitir solo los marcados (id, clave de pantalla, cliente y lo que se cobra). */
  porEmitirLista: { id: string; clave: string; cliente: string; cent: number }[]
  /** «3 emitidas, de la NC-2027-00001 a la NC-2027-00003 · 2 aprobadas por emitir». */
  texto: string
}

/** EP1 · «58 cargos · 5.988,20 €» = enviados + por enviar + parados (+ cancelados en GoCardless). Los dejados fuera van aparte: no se cobran. */
export interface Reparto {
  n: number
  cent: number
  partes: { clave: 'enviados' | 'por_enviar' | 'parados' | 'cancelados'; texto: string; n: number; cent: number }[]
  fuera: { n: number; cent: number }
}

export interface ModeloCobro {
  mes: string
  /** «Cobro de diciembre · aviso al cliente el día 2 · cargo el día 4». */
  antetitulo: string
  /** Sin nada preparado: hay que pulsar «Preparar el cobro». */
  vacio: boolean
  /** EP1 · Ya no queda ninguno por enviar: solo se enseña cómo va cada recibo. */
  enviado: boolean
  /** EP1 · Hay al menos uno enviado. Con `enviado` en false, se ven las dos cosas: lo enviado y lo que falta, con sus casillas y su botón. */
  algunoEnviado: boolean
  /** EP1 · La cifra del mes y su reparto, que la suma exacta (regla 9). */
  reparto: Reparto
  /** EP1 · Los clientes que ya tienen su cargo: su ficha ya no frena nada este mes. */
  clientesEnviados: Set<string>
  /** «Enviado el 1 de diciembre a las 10:42 por Julio · cargo el día 4». */
  enviadoTexto: string | null
  revision: Revision
  /** Los que «Este mes no»: salen con «Deshacer». */
  fueraDeEsteCobro: ReciboEnRevision[]
  /** Ya se ha pulsado «Aprobar los N» de los que no cambian. */
  igualesAprobados: boolean
  /** La clave de cada recibo → su id (para decidir). */
  idDe: Record<string, string>
  /** C1 · La clave de cada recibo → su número de nota, si ya está emitida (una nota emitida no se vuelve a decidir). */
  numeroDe: Record<string, string>
  notas: NotasDelMes
  /** El día de cargo del mes, para confirmar el envío; a quién y cuánto lo dice lo marcado (avisoDeEnvio). */
  cargoEl: string
  /** La conexión de GoCardless no es de pruebas: por ahora no se envía (lo dice la función). */
  soloPruebas: boolean
  cifras: { titulo: string; valor: string; detalle: string; tono: Tono }[]
  seguimiento: FilaSeguimiento[]
  /** Los pasos de arriba: Revisar · Enviar el cobro · Cobrado · Facturado; cuántos hechos. */
  pasosHechos: number
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fechaLarga = (f: string) => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]}`
const importeDe = (f: FilaRecibo) => f.cobrar_cent ?? f.total_cent
/** C1 · Una nota anulada: cancelada por la gestoría antes de cargarse, con su motivo. No es un cobro enviado. */
export const anulada = (f: FilaRecibo) => f.estado === 'cancelado' && !!f.anulada_motivo

/** EP1 · Aún no tiene cargo y nada lo para. */
const sinNadaQueLaPare = (f: FilaRecibo) => f.estado === 'preparado' && f.decision !== 'este_mes_no' && (f.parado ?? []).length === 0

/** EP1 · La cifra del mes y las partes que la suman, sin dejar ninguna fuera de la cuenta. */
export function repartoDelMes(filas: readonly FilaRecibo[], repetidas: ReadonlySet<string> = new Set()): Reparto {
  const porEnviar = (f: FilaRecibo) => sinNadaQueLaPare(f) && !repetidas.has(f.clave)
  const vivas = filas.filter((f) => !anulada(f))
  const fuera = vivas.filter((f) => f.estado === 'preparado' && f.decision === 'este_mes_no')
  const parte = (clave: Reparto['partes'][number]['clave'], textos: [string, string], xs: FilaRecibo[]) =>
    ({ clave, texto: textos[xs.length === 1 ? 0 : 1], n: xs.length, cent: xs.reduce((s, f) => s + importeDe(f), 0) })
  const partes = [
    parte('enviados', ['enviado', 'enviados'], vivas.filter((f) => f.estado !== 'preparado' && f.estado !== 'cancelado')),
    parte('por_enviar', ['por enviar', 'por enviar'], vivas.filter(porEnviar)),
    parte('parados', ['parado', 'parados'], vivas.filter((f) => f.estado === 'preparado' && f.decision !== 'este_mes_no' && !porEnviar(f))),
    parte('cancelados', ['cancelado en GoCardless', 'cancelados en GoCardless'], vivas.filter((f) => f.estado === 'cancelado')),
  ].filter((x) => x.n > 0)
  return { n: partes.reduce((s, x) => s + x.n, 0), cent: partes.reduce((s, x) => s + x.cent, 0), partes, fuera: { n: fuera.length, cent: fuera.reduce((s, f) => s + importeDe(f), 0) } }
}

/** C1 · Las notas de cargo del mes, en orden de número. */
export function notasDelMes(filas: FilaRecibo[], repetidas: ReadonlySet<string> = new Set()): NotasDelMes {
  const emitidas = filas.filter((f) => !!f.numero).sort((a, b) => String(a.numero).localeCompare(String(b.numero)))
    .map((f) => ({
      id: f.id, clave: f.clave, numero: String(f.numero), cliente: f.cliente, importe: euros(importeDe(f)), anulada: anulada(f) ? String(f.anulada_motivo) : null,
      puedeAnular: f.estado === 'preparado', cent: importeDe(f), porEnviar: sinNadaQueLaPare(f) && !repetidas.has(f.clave) && f.decision === 'aprobado' && f.cobrar_cent !== null,
    }))
  const por = filas.filter((f) => !f.numero && f.estado === 'preparado' && f.decision === 'aprobado' && (f.parado ?? []).length === 0 && f.cobrar_cent !== null)
  const porEmitirCent = por.reduce((s, f) => s + importeDe(f), 0)
  const partes: string[] = []
  const vivas = emitidas.filter((n) => !n.anulada)
  if (emitidas.length) {
    const desde = emitidas[0].numero; const hasta = emitidas[emitidas.length - 1].numero
    partes.push(emitidas.length === 1 ? `1 emitida, la ${desde}` : `${emitidas.length} emitidas, de la ${desde} a la ${hasta}`)
    if (vivas.length < emitidas.length) partes.push(`${emitidas.length - vivas.length} anulada${emitidas.length - vivas.length === 1 ? '' : 's'}`)
  } else partes.push('Ninguna emitida')
  partes.push(por.length ? `${por.length} aprobada${por.length === 1 ? '' : 's'} por emitir (${euros(porEmitirCent)})` : 'ninguna por emitir')
  return { emitidas, porEmitir: por.length, porEmitirCent, porEmitirLista: por.map((f) => ({ id: f.id, clave: f.clave, cliente: f.cliente, cent: importeDe(f) })), texto: partes.join(' · ') }
}

/** La fila de la base, con la forma de los núcleos. El mandato ya va en «parado» (lo pone el servidor al preparar). */
export function enRevision(f: FilaRecibo, empresaId: string, mes: string): ReciboEnRevision {
  return {
    recibo: {
      clave: f.clave, clienteId: f.cliente_id, empresaId, mes, lineas: f.lineas ?? [], totalCent: importeDe(f),
      anteriorCent: f.anterior_cent, cambios: f.cambios ?? [], igualQueElMesPasado: (f.cambios ?? []).length === 0 && f.anterior_cent !== null,
      pideClic: f.pide_clic, parado: f.parado ?? [],
    },
    cliente: f.cliente, mandato: { vale: true }, decision: f.decision,
  }
}

const DETALLE: Partial<Record<EstadoDelRecibo, (f: FilaRecibo) => string>> = {
  enviado: (f) => (f.cargo_el ? `Cargo el ${fechaLarga(f.cargo_el)}` : 'En GoCardless, camino del banco'),
  en_el_banco: () => 'Su banco aún no ha respondido',
  cobrado: (f) => (f.confirmado_el ? fechaLarga(f.confirmado_el) : 'Confirmado'),
  facturado: (f) => (f.confirmado_el ? fechaLarga(f.confirmado_el) : 'Confirmado'),
  devuelto: () => 'No se ha podido cobrar',
  retrocedido: () => 'El cliente lo reclamó a su banco',
  cancelado: () => 'Cancelado en GoCardless',
}

function facturaDe(f: FilaRecibo): string {
  if (f.estado === 'devuelto') return f.factura ? `${f.factura} · se deshace el cobro` : 'Sin factura · pasa a «Te deben»'
  if (f.estado === 'retrocedido') return f.factura ? `${f.factura} · se deshace el cobro` : 'Sin factura'
  if (f.factura) return f.factura
  if (f.estado === 'cancelado') return 'Sin factura'
  return 'Cuando se cobre'
}

/** El cobro de un mes de una empresa, para pintar. `repetidas`: las claves cuya cuota repite un cargo suelto (repetidosCobro.ts), que van con los parados. */
export function modeloCobro(d: DatosCobro, empresa: { id: string; nombre: string }, mes: string, repetidas: ReadonlySet<string> = new Set()): ModeloCobro {
  const diaAviso = Number(d.ajustes?.dia_aviso ?? 2)
  const diaCargo = Number(d.ajustes?.dia_cargo ?? 4)
  const antetitulo = `Cobro de ${nombreDelMes(mes)} · aviso al cliente el día ${diaAviso} · cargo el día ${diaCargo}`
  const filas = d.recibos ?? []
  // EP1 · Se envía por partes: con el primer cargo no se cierra la pantalla. Lo que se revisa es solo lo que aún no tiene cargo.
  const algunoEnviado = filas.some((f) => f.estado !== 'preparado' && !anulada(f))
  const entran = filas.filter((f) => f.estado === 'preparado' && f.decision !== 'este_mes_no')
  const enviado = algunoEnviado && entran.length === 0
  const xs = entran.map((f) => enRevision(f, empresa.id, mes))
  const fueraDeEsteCobro = filas.filter((f) => f.estado === 'preparado' && f.decision === 'este_mes_no').map((f) => enRevision(f, empresa.id, mes))
  const sinRecibo = d.mes?.sin_recibo ?? []
  const r = revision(xs, sinRecibo, !!d.mes?.iguales_aprobados)
  const cargoEl = d.mes?.cargo_el ?? `${mes}-${String(diaCargo).padStart(2, '0')}`

  const enviados = filas.filter((f) => f.estado !== 'preparado' && !anulada(f))
  const cuenta = (es: EstadoDelRecibo[]) => enviados.filter((f) => es.includes(f.estado))
  const cobrados = cuenta(['cobrado', 'facturado'])
  const banco = cuenta(['enviado', 'en_el_banco'])
  const devueltos = cuenta(['devuelto', 'retrocedido'])
  const cancelados = cuenta(['cancelado'])
  const facturas = enviados.filter((f) => f.factura)
  const suma = (fs: FilaRecibo[]) => fs.reduce((s, f) => s + importeDe(f), 0)
  const cifras: ModeloCobro['cifras'] = [
    { titulo: 'Cobrados', valor: String(cobrados.length), detalle: euros(suma(cobrados)), tono: 'bien' },
    { titulo: 'Facturas', valor: String(facturas.length), detalle: 'con Verifactu', tono: 'neutro' },
    { titulo: 'En el banco', valor: String(banco.length), detalle: euros(suma(banco)), tono: 'neutro' },
    { titulo: 'Devueltos', valor: String(devueltos.length), detalle: devueltos.length ? euros(suma(devueltos)) : 'ninguno', tono: devueltos.length ? 'mal' : 'neutro' },
    ...(cancelados.length ? [{ titulo: 'Cancelados', valor: String(cancelados.length), detalle: euros(suma(cancelados)), tono: 'aviso' as const }] : []),
  ]
  const seguimiento: FilaSeguimiento[] = enviados
    .slice().sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
    .map((f) => ({
      id: f.id, cliente: f.cliente, importe: euros(importeDe(f)), estado: ESTADO_EN_PALABRAS[f.estado].texto,
      detalle: DETALLE[f.estado]?.(f) ?? '', tono: ESTADO_EN_PALABRAS[f.estado].tono, factura: facturaDe(f), nota: f.numero ?? '—',
      volverACobrar: f.estado === 'cancelado' && !!f.numero && !f.factura,
    }))

  let enviadoTexto: string | null = null
  if (algunoEnviado && d.mes?.enviado_at) {
    const t = new Date(d.mes.enviado_at)
    const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
    enviadoTexto = `${enviado ? 'Enviado' : 'Primer envío'} el ${fechaLarga(madrid.slice(0, 10))} a las ${madrid.slice(11, 16)}${d.mes.enviado_por_name ? ` por ${d.mes.enviado_por_name}` : ''} · cargo el día ${diaCargo}`
  }
  const pasosHechos = !enviado ? (algunoEnviado ? 1 : 0) : cobrados.length + devueltos.length === enviados.length && enviados.length > 0 ? 4 : 2

  return {
    mes, antetitulo, vacio: filas.length === 0 && !d.mes, enviado, algunoEnviado, enviadoTexto, revision: r, fueraDeEsteCobro, cargoEl,
    reparto: repartoDelMes(filas, repetidas), clientesEnviados: new Set(enviados.map((f) => f.cliente_id)),
    igualesAprobados: !!d.mes?.iguales_aprobados, idDe: Object.fromEntries(filas.map((f) => [f.clave, f.id])),
    numeroDe: Object.fromEntries(filas.filter((f) => f.numero).map((f) => [f.clave, String(f.numero)])), notas: notasDelMes(filas, repetidas),
    soloPruebas: !!d.conexion && d.conexion.entorno !== 'pruebas' && d.conexion.cobro_real !== true, cifras, seguimiento, pasosHechos,
  }
}
