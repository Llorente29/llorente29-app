// src/modules/conta/gestoria/ind/datosBandejaGc.ts
//
// IND-C2 · Lo que lee y hace la bandeja «Sumied frente a GoCardless». Leer: UNA llamada (conta_gc_bandeja, solo lee). Hacer: cada acción
// llama a la función de la base y devuelve la frase de lo que hizo (regla 8). Nada se cambia en GoCardless desde aquí.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { bajaLinea, lineaDesdeGc, noContar } from '@/modules/conta/services/gestoriaService'
import { mesAnteriorDia1, type DatosBandeja, type Propuesta } from './bandejaGc'

export async function leerBandeja(empresa: string, mes: string): Promise<DatosBandeja> {
  const d = await rpc<DatosBandeja | null>('conta_gc_bandeja', { p_company: empresa, p_mes: mes })
  if (!d) throw new Error('La base no ha devuelto la bandeja.')
  return d
}

export interface ServicioElegible { id: string; nombre: string; forma: string }
export async function leerServicios(cuenta: string, empresa: string): Promise<ServicioElegible[]> {
  const { data, error } = await tabla('conta_servicio').select('id, nombre, forma').eq('account_id', cuenta).eq('company_id', empresa).order('nombre')
  if (error) throw new Error(`No se han podido leer los servicios: ${error.message}`)
  return ((data ?? []) as { id: string; nombre: string; forma: string }[]).map((s) => ({ id: s.id, nombre: s.nombre, forma: s.forma }))
}

const frase = async (nombre: string, args: Record<string, unknown>): Promise<string> => {
  const r = await rpc<{ frase?: string } | null>(nombre, args)
  if (!r?.frase) throw new Error('La base no ha dicho qué ha hecho: míralo antes de repetirlo.')
  return String(r.frase)
}

export const correctoAsi = (empresa: string, mes: string, grupo: string, clave: string, motivo: string) =>
  frase('conta_gc_bandeja_correcto', { p_company: empresa, p_mes: mes, p_grupo: grupo, p_clave: clave, p_motivo: motivo })
export const quitarMarca = (empresa: string, grupo: string, clave: string) => frase('conta_gc_bandeja_quitar_marca', { p_company: empresa, p_grupo: grupo, p_clave: clave })
export const leerPropuesta = (empresa: string, linea: string, mes: string) => rpc<Propuesta>('conta_gc_bandeja_propuesta', { p_company: empresa, p_linea: linea, p_mes: mes })
export const ponerImporte = (empresa: string, linea: string, mes: string, baseCent: number) =>
  frase('conta_gc_bandeja_poner_importe', { p_company: empresa, p_linea: linea, p_mes: mes, p_base_cent: baseCent })
/** Una baja «desde este mes»: la línea acaba el mes de antes (la baja se cobra entera, así que este mes ya no). */
export const darDeBajaDesde = (linea: string, mes: string) => bajaLinea(linea, mesAnteriorDia1(mes))
export const anadirComoCuota = (empresa: string, suscripcion: string, servicio: string, empleado: string | null) => lineaDesdeGc(empresa, suscripcion, servicio, empleado)
export const noContarSuscripcion = (empresa: string, suscripcion: string, motivo: string) => noContar(empresa, suscripcion, motivo)
