// src/modules/conta/menu/ordenado/usePestanasClientes.ts
//
// «Ordenar Sumied», paso 1 · En qué cliente se está y cómo se pasa de uno a otro. El programa trabaja con UNA empresa elegida
// (empresa/contexto.ts): aquí se cuida de que sea siempre la del cliente que se ve.
//
//   · Al entrar en una ficha, se elige su empresa. Mientras no lo esté, el menú no enseña sus libros: llevarían a los de otro.
//   · Al entrar en lo del despacho que trabaja con la empresa propia (los cobros), se elige esa, y la pantalla espera: que
//     no llegue a leer los cobros con la empresa del último cliente.
//   · Solo al ENTRAR (una vez por navegación): después, si la pantalla elige otra para abrirla, no se la cambia.

import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { rutaAltaEmpresa, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { irse } from '@/modules/conta/diseno/plantillas/irse'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { normal, type Resultado } from '@/modules/conta/marco/nuevo/buscar'
import { INICIO, type Area, type Pantalla } from '../datosMenu'
import { buscarEnElMenu, dondeEstas } from '../modeloMenu'
import { abrirCliente, cerrarCliente, colorDe, coloresDe, colorLibre, esElMismo, useClientesAbiertos, type ClienteAbierto } from './clientesAbiertos'
import { useClientesDelDespacho, useColoresElegidos, useNombreDelCliente } from './datosClientes'
import type { ClienteDelMenu } from './Lado'
import { esUnDespacho, fichaDeLaDireccion, ordenarMenu, type AreaOrdenada } from './ordenar'

const clavePropia = (cuenta: string | null) => `sumied.propia.${cuenta ?? '-'}`
const leerPropia = (cuenta: string | null): string | null => { try { return localStorage.getItem(clavePropia(cuenta)) } catch { return null } }
const guardarPropia = (cuenta: string | null, id: string) => { try { localStorage.setItem(clavePropia(cuenta), id) } catch { /* sin almacén: la primera */ } }

/** La navegación que se está dejando: entre elegir la empresa y llegar a su pantalla no se apunta nada, que iría a la pestaña de otro. */
let dejando: string | null = null
/** La última navegación en la que ya se ha mirado qué empresa toca. */
let revisada: string | null = null
/** El alta es una ventana que se abre y se cierra: no es «por dónde iba» en el despacho (volver a ella atrapaba a quien cerraba la ventana). */
const esElAlta = (u: string | null): boolean => !!u && u.split('?')[0].replace(/\/$/, '') === rutaAltaEmpresa()
const oyentes = new Set<() => void>()
const oir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
const darPorRevisada = (key: string) => { revisada = key; oyentes.forEach((f) => f()) }

export function usePestanasClientes({ encendido, salen, sueltas, ctx, sabido, alDia, camino, pulsada }: {
  encendido: boolean; salen: readonly Area[]; sueltas: readonly Pantalla[]; ctx: Contexto
  /** Ya se sabe qué cuenta es. */
  sabido: boolean
  /** `ctx` es ya el de la empresa elegida, y no el de la anterior (una sociedad y un autónomo no llevan los mismos libros). */
  alDia: boolean
  camino: string; pulsada: string | null
}) {
  const { pathname, search, key } = useLocation()
  const navegar = useNavigate()
  const { accountId } = useCuentaConta()
  const { activa, empresas, inactivas, elegir } = useEmpresas()
  const despacho = encendido && sabido && esUnDespacho(ctx)
  const { abiertos, poner } = useClientesAbiertos(accountId)
  const del = useClientesDelDespacho(accountId, despacho)
  const elegidos = useColoresElegidos(accountId, despacho)
  const colores = useMemo(() => coloresDe(abiertos.clientes, elegidos), [abiertos.clientes, elegidos])
  const ficha = despacho ? fichaDeLaDireccion(camino) : null
  const suNombre = useNombreDelCliente(accountId, ficha)
  const existe = useCallback((id: string | null | undefined): id is string => !!id && (empresas.some((e) => e.id === id) || (inactivas ?? []).some((e) => e.id === id)), [empresas, inactivas])
  const propias = useMemo(() => del.propias.filter(existe), [del.propias, existe])

  // De quién es el menú del cliente: el de la ficha abierta; si no, el de la empresa elegida.
  const empresaDeLaFicha = ficha ? del.empresaDe.get(ficha) : undefined
  const suEmpresa = ficha ? (existe(empresaDeLaFicha) ? empresaDeLaFicha : null) : activa?.id ?? null
  const esPropia = !ficha && !!activa && propias.includes(activa.id)
  const suFicha = ficha ?? (despacho && activa && !esPropia ? del.fichaDe.get(activa.id) ?? null : null)
  const hayEmpresa = ficha ? alDia && suEmpresa !== null && suEmpresa === activa?.id : true
  const menu = useMemo(() => ordenarMenu(salen, sueltas, ctx, { ficha: despacho ? suFicha : null, hayEmpresa }), [salen, sueltas, ctx, despacho, suFicha, hayEmpresa])
  const areas = useMemo(() => [...menu.despacho, ...menu.cliente, ...menu.persona], [menu])
  const sitio = dondeEstas(areas, camino, search, pulsada, { zonas: menu.zonas, sueltas: [] })
  const area = sitio.area as AreaOrdenada | null
  const enSuEmpresa = encendido && !ficha && area?.de === 'empresa' && area.id !== 'ficha' || (encendido && sitio.pantalla?.id === INICIO.id)
  const enCliente = encendido && (!!ficha || enSuEmpresa)

  // Al entrar: la empresa que toca.
  const yaRevisada = useSyncExternalStore(oir, () => revisada, () => null) === key
  const conLaPropia = despacho && !ficha && area?.conLaPropia === true && !new URLSearchParams(search).has('empresa')
  const debeSer = ficha ? suEmpresa : conLaPropia && propias.length > 0 ? (propias.find((id) => id === activa?.id) ?? propias.find((id) => id === leerPropia(accountId)) ?? propias[0]) : null
  const porRevisar = despacho && !yaRevisada
  useLayoutEffect(() => {
    if (!porRevisar || !del.listo || !activa) return
    if (debeSer && debeSer !== activa.id) elegir(debeSer)
    darPorRevisada(key)
  }, [porRevisar, del.listo, activa, debeSer, elegir, key])
  const cambiandoDeEmpresa = porRevisar && conLaPropia && !!activa

  // La pestaña del cliente que se mira, y por dónde va.
  const quien = useMemo(() => {
    if (!despacho || !enCliente) return null
    if (ficha) return suNombre ? { ficha, empresa: suEmpresa, nombre: suNombre.nombre, nif: suNombre.nif } : null
    return activa ? { ficha: suFicha, empresa: activa.id, nombre: activa.nombre, nif: activa.nif } : null
  }, [despacho, enCliente, ficha, suNombre, suEmpresa, suFicha, activa])
  const url = `${pathname}${search}`
  const enElDespacho = despacho && !enCliente && area !== null && area.id !== 'miCuenta'
  useEffect(() => {
    if (dejando === key || !despacho || !del.listo) return
    if (quien) poner((a) => abrirCliente(a, { ...quien, url }))
    else if (enElDespacho && !esElAlta(url)) poner((a) => (a.despacho === url ? a : { ...a, despacho: url }))
  }, [despacho, del.listo, quien, enElDespacho, url, key, poner])
  useEffect(() => { if (esPropia && enSuEmpresa && activa) guardarPropia(accountId, activa.id) }, [esPropia, enSuEmpresa, activa, accountId])

  const actual = enCliente ? abiertos.clientes.find((c) => (quien ? esElMismo(c, quien) : ficha ? c.ficha === ficha : c.url === url)) ?? null : null
  const irA = (empresa: string | null, a: string) => {
    dejando = key
    if (existe(empresa) && empresa !== activa?.id) elegir(empresa)
    navegar(a)
  }
  const irAlDespacho = () => irse(() => irA(null, (esElAlta(abiertos.despacho) ? null : abiertos.despacho) ?? rutaConta(menu.despacho[0]?.tarjetas[0].pantallas[0].ruta ?? 'crm/clientes')))
  const ir = (c: ClienteAbierto) => { if (c !== actual) irse(() => irA(c.empresa, c.url)) }
  const cerrar = (c: ClienteAbierto) => {
    if (c !== actual) { poner((a) => cerrarCliente(a, c)); return }
    irse(() => {
      const i = abiertos.clientes.indexOf(c)
      const otro = abiertos.clientes[i + 1] ?? abiertos.clientes[i - 1]
      irA(otro?.empresa ?? null, otro?.url ?? (esElAlta(abiertos.despacho) ? null : abiertos.despacho) ?? rutaConta('crm/clientes'))
      poner((a) => cerrarCliente(a, c))
    })
  }
  const abrirEmpresa = (id: string) => irA(id, abiertos.clientes.find((c) => c.empresa === id)?.url ?? rutaConta(INICIO.ruta))
  /** «Nuestra contabilidad»: la última usada. false: no se sabe cuál es. */
  const irALaPropia = (): boolean => {
    const id = propias.find((x) => x === leerPropia(accountId)) ?? propias[0]
    if (!id) return false
    irse(() => abrirEmpresa(id))
    return true
  }
  // Otra empresa, elegida en la ventana (Ctrl E): mirando libros, se queda en la misma pantalla; si no, va a ese cliente.
  const alElegirEmpresa = (id: string) => {
    if (!despacho || (enCliente && !ficha)) return
    const suya = propias.includes(id) ? null : del.fichaDe.get(id)
    irA(id, abiertos.clientes.find((c) => c.empresa === id)?.url ?? rutaConta(suya ? `crm/clientes/${encodeURIComponent(suya)}` : INICIO.ruta))
  }

  const nombre = actual?.nombre ?? quien?.nombre ?? null
  const cliente: ClienteDelMenu | null = despacho && enCliente
    ? { nombre: nombre ?? 'Abriendo el cliente…', nif: actual?.nif ?? quien?.nif ?? null, color: actual ? colores[abiertos.clientes.indexOf(actual)] : (quien?.empresa && elegidos.get(quien.empresa)?.color) || colorDe(colorLibre(nombre ?? '', abiertos.clientes)), propia: esPropia, sinEmpresa: !!ficha && del.listo && !suEmpresa, enOtraCuenta: !!empresaDeLaFicha && !suEmpresa }
    : null
  const laOtra = esPropia && propias.length > 1 ? propias[(propias.indexOf(activa!.id) + 1) % propias.length] : null
  const nombreActiva = activa?.nombre ?? ''

  const { despacho: delDespacho, cliente: delCliente, persona } = menu
  const buscar = useCallback((q: string): Resultado[] => {
    // Lo del cliente dice de quién es: desde el despacho, lleva a la última empresa abierta.
    const conNombre = despacho ? delCliente.map((a) => ({ ...a, nombre: `${nombreActiva} › ${a.nombre}` })) : delCliente
    const n = normal(q).trim()
    const nexo: Resultado[] = despacho && n.length > 2 && 'nexo'.startsWith(n)
      ? [{ clave: 'menu:nexo', tipo: 'opcion', titulo: 'Nexo', apoyo: 'Ahora está repartido: los clientes, en Clientes; WhatsApp y el chat, en Mensajes; las tareas y los embudos, en Tareas', ruta: rutaConta('crm') }] : []
    return [...nexo, ...buscarEnElMenu(q, [...delDespacho, ...conNombre, ...persona], rutaConta, [])]
  }, [despacho, delDespacho, delCliente, persona, nombreActiva])

  return {
    despacho, areas, sitio, ficha, enSuEmpresa, cliente, cambiandoDeEmpresa, buscar, irALaPropia, alElegirEmpresa,
    lado: !sabido ? [] : despacho && !enCliente ? delDespacho : delCliente,
    otraPropia: laOtra ? { nombre: empresas.find((e) => e.id === laOtra)?.nombre ?? 'la otra', ir: () => { irse(() => abrirEmpresa(laOtra)) } } : null,
    /** La empresa, arriba: la del cliente, la del despacho en lo suyo, y siempre en una cuenta sin clientes. En la ficha, solo el nombre. */
    conEmpresaArriba: !encendido || !despacho || enSuEmpresa || conLaPropia,
    fichaArriba: !!ficha,
    pestanas: { clientes: abiertos.clientes, colores, actual, enElDespacho: !enCliente, irAlDespacho, ir, cerrar, abrirOtro: rutaConta('crm/clientes') },
  }
}
