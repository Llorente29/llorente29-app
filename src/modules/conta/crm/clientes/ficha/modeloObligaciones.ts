// FD12a · Obligaciones fiscales del cliente: lo que pinta la vista mínima de la ficha (§4.9), sin red ni pantalla.
// Los plazos NO se calculan aquí: los da la base (conta_crm_plazo, con el calendario de la AEAT como datos). Aquí solo se
// ordena, se nombra y se dice. Las fechas son días de calendario de Madrid (regla 4). La rejilla de 12 meses es FD12b.

export type EstadoObligacion = 'pendiente' | 'preparada' | 'presentada' | 'no_procede'
export type EstadoPlazo = 'confirmado' | 'calculado' | 'por_confirmar'
export type Cadencia = 'quarterly' | 'monthly' | 'annual' | 'instalments_202'

/** Una fila de conta_crm_obligaciones_cliente. */
export interface FilaVence {
  party_id: string
  modelo_id: string
  form_code: string
  cadence: Cadencia
  ejercicio: number
  periodo: string
  presentacion: string | null
  domiciliacion: string | null
  inicio: string | null
  estado_plazo: EstadoPlazo
  regla: string | null
  fuente: string | null
  estado: EstadoObligacion
  motivo: string | null
  hecho_por_nombre: string | null
  hecho_at: string | null
  registro_id: string | null
  dias: number | null
  atrasada: boolean
}

/** Una fila de conta_crm_cliente_modelo (los modelos apuntados). */
export interface FilaModeloCliente {
  id: string
  form_code: string
  cadence: Cadencia
  valid_from: string
  valid_to: string | null
  origen: 'manual' | 'crm' | 'sumied'
}

/** Los nombres de oficina de cada modelo («303 · IVA»), como la maqueta. */
export const NOMBRE_MODELO: Record<string, string> = {
  '303': 'IVA', '390': 'Resumen anual del IVA', '111': 'Retenciones', '115': 'Retenciones del alquiler',
  '130': 'Pago a cuenta del IRPF', '180': 'Resumen anual del alquiler', '190': 'Resumen anual de retenciones',
  '200': 'Sociedades', '202': 'Pago fraccionado de Sociedades', '347': 'Operaciones con terceros',
  '349': 'Operaciones intracomunitarias', '100': 'Renta',
}

export const CADENCIA: Record<Cadencia, string> = { quarterly: 'trimestral', monthly: 'mensual', annual: 'anual', instalments_202: 'tres pagos al año' }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

export const nombreModelo = (codigo: string) => `${codigo} · ${NOMBRE_MODELO[codigo] ?? 'Modelo'}`

/** «3T 2026», «Noviembre 2026», «2026» (anual), «2P 2026». */
export function etiquetaPeriodo(cadencia: Cadencia, periodo: string, ejercicio: number): string {
  if (cadencia === 'monthly') { const m = MESES[Number(periodo) - 1]; return m ? `${m[0].toUpperCase()}${m.slice(1)} ${ejercicio}` : `${periodo} ${ejercicio}` }
  if (cadencia === 'annual') return `${ejercicio}`
  return `${periodo} ${ejercicio}`
}

/** «1 feb 2027» de un día «2027-02-01». */
export function diaLargo(dia: string): string {
  const [a, m, d] = dia.split('-')
  return `${Number(d)} ${MESES_CORTOS[Number(m) - 1] ?? ''} ${a}`
}

/** «Hoy», «Mañana», «En 46 días», «Hace 3 días». */
export function cuandoVence(dias: number): string {
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Mañana'
  if (dias > 1) return `En ${dias} días`
  return dias === -1 ? 'Ayer' : `Hace ${-dias} días`
}

/**
 * El color del plazo, como el calendario de Impuestos (Julio, 20/10): rojo si vence en 2 días o menos o está atrasado;
 * ámbar si quedan 15 o menos; si no, neutro. Lo hecho (presentada o no procede) va en verde; lo «por confirmar», ámbar.
 */
export function tonoDe(f: Pick<FilaVence, 'estado' | 'estado_plazo' | 'dias' | 'atrasada'>): 'rojo' | 'ambar' | 'verde' | 'neutro' {
  if (f.estado === 'presentada' || f.estado === 'no_procede') return 'verde'
  if (f.estado_plazo === 'por_confirmar' || f.dias == null) return 'ambar'
  if (f.atrasada || f.dias <= 2) return 'rojo'
  if (f.dias <= 15) return 'ambar'
  return 'neutro'
}

export const ETIQUETA_ESTADO: Record<EstadoObligacion, string> = { pendiente: 'Pendiente', preparada: 'Preparada', presentada: 'Presentada', no_procede: 'No procede' }

/** La línea del plazo: «Hasta el 1 feb 2027 · domiciliada hasta el 27 ene» o «Plazo por confirmar: …». */
export function lineaPlazo(f: Pick<FilaVence, 'presentacion' | 'domiciliacion' | 'estado_plazo' | 'regla'>): string {
  if (!f.presentacion) return `Plazo por confirmar${f.regla ? `: ${f.regla}` : ''}`
  const dom = f.domiciliacion ? ` · domiciliada, hasta el ${diaLargo(f.domiciliacion).replace(/ \d{4}$/, '')}` : ''
  return `Hasta el ${diaLargo(f.presentacion)}${dom}`
}

/** De dónde sale la fecha, en palabras: la sede (confirmado) o la norma y los festivos (calculado). */
export function origenPlazo(f: Pick<FilaVence, 'estado_plazo'>): string {
  return f.estado_plazo === 'confirmado' ? 'Fecha leída en la sede de la AEAT'
    : f.estado_plazo === 'calculado' ? 'Calculada con la norma y los festivos nacionales'
      : 'Sin fecha: se dice en vez de inventarla'
}

/** Orden: atrasadas primero (la más vieja arriba), luego por fecha; sin fecha, al final. Nada se esconde (regla 7). */
export function ordenar(filas: readonly FilaVence[]): FilaVence[] {
  const clave = (f: FilaVence) => `${f.atrasada ? 0 : f.presentacion ? 1 : 2}|${f.presentacion ?? '9999'}|${f.form_code}|${f.ejercicio}|${f.periodo}`
  return [...filas].sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0))
}

export interface ResumenVence { atrasadas: number; proximas: number; porConfirmar: number; hechas: number; siguiente: FilaVence | null }

export function resumir(filas: readonly FilaVence[]): ResumenVence {
  const abiertas = filas.filter((f) => f.estado === 'pendiente' || f.estado === 'preparada')
  const proximas = abiertas.filter((f) => !f.atrasada && f.presentacion)
  return {
    atrasadas: abiertas.filter((f) => f.atrasada).length,
    proximas: proximas.length,
    porConfirmar: abiertas.filter((f) => !f.presentacion).length,
    hechas: filas.length - abiertas.length,
    siguiente: ordenar(proximas)[0] ?? null,
  }
}

/** La frase bajo el título de la sección. */
export function fraseObligaciones(modelos: readonly FilaModeloCliente[], filas: readonly FilaVence[] | null, dias: number): string {
  const vivos = modelos.filter((m) => !m.valid_to)
  if (!vivos.length) return 'No hay modelos apuntados'
  const lista = [...new Set(vivos.map((m) => m.form_code))].sort().join(', ')
  if (!filas) return `Presenta ${lista}`
  const r = resumir(filas)
  const partes = [
    r.atrasadas ? `${r.atrasadas} fuera de plazo` : '',
    r.siguiente ? `próximo: ${r.siguiente.form_code} ${etiquetaPeriodo(r.siguiente.cadence, r.siguiente.periodo, r.siguiente.ejercicio)}, ${diaLargo(r.siguiente.presentacion!).replace(/ \d{4}$/, '')}`
      : `nada vence en ${dias} días`,
  ].filter(Boolean)
  return `Presenta ${lista} · ${partes.join(' · ')}`
}
