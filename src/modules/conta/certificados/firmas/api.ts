// src/modules/conta/certificados/firmas/api.ts
//
// FIR1 · Lo que las peticiones de firma leen y escriben (20261230T2320_lxwlr8_fir1_firmas_carta_sospecha).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { CertificadoVivo, Peticion, Quien, Receptor } from './modelo'

/** De 1.000 en 1.000, el tope de la API. */
async function todas<T>(que: string, pagina: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const fuera: T[] = []
  for (;;) {
    const { data, error } = await pagina(fuera.length, fuera.length + 999)
    if (error) throw new Error(mensaje(que, error as never))
    const filas = (data ?? []) as T[]
    fuera.push(...filas)
    if (filas.length < 1000) return fuera
  }
}
export const leerPeticiones = (cuenta: string) => todas<Peticion>('No se han podido leer las peticiones', (de, a) =>
  tabla('conta_cyn_dehu_peticion').select('party_id, quien, texto, preparada_at, revisada_at').eq('account_id', cuenta).order('party_id').range(de, a))
export const leerCertificados = (cuenta: string) => todas<CertificadoVivo>('No se han podido leer los certificados', (de, a) =>
  tabla('conta_cyn_certificado').select('party_id, caduca_el, donde').eq('account_id', cuenta).is('baja', null).order('id').range(de, a))

export async function leerReceptor(cuenta: string): Promise<Receptor | null> {
  const { data, error } = await tabla('conta_cyn_dehu_receptor').select('nombre, nif, contacto').eq('account_id', cuenta).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer quién recoge', error))
  return data as unknown as Receptor | null
}
export const guardarReceptor = (cuenta: string, r: Receptor) =>
  rpc<string>('conta_cyn_dehu_receptor_guardar', { p_cuenta: cuenta, p_nombre: r.nombre, p_nif: r.nif, p_contacto: r.contacto })
export const preparar = (cuenta: string, peticiones: { party_id: string; quien: Quien; texto: string }[]) =>
  rpc<number>('conta_cyn_dehu_preparar', { p_cuenta: cuenta, p_peticiones: peticiones })
export const guardarPeticion = (cuenta: string, party: string, texto: string, revisada: boolean) =>
  rpc<string>('conta_cyn_dehu_peticion_guardar', { p_cuenta: cuenta, p_party: party, p_texto: texto, p_revisada: revisada })
/** Quita las revisadas que aún no se han pedido, para volver a escribirlas. De 100 en 100: van en la dirección de la llamada. */
export async function descartar(cuenta: string, clientes: string[]): Promise<void> {
  for (let i = 0; i < clientes.length; i += 100) {
    const { error } = await tabla('conta_cyn_dehu_peticion').delete().eq('account_id', cuenta).in('party_id', clientes.slice(i, i + 100))
    if (error) throw new Error(mensaje('No se han podido descartar todas', error))
  }
}
export const revisarVarias = (cuenta: string, vistas: { party_id: string; texto: string }[]) =>
  rpc<number>('conta_cyn_dehu_peticiones_revisar', { p_cuenta: cuenta, p_vistas: vistas })
