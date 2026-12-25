// src/modules/conta/certificados/api.ts
//
// CRT02 · Lo que Certificados y notificaciones pide a la base (20261211T2125_crt01_certificados, prefijo conta_cyn_).
// Las pantallas leen con las funciones conta_cyn_* (security invoker: cada despacho ve lo suyo) y escriben en sus
// tablas. De lo común (party, conta_servicio, conta_gestoria_cliente) solo se LEE. Nunca una clave ni un fichero.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type {
  Ajuste, FichaCliente, FilaApoderamientoPendiente, FilaCaducidad,
} from '@/modules/conta/certificados/modelo'
import type { Apuntado, Nuevo } from '@/modules/conta/certificados/lista'

export interface Cliente { party_id: string; nombre: string; nif: string | null }
export interface Servicio { id: string; nombre: string }

async function ok<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(mensaje(que, error as never))
  return data as T
}

export const leerCaducidades = (cuenta: string, dias = 90) => rpc<FilaCaducidad[]>('conta_cyn_caducidades', { p_cuenta: cuenta, p_dias: dias })
export const leerPendientes = (cuenta: string) => rpc<FilaApoderamientoPendiente[]>('conta_cyn_apoderamientos_pendientes', { p_cuenta: cuenta })
export const leerFicha = (cuenta: string, party: string) => rpc<FichaCliente>('conta_cyn_ficha', { p_cuenta: cuenta, p_party: party })
export const pedirApoderamiento = (cuenta: string, party: string) =>
  rpc<string>('conta_cyn_pedir_apoderamiento', { p_cuenta: cuenta, p_party: party, p_organismo: 'aeat' })

/** Los clientes del despacho: los de la gestoría y los del CRM, una vez cada uno y sin los archivados. De 1.000 en 1.000, el tope de la API. */
export async function leerClientes(cuenta: string): Promise<Cliente[]> {
  type Fila = { party_id: string; party: { name: string; tax_id: string | null; archived_at: string | null } | null }
  const todas = async (de: 'conta_gestoria_cliente' | 'conta_crm_cliente_estado'): Promise<Fila[]> => {
    const fuera: Fila[] = []
    for (;;) {
      const filas = await ok<Fila[]>(
        tabla(de).select('party_id, party:party_id(name, tax_id, archived_at)').eq('account_id', cuenta).order('party_id').range(fuera.length, fuera.length + 999),
        'No se han podido leer los clientes')
      fuera.push(...filas)
      if (filas.length < 1000) return fuera
    }
  }
  const unicos = new Map<string, Cliente>()
  for (const f of (await Promise.all([todas('conta_gestoria_cliente'), todas('conta_crm_cliente_estado')])).flat()) {
    if (f.party && !f.party.archived_at) unicos.set(f.party_id, { party_id: f.party_id, nombre: f.party.name, nif: f.party.tax_id })
  }
  return [...unicos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export const leerServicios = (cuenta: string) =>
  ok<Servicio[]>(tabla('conta_servicio').select('id, nombre').eq('account_id', cuenta).eq('activo', true).order('nombre'),
    'No se han podido leer los servicios')

export async function leerAjuste(cuenta: string): Promise<Ajuste | null> {
  const f = await ok<Ajuste[]>(tabla('conta_cyn_ajuste').select('*').eq('account_id', cuenta), 'No se ha podido leer el ajuste')
  return f[0] ?? null
}

export async function guardarAjuste(cuenta: string, a: Partial<Omit<Ajuste, 'account_id'>>): Promise<void> {
  const uid = (await supabase?.auth.getUser())?.data.user?.id ?? null
  await ok(tabla('conta_cyn_ajuste').upsert({ account_id: cuenta, ...a, updated_at: new Date().toISOString(), updated_by: uid }), 'No se ha podido guardar')
}

export async function miUsuario(): Promise<string | null> {
  return (await supabase?.auth.getUser())?.data.user?.id ?? null
}

export async function altaCertificado(cuenta: string, c: {
  party_id: string; tipo: string; titular_nombre: string; titular_nif?: string | null; emisor: string; caduca_el: string; donde: string; donde_detalle?: string | null
}): Promise<void> {
  await ok(tabla('conta_cyn_certificado').insert({ account_id: cuenta, ...c, creado_por: await miUsuario() }), 'No se ha podido guardar el certificado')
}

/** NOT4 · Los que ya están apuntados y sin dar de baja, para no repetirlos al traer la lista. */
export async function leerApuntados(cuenta: string): Promise<Apuntado[]> {
  const fuera: Apuntado[] = []
  for (;;) {
    const filas = await ok<Apuntado[]>(tabla('conta_cyn_certificado').select('id, party_id, tipo, titular_nif, caduca_el').eq('account_id', cuenta).is('baja', null)
      .order('id').range(fuera.length, fuera.length + 999), 'No se han podido leer los certificados apuntados')
    fuera.push(...filas)
    if (filas.length < 1000) return fuera
  }
}

/** NOT4 · Apunta la lista de 100 en 100 y da por renovados los que sustituye. Si se corta, se vuelve a traer: lo ya apuntado no se repite. */
export async function apuntarLista(cuenta: string, lista: { nuevo: Nuevo; renueva: string[] }[]): Promise<{ apuntados: number; renovados: number }> {
  const uid = await miUsuario()
  let apuntados = 0, renovados = 0
  for (let i = 0; i < lista.length; i += 100) {
    const tanda = lista.slice(i, i + 100)
    await ok(tabla('conta_cyn_certificado').insert(tanda.map((x) => ({ account_id: cuenta, ...x.nuevo, creado_por: uid }))),
      apuntados ? `Se han apuntado ${apuntados} y el resto no. Vuelve a traer la lista: no se repiten` : 'No se ha podido apuntar la lista')
    apuntados += tanda.length
    const viejos = tanda.flatMap((x) => x.renueva)
    if (viejos.length) {
      await ok(tabla('conta_cyn_certificado').update({ baja: 'renovado', baja_at: new Date().toISOString() }).eq('account_id', cuenta).in('id', viejos), 'Apuntados, pero los anteriores no se han podido marcar como renovados')
      renovados += viejos.length
    }
  }
  return { apuntados, renovados }
}

export async function bajaCertificado(id: string, baja: 'renovado' | 'revocado' | 'no_se_usa'): Promise<void> {
  await ok(tabla('conta_cyn_certificado').update({ baja, baja_at: new Date().toISOString() }).eq('id', id), 'No se ha podido dar de baja')
}

export async function altaApoderamiento(cuenta: string, a: {
  party_id: string; organismo: string; para: string; codigo?: string | null; desde?: string | null; hasta?: string | null
}): Promise<void> {
  await ok(tabla('conta_cyn_apoderamiento').insert({ account_id: cuenta, ...a, estado: 'vigente', creado_por: await miUsuario() }),
    'No se ha podido guardar el apoderamiento')
}

export async function marcarApoderamiento(id: string, estado: 'vigente' | 'revocado' | 'rechazado', hasta?: string | null): Promise<void> {
  await ok(tabla('conta_cyn_apoderamiento').update({ estado, ...(hasta !== undefined ? { hasta } : {}) }).eq('id', id), 'No se ha podido cambiar')
}
