// src/modules/conta/renta/fiscales/api.ts
//
// REN22 (25/12) · Traer de Hacienda los datos fiscales de una renta (función conta-renta-hacienda, que solo lee), guardarlos y pasarlos a su ficha.
// La base: 20261225T2355_c47bxi_ren22_datos_de_hacienda.sql. No presenta nada ni avisa a nadie.
import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'
import { guardarFamilia, leerFamilia, leerModalidad } from '@/modules/conta/renta/mesa/api'
import { datosDeHacienda, type DatosFiscales } from './aRenta'
import { leerFichero } from './leer'
import { pasarALaFamilia, resumenDe } from './pasar'

export type Motivo = 'domicilio' | 'sin_permiso' | 'no_identificado' | 'no_disponible'
export interface FiscalGuardado { declaracion_id: string; persona_id: string; papel: 'declarante' | 'conyuge'; datos: DatosFiscales | null; datos_at: string | null; motivo: Motivo | null; mensaje: string | null; pedido_at: string }
export interface Conexion { lista: boolean; entorno: 'real' | 'doble' | null; ejercicios: number[]; /** REN24 · Si además se puede presentar desde aquí. */ presenta?: boolean }
type Traido = { id: string; papel: string } & ({ ok: true; fichero: string } | { ok: false; motivo: Motivo; mensaje: string })

export async function pedir<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.functions.invoke('conta-renta-hacienda', { body: cuerpo })
  if (!error) return data as T
  let texto = 'No se ha podido hablar con Hacienda. Prueba otra vez.'
  try { const j = await (error as { context?: Response }).context?.json() as { error?: string }; if (j?.error) texto = j.error } catch { /* el texto de siempre */ }
  throw new Error(texto)
}

/** ¿Está conectado el certificado del despacho? Si la función no contesta, como si no: las pre-rentas siguen con los libros. */
export const leerConexion = (cuenta: string): Promise<Conexion> => pedir<Conexion>({ cuenta }).catch(() => ({ lista: false, entorno: null, ejercicios: [] }))
export const leerFiscales = (cuenta: string, ejercicio: number, declaracion?: string) =>
  rpc<FiscalGuardado[] | null>('conta_renta_fiscales', { p_cuenta: cuenta, p_ejercicio: ejercicio, p_declaracion: declaracion ?? null }).then((x) => x ?? [])

const SEMANA = 7 * 24 * 3_600_000
/** Al calcular se piden si no los tiene, si la última vez falló o si son de hace más de una semana. */
export const quiereTraer = async (cuenta: string, ejercicio: number, declaracion: string) =>
  (await leerFiscales(cuenta, ejercicio, declaracion)).every((f) => f.papel !== 'declarante' || !!f.motivo || !f.datos_at || Date.now() - Date.parse(f.datos_at) > SEMANA)

/** Trae, guarda y pasa a la ficha. Devuelve lo que se dice en pantalla. */
export async function traerDeHacienda(cuenta: string, ejercicio: number, declaracion: string): Promise<string> {
  const r = await pedir<{ lista: boolean; personas?: Traido[] }>({ declaracion })
  if (!r.lista || !r.personas) throw new Error('Falta conectar el certificado del despacho para traer datos de Hacienda.')
  const [guardados, familia, modalidad] = await Promise.all([leerFiscales(cuenta, ejercicio, declaracion), leerFamilia(cuenta, declaracion), leerModalidad(declaracion)])
  const de = new Map<string, { datos: DatosFiscales; antes: DatosFiscales | null }>(), fallos: string[] = []
  for (const p of r.personas) {
    const quien = p.papel === 'conyuge' ? 'De su cónyuge: ' : ''
    if (!p.ok) { fallos.push(`${quien}${p.mensaje}`); await rpc<void>('conta_renta_fiscal_guardar', { p_declaracion: declaracion, p_persona: p.id, p_datos: null, p_motivo: p.motivo, p_mensaje: p.mensaje }); continue }
    de.set(p.id, { datos: datosDeHacienda(leerFichero(p.fichero)), antes: guardados.find((g) => g.persona_id === p.id)?.datos ?? null })
  }
  if (!de.size) return fallos.join(' ')
  // Primero la ficha: si no se puede pasar, lo de antes sigue siendo «lo último de Hacienda».
  const x = pasarALaFamilia(familia, de)
  await guardarFamilia(declaracion, modalidad, x.personas)
  for (const [id, { datos }] of de) await rpc<void>('conta_renta_fiscal_guardar', { p_declaracion: declaracion, p_persona: id, p_datos: datos })
  return [resumenDe(x, [...de.values()].reduce((n, d) => n + d.datos.mirar.length, 0)), ...fallos].join(' ')
}
