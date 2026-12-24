// tests/e2e/conta/renta/mesa-datos.ts
//
// REN3 · Personas inventadas para la mesa de rentas: cada una es socia de una sociedad inventada, y por eso sale al abrir rentas.
import { anonKey, STAGING_URL, type Sesion } from '../sesion'

async function pedir<T>(sesion: Sesion, ruta: string, cuerpo: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, {
    method: 'POST', body: JSON.stringify(cuerpo),
    headers: { apikey: anonKey(), Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
  })
  if (!r.ok) throw new Error(`Sembrar (${ruta}): HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return await r.json() as T
}

/** Crea la persona y su sociedad, ya relacionadas. Devuelve el id de la persona. */
export async function clienteInventado(sesion: Sesion, cuenta: string, nombre: string): Promise<string> {
  const [persona, sociedad] = await pedir<{ id: string }[]>(sesion, 'party?select=id', [
    { account_id: cuenta, name: nombre, source: 'manual' }, { account_id: cuenta, name: `Sociedad de ${nombre} SL`, source: 'manual' },
  ])
  await pedir(sesion, 'rpc/conta_crm_relacion_guardar', { p_cuenta: cuenta, p_id: null, p_party: sociedad.id, p_con_party: persona.id, p_con_nombre: null, p_papel: 'socio', p_porcentaje: null, p_detalle: null })
  return persona.id
}
