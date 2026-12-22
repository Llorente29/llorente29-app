// src/modules/conta/crm/clientes/ficha/modeloAsiSeCobra.ts
//
// CB1 · «Así se le cobra»: el modelo PURO de la tarjeta (sin red ni React). Lo que devuelve conta_cobro_comprobar_ficha (la misma
// función que leerán «Revisar el cobro» y el control nocturno: una sola vara) se vuelve la frase, los datos y el estado.

export type NivelComprobacion = 'frena' | 'frena_envio' | 'aviso'
export interface Comprobacion { orden: number; clave: string; nivel: NivelComprobacion; ok: boolean; titulo: string; detalle: string | null; arreglo: string | null
  /** CB3 · El arreglo de un clic que tiene este fallo (ver modeloArreglos), o nada si se arregla a mano. */
  accion?: string | null }
export interface LineaNota { servicio: string; detalle: string | null; base_cent: number; iva_cent: number; ret_cent: number; total_cent: number }
export interface FichaCobro {
  party_id: string; nombre: string; nif: string | null; tipo: 'company' | 'self_employed' | null; tipo_dicho: string | null
  cuotas: number; mes_cent: number; correo: string | null; retencion: number | null; emite: string; dia_cargo: number | null
  pagador: { gc_cliente_id: string; nombre: string | null; nif: string | null; party_id: string | null; correo: string | null; mandato: string | null; cuenta_final: string | null; banco: string | null
    /** CB3 · Cómo está atado el pagador, si ya hay «paga por», la ficha a la que paga y la ficha que se propone si aún no está atado. */
    enlace?: string | null; paga_por?: boolean; ficha_nombre?: string | null; propuesta_party?: string | null; propuesta_nombre?: string | null } | null
  /** CB3 · La empresa que factura (la pone la lectura de la ficha; en «Revisar el cobro» es la empresa de la pantalla). */
  empresa_id?: string
  nota: { lineas: LineaNota[]; base_cent: number; iva_cent: number; ret_cent: number; total_cent: number } | null
  frenan: number; avisos: number; estado: 'frena' | 'aviso' | 'lista'; comprobaciones: Comprobacion[]
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** El mes del próximo ciclo (AAAA-MM): hasta el día 4 (el cargo) sigue siendo el mes en curso; después, el siguiente. `hoy` = AAAA-MM-DD en Madrid. */
export function mesDelCiclo(hoy: string): string {
  const a = Number(hoy.slice(0, 4)); const m = Number(hoy.slice(5, 7)); const d = Number(hoy.slice(8, 10))
  if (d <= 4) return `${a}-${String(m).padStart(2, '0')}`
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
}
/** «enero de 2027». */
export const nombreDelMes = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`
/** «enero». */
export const mesCorto = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1]

/** «ES·· ···· 12»: solo se enseña el final de la cuenta. */
export const cuentaTapada = (final: string | null): string | null => (final ? `ES·· ···· ${final}` : null)

const TIPO: Record<string, string> = { company: 'sociedad', self_employed: 'autónomo' }
export const tipoTexto = (f: Pick<FichaCobro, 'tipo' | 'tipo_dicho'>): string => (f.tipo ? `${TIPO[f.tipo]}${f.tipo_dicho ? '' : ' (por el NIF)'}` : 'sin decir')

/** El estado en una frase corta para la cabecera. */
export function chipEstado(f: FichaCobro, mes: string): { texto: string; tono: 'rojo' | 'ambar' | 'verde' } {
  if (f.frenan > 0) return { texto: f.frenan === 1 ? `1 cosa frena ${mesCorto(mes)}` : `${f.frenan} cosas frenan ${mesCorto(mes)}`, tono: 'rojo' }
  if (f.avisos > 0) return { texto: f.avisos === 1 ? '1 aviso' : `${f.avisos} avisos`, tono: 'ambar' }
  return { texto: `Listo para ${mesCorto(mes)}`, tono: 'verde' }
}

const eur = (cent: number): string => `${(cent / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
export const euros = eur

const falla = (f: FichaCobro, clave: string): boolean => f.comprobaciones.some((c) => c.clave === clave && !c.ok)

/** La frase que cualquiera entiende. Solo dice lo que se sabe: lo que falta se dice que falta. */
export function frase(f: FichaCobro): string {
  const cuenta = cuentaTapada(f.pagador?.cuenta_final ?? null)
  const quien = f.pagador?.nombre ?? null
  const importe = f.nota ? eur(f.nota.total_cent) : eur(f.mes_cent)
  const dia = f.dia_cargo ? `el día ${f.dia_cargo}` : 'un día sin fijar'
  const cargo = quien
    ? `Cada mes, ${dia}, ${f.emite} carga ${importe} ${cuenta ? `en la cuenta ${cuenta} ` : ''}de ${quien}${falla(f, 'mandato') ? ', sin mandato vivo' : ', con mandato firmado'}.`
    : `Cada mes, ${dia}, ${f.emite} le cobra ${importe}, pero no hay un pagador de GoCardless detrás de sus cuotas.`
  const factura = `La factura va a nombre de ${f.nombre}, ${tipoTexto(f)}${falla(f, 'factura_a_quien_paga') ? ', que no es quien paga' : ''}, y ${f.correo ? `llega a ${f.correo}` : 'no tiene correo al que llegar'}.`
  return `${cargo} ${factura}`
}
