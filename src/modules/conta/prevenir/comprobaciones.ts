// src/modules/conta/prevenir/comprobaciones.ts
//
// SIM2 · El simulacro de inspección: qué pediría un inspector y qué le falta a cada cliente. La base cuenta (20261231T0010_ygm108_sim1_simulacro);
// aquí está qué significa cada comprobación y en qué queda con lo que ha dicho el despacho. No lee nada: así se prueba con datos inventados.
// Un hueco con n nulo es «no se ha podido mirar», nunca «está bien».
import type { TonoChip } from '@/modules/conta/diseno'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'

export interface Hueco { n: number | null; eur?: number; de?: number; ej?: string[] }
export interface Nota { que: 'lo_tiene' | 'no_aplica'; n: number | null; motivo: string | null; por: string | null; at: string }
export interface Simulacro {
  party_id: string; cliente: string; nif: string | null; con_libros: boolean; responsable_id: string | null; responsable: string | null
  hecho_at: string | null; fallo: string | null; huecos: Record<string, Hueco>; notas: Record<string, Nota>
}

export type Grupo = 'responder' | 'modelos' | 'facturas' | 'dinero' | 'laboral'
export const GRUPOS: Record<Grupo, string> = {
  responder: 'Quién contesta y con qué', modelos: 'Los modelos', facturas: 'Las facturas', dinero: 'El dinero', laboral: 'Los trabajadores',
}
export interface Comprobacion {
  clave: string; grupo: Grupo; titulo: string
  /** Un hueco grave es el que cuesta dinero o deja sin defensa si la carta llega mañana. */
  grave: boolean
  /** Lo que pide el inspector y qué pasa si no está. */
  pide: string
  /** Lo que se cuenta, en singular y en plural. Sin ello, no se dice cuántos: es sí o no. */
  cosa?: [string, string]
  /** Qué es el importe, cuando lo hay. */
  importe?: string
  /** Por qué no se ha podido mirar. */
  sinMirar: string
  /** La sección de la ficha del cliente donde se arregla. */
  ficha: string
}

const SIN_LIBROS = 'No lleva la contabilidad en Sumied, o no tiene facturas apuntadas.'
export const COMPROBACIONES: readonly Comprobacion[] = [
  { clave: 'representacion', grupo: 'responder', grave: true, titulo: 'Nadie del despacho puede contestar por él', ficha: 'certificados', sinMirar: 'No se ha podido mirar.',
    pide: 'Que quien conteste acredite que le representa. Sin apoderamiento ni certificado vigente, el plazo corre y el despacho no puede contestar.' },
  { clave: 'cartas_vencidas', cosa: ['carta', 'cartas'], grupo: 'responder', grave: true, titulo: 'Cartas sin contestar y con el plazo pasado', ficha: 'certificados', sinMirar: 'No se ha podido mirar.',
    pide: 'Lo que ya pidió y no se contestó. No atender un requerimiento se sanciona aparte.' },
  { clave: 'documentos', cosa: ['documento', 'documentos'], grupo: 'responder', grave: false, titulo: 'Documentos del cliente que faltan', ficha: 'documentos', sinMirar: 'El despacho no tiene apuntado qué documentos pedir a este tipo de cliente.',
    pide: 'La escritura, el DNI del administrador, el alta censal y los demás documentos que el despacho pide a cada cliente.' },
  { clave: 'sin_modelos', grupo: 'modelos', grave: false, titulo: 'No está apuntado qué modelos presenta', ficha: 'obligaciones', sinMirar: 'No se ha podido mirar.',
    pide: 'Lo primero que compara son los modelos presentados. Sin saber cuáles le tocan, no se puede comprobar si falta alguno.' },
  { clave: 'modelos', cosa: ['modelo', 'modelos'], grupo: 'modelos', grave: true, titulo: 'Modelos vencidos sin constar como presentados', ficha: 'obligaciones', sinMirar: 'No está apuntado qué modelos presenta.',
    pide: 'El justificante de cada modelo de los años abiertos. Si se presentó y no está apuntado, basta con apuntarlo.' },
  { clave: 'retenciones_sin_modelo', cosa: ['factura', 'facturas'], grupo: 'modelos', grave: true, titulo: 'Facturas con retención, sin el modelo de retenciones', importe: 'de retención', ficha: 'obligaciones', sinMirar: 'Hacen falta sus facturas y sus modelos en Sumied.',
    pide: 'El 111 (profesionales) o el 115 (alquileres) donde se ingresó lo que se retuvo. El proveedor sí lo declara: el cruce sale solo.' },
  { clave: 'intracomunitarias_sin_349', cosa: ['factura', 'facturas'], grupo: 'modelos', grave: true, titulo: 'Compras a otros países de la UE, sin el modelo 349', importe: 'en facturas', ficha: 'obligaciones', sinMirar: 'Hacen falta sus facturas y sus modelos en Sumied.',
    pide: 'El 349 con cada operación. El proveedor la declara en su país y Hacienda recibe el dato.' },
  { clave: 'recibidas_sin_pdf', cosa: ['factura', 'facturas'], grupo: 'facturas', grave: true, titulo: 'Facturas recibidas sin el documento', importe: 'de IVA', ficha: 'contabilidad', sinMirar: SIN_LIBROS,
    pide: 'El original de cada factura deducida. Sin él, quita el IVA y puede quitar el gasto.' },
  { clave: 'recibidas_sin_datos', cosa: ['factura', 'facturas'], grupo: 'facturas', grave: true, titulo: 'IVA deducido en facturas sin NIF o sin número', importe: 'de IVA', ficha: 'contabilidad', sinMirar: SIN_LIBROS,
    pide: 'Facturas completas. Un tique sin los datos del proveedor no da derecho a deducir el IVA.' },
  { clave: 'recibidas_repetidas', cosa: ['factura', 'facturas'], grupo: 'facturas', grave: true, titulo: 'Facturas que parecen apuntadas dos veces', importe: 'repetidos', ficha: 'contabilidad', sinMirar: SIN_LIBROS,
    pide: 'El libro de facturas recibidas. Una factura repetida es IVA deducido de más.' },
  { clave: 'recibidas_sin_apuntar', cosa: ['factura', 'facturas'], grupo: 'facturas', grave: false, titulo: 'Facturas de hace más de 60 días sin contabilizar', importe: 'en facturas', ficha: 'contabilidad', sinMirar: SIN_LIBROS,
    pide: 'Los libros al día. Lo que no está en el libro no se puede defender como gasto.' },
  { clave: 'numeracion', cosa: ['número', 'números'], grupo: 'facturas', grave: true, titulo: 'Saltos en la numeración de las facturas emitidas', ficha: 'contabilidad', sinMirar: 'No emite sus facturas con Sumied.',
    pide: 'Las facturas emitidas, seguidas. Un número que falta parece una venta sin declarar: ten a mano la explicación.' },
  { clave: 'efectivo', cosa: ['pago', 'pagos'], grupo: 'dinero', grave: true, titulo: 'Pagos en efectivo de 1.000 € o más', importe: 'en efectivo', ficha: 'contabilidad', sinMirar: 'No hay pagos apuntados en Sumied.',
    pide: 'Cómo se pagó cada factura. Con una empresa o un profesional de por medio, el efectivo está prohibido desde 1.000 €, y se sanciona a los dos.' },
  { clave: 'banco_sin_explicar', cosa: ['movimiento', 'movimientos'], grupo: 'dinero', grave: false, titulo: 'Movimientos del banco sin explicar', importe: 'en movimientos', ficha: 'contabilidad', sinMirar: 'No hay movimientos del banco en Sumied.',
    pide: 'Los extractos y de qué es cada ingreso. Un ingreso sin explicar lo puede tratar como venta.' },
  { clave: 'nominas_sin_pdf', cosa: ['nómina', 'nóminas'], grupo: 'laboral', grave: false, titulo: 'Nóminas sin su documento en Sumied', ficha: 'documentos', sinMirar: 'No tiene nóminas en Sumied.',
    pide: 'Las nóminas de los últimos cuatro años y el justificante de su pago.' },
  { clave: 'contratos_vencidos', cosa: ['contrato', 'contratos'], grupo: 'laboral', grave: true, titulo: 'Contratos temporales que siguen después de su fecha de fin', ficha: 'contabilidad', sinMirar: 'No tiene contratos en Sumied.',
    pide: 'El contrato y su prórroga. Quien sigue trabajando después del fin puede considerarse indefinido.' },
]
const POR_CLAVE = new Map(COMPROBACIONES.map((c) => [c.clave, c]))
export const comprobacion = (clave: string): Comprobacion | undefined => POR_CLAVE.get(clave)

/** Lo que también pediría y Sumied no puede ver: se pregunta al cliente y se apunta aquí. */
export const PREGUNTAS: readonly { clave: string; titulo: string; pide: string }[] = [
  { clave: 'preg_jornada', titulo: 'Registro de la jornada de cada trabajador', pide: 'Lo pide la Inspección de Trabajo, con cuatro años guardados.' },
  { clave: 'preg_prevencion', titulo: 'Plan de prevención de riesgos laborales', pide: 'El plan, la evaluación y la formación de los trabajadores.' },
  { clave: 'preg_alquiler', titulo: 'Contratos de alquiler del local y de los vehículos', pide: 'Para comprobar el gasto, el IVA y la retención del alquiler.' },
  { clave: 'preg_inventario', titulo: 'Inventario al cierre de cada año', pide: 'Para comprobar el coste de lo vendido y el margen.' },
  { clave: 'preg_caja', titulo: 'Cierres de caja y ventas del datáfono', pide: 'Para cruzar lo cobrado con lo declarado.' },
  { clave: 'preg_bienes', titulo: 'Facturas de compra de los bienes que se amortizan', pide: 'Hay que guardarlas mientras se amortizan, aunque tengan más de cuatro años.' },
]

export type EstadoHueco = 'falta' | 'bien' | 'sin_mirar' | 'lo_tiene' | 'no_aplica'
export const ESTADO_HUECO: Record<EstadoHueco, { nombre: string; tono: TonoChip }> = {
  falta: { nombre: 'Falta', tono: 'falta' }, bien: { nombre: 'Está bien', tono: 'seguro' }, sin_mirar: { nombre: 'Sin mirar', tono: 'neutro' },
  lo_tiene: { nombre: 'Lo tiene', tono: 'seguro' }, no_aplica: { nombre: 'No aplica', tono: 'neutro' },
}

/** En qué queda. Lo que dijo una persona vale hasta que haya más huecos de los que había cuando lo dijo. */
export function estadoDe(s: Pick<Simulacro, 'huecos' | 'notas'>, clave: string): EstadoHueco {
  const h = s.huecos[clave], nota = s.notas[clave]
  if (nota && !((h?.n ?? 0) > (nota.n ?? 0) && nota.n !== null)) return nota.que
  if (!h || h.n === null || h.n === undefined) return 'sin_mirar'
  return h.n > 0 ? 'falta' : 'bien'
}
/** Se dijo que estaba, pero desde entonces hay más. */
export const reaparece = (s: Pick<Simulacro, 'huecos' | 'notas'>, clave: string): boolean => !!s.notas[clave] && estadoDe(s, clave) === 'falta'

export const faltan = (s: Pick<Simulacro, 'huecos' | 'notas'>): Comprobacion[] =>
  COMPROBACIONES.filter((c) => estadoDe(s, c.clave) === 'falta').sort((a, b) => Number(b.grave) - Number(a.grave))
export const graves = (s: Pick<Simulacro, 'huecos' | 'notas'>): number => faltan(s).filter((c) => c.grave).length

export type Pestana = 'todos' | 'graves' | 'leves' | 'bien' | 'sin'
export function situacion(s: Simulacro): Exclude<Pestana, 'todos'> {
  if (!s.hecho_at || !Object.keys(s.huecos).length) return 'sin'
  return graves(s) ? 'graves' : faltan(s).length ? 'leves' : 'bien'
}
export const pestanaDe = (v: string | null): Pestana => (['graves', 'leves', 'bien', 'sin'].includes(v ?? '') ? v as Pestana : 'todos')
export function pestanas(filas: readonly Simulacro[]): PestanaEstado[] {
  const n = (p: Pestana) => filas.filter((f) => situacion(f) === p).length
  return [{ id: 'todos', etiqueta: 'Todos', n: filas.length, siempre: true }, { id: 'graves', etiqueta: 'Con algo grave', n: n('graves'), siempre: true },
    { id: 'leves', etiqueta: 'Con algo pendiente', n: n('leves'), siempre: true }, { id: 'bien', etiqueta: 'Sin huecos', n: n('bien'), siempre: true },
    ...(n('sin') ? [{ id: 'sin', etiqueta: 'Sin mirar', n: n('sin') }] : [])]
}

export const llano = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export interface Filtro { pestana: Pestana; texto: string; quien: string; clave: string }
/** Primero quien tiene más cosas graves, después más huecos; a igualdad, por nombre. */
export function salen(filas: readonly Simulacro[], f: Filtro): Simulacro[] {
  const palabras = llano(f.texto).split(/\s+/).filter(Boolean)
  return filas.filter((s) => (f.pestana === 'todos' || situacion(s) === f.pestana)
    && (!f.quien || (f.quien === 'nadie' ? !s.responsable_id : s.responsable_id === f.quien))
    && (!f.clave || estadoDe(s, f.clave) === 'falta')
    && palabras.every((w) => llano(`${s.cliente} ${s.nif ?? ''}`).includes(w)))
    .sort((a, b) => graves(b) - graves(a) || faltan(b).length - faltan(a).length || a.cliente.localeCompare(b.cliente, 'es'))
}

/** «3 de 40 facturas · 420 € de IVA»: cuántos y cuánto, con lo que se miró. */
export function cuanto(c: Comprobacion, h: Hueco | undefined, eur: (n: number) => string): string {
  if (!h?.n || !c.cosa) return ''
  const n = h.n.toLocaleString('es-ES'), de = h.de && h.de >= h.n ? h.de : null
  return [de ? `${n} de ${de.toLocaleString('es-ES')} ${c.cosa[de === 1 ? 0 : 1]}` : `${n} ${c.cosa[h.n === 1 ? 0 : 1]}`, h.eur && c.importe ? `${eur(h.eur)} ${c.importe}` : ''].filter(Boolean).join(' · ')
}

/** Lo que falta, en texto, para copiarlo donde haga falta. Sumied no lo manda a nadie. */
export function textoParaCopiar(s: Simulacro, eur: (n: number) => string): string {
  const lineas = faltan(s).flatMap((c) => {
    const q = cuanto(c, s.huecos[c.clave], eur)
    return [`- ${c.titulo}${q ? ` (${q})` : ''}`, ...(s.huecos[c.clave].ej ?? []).map((e) => `    · ${e}`)]
  })
  const preguntas = PREGUNTAS.filter((p) => !s.notas[p.clave]).map((p) => `- ${p.titulo}`)
  return [`Simulacro de inspección · ${s.cliente}`, '', lineas.length ? 'Lo que falta:' : 'No falta nada de lo que se ha podido mirar.', ...lineas,
    ...(preguntas.length ? ['', 'Lo que hay que preguntar al cliente:', ...preguntas] : [])].join('\n')
}

/** De 25 en 25: es lo que admite la base de una vez. */
export function tandas<T>(l: readonly T[], tam = 25): T[][] {
  const r: T[][] = []
  for (let i = 0; i < l.length; i += tam) r.push(l.slice(i, i + tam))
  return r
}
