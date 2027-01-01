// supabase/functions/conta-bitrix-pestana/bs1.ts
//
// BS1 · Lo que la pestaña necesita para enseñar los cobros como la ficha de Sumied: las filas del próximo cobro (las mismas
// lecturas que la ficha, _shared/cobro/filasNota.ts), la casilla «Cuota mensual» de Bitrix24 y los cambios del cliente.
// SOLO LEE, siempre con account_id (regla 9), y solo se llama después de comprobar quién mira. Hasta que se encienda
// (BS6), solo para la ficha de prueba.

import { leerFilasNota, type FilasNota } from '../_shared/cobro/filasNota.ts'
import { FICHAS_ESCRIBIBLES, type TipoFicha } from './puro.ts'
import { cambiosDelCliente, type CambioDelCliente } from './cambios.ts'

type Fila = Record<string, unknown>

/** La ficha de prueba de cada portal: la misma lista en la que se puede escribir (hoy, la 1495). */
export const conCobrosNuevos = (portal: string, tipo: TipoFicha, id: string) => tipo === 'empresa' && (FICHAS_ESCRIBIBLES[portal] ?? []).includes(id)

export interface Bs1 {
  filas: FilasNota
  /** Si los cambios no se han podido leer, se dice; el próximo cobro sale igual. */
  falloCambios?: string
  /** Lo que hay ahora en la casilla «Cuota mensual»; null si no se ha podido mirar. */
  casilla: { texto: string } | null
  cambios: CambioDelCliente[]
}

export interface EntradaBs1 {
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any
  cuenta: string
  cliente: string
  hoy: string
  /** La pantalla de Clientes (d.clientes). */
  pantalla: unknown
  /** Lee la ficha de empresa en Bitrix24 con el token de quien mira (crm.company.get). */
  leerFicha: () => Promise<unknown>
}

async function filasDe(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const r = await consulta
  if (r.error) throw new Error(`No se ha podido leer ${que}: ${r.error.message}`)
  return (r.data ?? []) as Fila[]
}

/** La casilla de Bitrix24: su código en el mapa confirmado (el mismo que usa conta_bitrix_pestana_hacer) y lo que tiene ahora. */
async function casillaDeBitrix(e: EntradaBs1): Promise<{ texto: string } | null> {
  const con = await filasDe(e.db.from('conta_crm').select('mapa').eq('account_id', e.cuenta).eq('crm', 'bitrix24').limit(1), 'el mapa de Bitrix24')
  const campos = ((con[0]?.mapa as Fila | undefined)?.campos ?? []) as Fila[]
  const codigo = campos.find((x) => x.campo === 'cuota_referencia' && x.etiqueta === 'Cuota mensual' && x.codigo)?.codigo
  if (typeof codigo !== 'string') return null
  const ficha = (await e.leerFicha().catch(() => null)) as { result?: Fila } | null
  return ficha?.result ? { texto: String(ficha.result[codigo] ?? '') } : null
}

export async function leerBs1(e: EntradaBs1): Promise<Bs1> {
  const { db, cuenta, cliente } = e
  const deLaPantalla = (((e.pantalla as Fila | null)?.clientes ?? []) as Fila[]).filter((c) => String(c.cliente_id) === cliente && c.empresa_id)
  const empresas = [...new Set(deLaPantalla.map((c) => String(c.empresa_id)))]
  const delCliente = `despues->>party_id.eq.${cliente},antes->>party_id.eq.${cliente}`
  // Los cambios y la casilla son secundarios: si fallan, el próximo cobro sale igual y se dice.
  const losCambios = async () => {
    const [gestoria, preciosPorMes, extras, desdeBitrix, aprobaciones] = await Promise.all([
      filasDe(db.from('conta_gestoria_cambio').select('tabla, accion, desde_mes, antes, despues, quien, quien_name, cuando').eq('account_id', cuenta)
        .in('tabla', ['conta_linea', 'conta_tarifa']).not('quien', 'is', null).or(delCliente).order('cuando', { ascending: false }).limit(100), 'sus cambios'),
      filasDe(db.from('conta_linea_precio_mes').select('company_id, desde, created_at, created_by, created_by_name').eq('account_id', cuenta).eq('party_id', cliente)
        .order('created_at', { ascending: false }).limit(20), 'sus precios por meses'),
      filasDe(db.from('conta_cargo_extra').select('company_id, mes, creado_at, creado_por, creado_por_name').eq('account_id', cuenta).eq('party_id', cliente)
        .is('anulado_at', null).order('creado_at', { ascending: false }).limit(20), 'sus cobros puntuales'),
      filasDe(db.from('conta_bitrix_pestana_cambio').select('hecho_por, hecho_at').eq('account_id', cuenta).eq('party_id', cliente)
        .order('hecho_at', { ascending: false }).limit(100), 'lo hecho desde Bitrix'),
      empresas.length ? filasDe(db.from('conta_cuota_aprobacion').select('company_id, mes, aprobada_at').eq('account_id', cuenta).in('company_id', empresas)
        .order('aprobada_at', { ascending: false }).limit(20), 'las aprobaciones') : Promise.resolve([]),
    ])
    return cambiosDelCliente({ gestoria, preciosPorMes, extras, desdeBitrix, aprobaciones })
  }
  const [filas, casilla, cambios] = await Promise.all([
    leerFilasNota((t) => db.from(t), (que, error) => new Error(`${que}: ${error.message}`), { cuenta, partyId: cliente, hoy: e.hoy, deLaPantalla }),
    casillaDeBitrix(e).catch(() => null),
    losCambios().catch(() => null),
  ])
  return { filas, casilla, cambios: cambios ?? [], ...(cambios ? {} : { falloCambios: 'No se han podido leer sus cambios.' }) }
}
