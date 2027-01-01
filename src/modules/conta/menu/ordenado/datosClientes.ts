// src/modules/conta/menu/ordenado/datosClientes.ts
//
// «Ordenar Sumied», paso 1 · Lo que el menú ordenado necesita saber de los clientes de un despacho: qué empresa tiene cada uno,
// cuáles son las del propio despacho y cómo se llama el que se abre. Solo se lee.

import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { leerEmpresaDeCadaCliente } from '@/modules/conta/crm/clientes/api'
import { paraIlike, type Resultado } from '@/modules/conta/marco/nuevo/buscar'
import { EVENTO_CONTEXTO } from '@/modules/conta/esqueleto/useEsqueleto'
import { COLORES_DE_SERIE } from '@/modules/conta/marco/colorEmpresa'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import type { ColorElegido } from './clientesAbiertos'

/** Las empresas del despacho: las que cobran sus cuotas (conta_gestoria_ajustes, una fila por empresa que factura). */
async function leerPropias(cuenta: string): Promise<string[]> {
  const { data, error } = await tabla('conta_gestoria_ajustes').select('company_id').eq('account_id', cuenta).order('company_id').limit(50)
  if (error) throw new Error(mensaje('No se han podido leer las empresas del despacho', error))
  return [...new Set((data as { company_id: string }[]).map((f) => f.company_id))]
}

async function leerNombre(cuenta: string, ficha: string): Promise<{ nombre: string; nif: string | null } | null> {
  const { data, error } = await tabla('party').select('name, tax_id').eq('account_id', cuenta).eq('id', ficha).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer el cliente', error))
  const f = data as { name: string | null; tax_id: string | null } | null
  return f?.name ? { nombre: f.name, nif: f.tax_id } : null
}

export interface ClientesDelDespacho {
  /** Ya se ha leído (o no se ha podido): hasta entonces no se abre ninguna pestaña, que saldría dos veces. */
  listo: boolean
  empresaDe: ReadonlyMap<string, string>
  fichaDe: ReadonlyMap<string, string>
  propias: readonly string[]
}

export function useClientesDelDespacho(cuenta: string | null, encendido: boolean): ClientesDelDespacho {
  const enabled = encendido && !!cuenta
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'empresa-de-cada-cliente'], enabled, staleTime: 60_000, queryFn: () => leerEmpresaDeCadaCliente(cuenta!) })
  const propiasQ = useQuery({ queryKey: ['conta', 'empresas-propias', cuenta], enabled, staleTime: 600_000, queryFn: () => leerPropias(cuenta!) })
  const { data: empresaDe } = empresasQ
  const { data: propias } = propiasQ
  const listo = (!!empresaDe || empresasQ.isError) && (!!propias || propiasQ.isError)
  return useMemo(() => {
    const m = empresaDe ?? new Map<string, string>()
    return { listo, empresaDe: m, fichaDe: new Map([...m].map(([ficha, empresa]) => [empresa, ficha])), propias: propias ?? [] }
  }, [listo, empresaDe, propias])
}

async function leerColores(cuenta: string): Promise<{ id: string; color: string }[]> {
  const { data, error } = await tabla('company').select('id, color').eq('account_id', cuenta).not('color', 'is', null).limit(1000)
  if (error) throw new Error(mensaje('No se han podido leer los colores de las empresas', error))
  return data as { id: string; color: string }[]
}

const SIN_ELEGIR: ReadonlyMap<string, ColorElegido> = new Map()
/** Los colores elegidos en «Tu empresa» (company.color), por empresa. Al guardar uno allí, se vuelven a leer. */
export function useColoresElegidos(cuenta: string | null, encendido: boolean): ReadonlyMap<string, ColorElegido> {
  const enabled = encendido && !!cuenta
  const { data, refetch } = useQuery({ queryKey: ['conta', 'colores-de-empresas', cuenta], enabled, staleTime: 600_000, queryFn: () => leerColores(cuenta!) })
  useEffect(() => {
    if (!enabled) return
    const otraVez = () => { void refetch() }
    window.addEventListener(EVENTO_CONTEXTO, otraVez)
    return () => window.removeEventListener(EVENTO_CONTEXTO, otraVez)
  }, [enabled, refetch])
  return useMemo(() => {
    if (!data?.length) return SIN_ELEGIR
    const estilo = getComputedStyle(document.querySelector('.m-marco') ?? document.documentElement) // los ocho viven en .cx, no en la raíz
    const serie = new Map(Array.from({ length: COLORES_DE_SERIE }, (_, i) => [estilo.getPropertyValue(`--s-empresa-${i + 1}`).trim().toUpperCase(), i + 1]))
    return new Map(data.map((f) => [f.id, { color: f.color, serie: serie.get(f.color.toUpperCase()) ?? null }]))
  }, [data])
}

/** Cómo se llama el cliente de la ficha abierta. */
export function useNombreDelCliente(cuenta: string | null, ficha: string | null) {
  return useQuery({ queryKey: ['conta', 'nombre-del-cliente', cuenta, ficha], enabled: !!cuenta && !!ficha, staleTime: 60_000, queryFn: () => leerNombre(cuenta!, ficha!) }).data ?? null
}

const CUANTOS = 8
/** «Buscar todo»: los clientes del despacho por su nombre o su NIF. Abre su ficha. */
export async function buscarClientes(cuenta: string, q: string): Promise<Resultado[]> {
  const t = paraIlike(q)
  const nif = q.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (t.length < 2) return []
  const o = [`name.ilike."*${t}*"`, ...(nif.length >= 3 ? [`tax_id.ilike."*${nif}*"`] : [])]
  const { data, error } = await tabla('conta_crm_cliente_estado').select('party_id, estado, party:party_id!inner(name, tax_id, archived_at)')
    .eq('account_id', cuenta).or(o.join(','), { referencedTable: 'party' }).limit(CUANTOS)
  if (error) throw new Error(mensaje('No se ha podido buscar en los clientes', error))
  return (data as unknown as { party_id: string; party: { name: string; tax_id: string | null; archived_at: string | null } }[]).map((f) => ({
    clave: `cliente:${f.party_id}`, tipo: 'cliente', titulo: f.party.name, apoyo: f.party.archived_at ? 'Su ficha · archivado' : 'Su ficha', cifra: f.party.tax_id ?? undefined,
    ruta: rutaConta(`crm/clientes/${encodeURIComponent(f.party_id)}`), apagado: !!f.party.archived_at,
  }))
}
