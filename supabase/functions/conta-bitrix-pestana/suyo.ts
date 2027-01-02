// supabase/functions/conta-bitrix-pestana/suyo.ts
//
// La forma de la respuesta de la pestaña: lo del cliente de la ficha abierta.
//
// «clientes» es una lista cerrada: una clave suya que no esté aquí NO sale. Quien
// añada algo a «clientes» tiene que decidir aquí de qué cliente es.
// Puro y sin red (tests/unit/modules/conta/gb/suyo.test.ts).

type Fila = Record<string, unknown>
const filas = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])
const objeto = (x: unknown): Fila => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Fila) : {})

/** La tarifa del despacho y sus ajustes (el cálculo lee el primero): no son de ningún cliente y salen enteros. */
const DEL_DESPACHO = ['servicios', 'niveles', 'paquetes', 'lineas_de_paquete', 'ajustes', 'crm'] as const

/** La respuesta de la lectura, recortada al cliente de la ficha (r.cliente). Sin cliente, no sale nada de Clientes. */
export function soloLoSuyo(r: Fila): Fila {
  const cliente = typeof r.cliente === 'string' ? r.cliente : ''
  const d = objeto(r.clientes)
  const suyas = (clave: string, campo: string) => (cliente ? filas(d[clave]).filter((f) => String(f[campo]) === cliente) : [])

  const lista = suyas('clientes', 'cliente_id')
  const asignaciones = suyas('asignaciones', 'cliente_id')
  // Un cargo compartido entre varias fichas sale solo con esta.
  const cargos = cliente
    ? filas(d.cargos).filter((c) => Array.isArray(c.clientes) && (c.clientes as unknown[]).map(String).includes(cliente)).map((c) => ({ ...c, clientes: [cliente] }))
    : []

  // Las empresas de la cuenta también son clientes del despacho: salen las que cobran y las de este cliente.
  const conEmpresa = new Set([
    ...filas(d.servicios).map((s) => String(s.company_id)),
    ...filas(d.cuotas_gc).map((c) => String(c.empresa_id)),
    ...lista.map((f) => String(f.empresa_id)),
    ...asignaciones.map((a) => String(a.empresa_id)),
  ])
  const empresas = filas(r.empresas).filter((e) => conEmpresa.has(String(e.id)))
  const deEsas = (l: unknown) => filas(l).filter((x) => conEmpresa.has(String(x.company_id)))

  // CLI30 · Las cuotas del motor de impagados y lo de antes de noviembre: por su ficha. Una empresa sin nada suyo no sale.
  const deEste = (l: unknown) => (cliente ? filas(l).filter((f) => String(f.party_id) === cliente) : [])
  const motor = filas(d.motor_bd).map((m) => ({ empresa_id: m.empresa_id, hoy: m.hoy, cuotas: deEste(m.cuotas), cobros_sin_cuota: deEste(m.cobros_sin_cuota) }))
    .filter((m) => m.cuotas.length || m.cobros_sin_cuota.length)

  const fiscal = objeto(d.fiscal)
  const clientes: Fila = {
    ...Object.fromEntries(DEL_DESPACHO.filter((k) => k in d).map((k) => [k, d[k]])),
    clientes: lista,
    asignaciones,
    cargos,
    precios: filas(d.precios).filter((p) => !p.cliente_id || String(p.cliente_id) === cliente),
    ...('motor_bd' in d ? { motor_bd: motor } : {}),
    ...('antes_de_noviembre' in d ? { antes_de_noviembre: deEste(d.antes_de_noviembre) } : {}),
    // Cifras de toda la cartera: la pestaña no las pinta.
    cuotas_gc: [],
    proximos: [],
    que_hacer: [],
    ...('fiscal' in d
      ? {
          fiscal: {
            empresas: deEsas(fiscal.empresas),
            retienen: filas(fiscal.retienen).filter((x) => String(x.party_id) === cliente),
            servicios_sin_retencion: fiscal.servicios_sin_retencion ?? [],
          },
        }
      : {}),
  }
  return { ...r, ...('empresas' in r ? { empresas } : {}), ...('clientes' in r ? { clientes } : {}) }
}
