// src/modules/conta/crm/embudos/EmbudosPage.tsx
//
// EMB1 · «Embudos», en /conta/crm/embudos (maqueta «Tareas y embudos», aprobada por Julio el 23/12): todos los embudos en una
// pantalla, uno por pestaña, con lo que sigue vivo y lo que está parado.
//   · CLIENTES NUEVOS (EMB2): el embudo de ventas, con sus cuatro vistas y su ficha a pantalla completa (carpeta clientes/).
//   · LOS PROPIOS (EMB3): cada embudo creado en el despacho, con su pestaña y lo mismo que Clientes nuevos. Un administrador los
//     crea y les pone pasos, datos obligatorios y automatizaciones (EditorEmbudo).
//   · CONSTITUCIONES (CIR1): se arrastran o se pasan con un botón, con «Deshacer». Pasar con algo sin marcar avisa y no bloquea.
//   · COBROS (C7a): una tarjeta por nota de cargo, que mueve la base con lo que pasa en el banco. Aquí no se arrastra: se mira,
//     se cambia quién la lleva y se va a Revisar el cobro. Sus ajustes y la cobranza de fin de mes, en «Ajustes».
//   · Al pulsar una tarjeta se abre AL LADO (PanelEmbudo). Tablero o lista. Buscar, solo paradas, persona y orden.
//   · Cada tarjeta dice su próxima tarea: en rojo si va tarde, y si una constitución no tiene ninguna, también.
//   · ?editar=nuevo o el embudo que se cambia; ?de= el embudo de clientes elegido; ?embudo= la pestaña; ?ficha= la tarjeta abierta (sin ?embudo= se busca de cuál es); ?empresa=, ?mes= y ?ajustes=1, de Cobros.
// Atajos: / buscar, Esc cerrar. Todo cambio dice en pantalla lo que ha pasado (regla 8).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, ClipboardList, FileText, Building2, Columns3, Euro, List, MessagesSquare, Plus, Search, Send, Settings } from 'lucide-react'
import { rutaCobroGestoria, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import * as canal from '@/modules/conta/crm/canal'
import { archivarFicha, moverFicha } from '@/modules/conta/crm/api'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { Cabecera, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import MenuCelda, { type MenuAbierto } from '@/modules/conta/crm/tareas/MenuCelda'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { useTostada } from '@/modules/conta/crm/tareas/useTostada'
import * as cons from '@/modules/conta/crm/constituciones/api'
import { conPunto, nombreDe as nombreSociedad, PASO_NUEVO, type Constitucion } from '@/modules/conta/crm/constituciones/modelo'
import NuevaConstitucion from '@/modules/conta/crm/constituciones/NuevaConstitucion'
import DatosConstitucion from '@/modules/conta/crm/constituciones/DatosConstitucion'
import AjustesCobros from '@/modules/conta/crm/cobros/AjustesCobros'
import { euros, nombreMes } from '@/modules/conta/crm/cobros/modelo'
import TableroEmbudo from './TableroEmbudo'
import ListaEmbudo from './ListaEmbudo'
import PanelEmbudo, { type Hacer } from './PanelEmbudo'
import { claveFichas, useCobros, useConstituciones } from './useTableros'
import ClientesNuevos from './clientes/ClientesNuevos'
import FichaCliente from './clientes/FichaCliente'
import NuevoCliente from './clientes/NuevoCliente'
import EditorEmbudo from './clientes/EditorEmbudo'
import ChatWeb from './clientes/ChatWeb'
import Formularios from './clientes/Formularios'
import Plantillas from './clientes/Plantillas'
import Citas from './clientes/Citas'
import Envios from './clientes/Envios'
import PedirDatos, { type Pregunta } from './clientes/PedirDatos'
import { crear as crearCliente, guardar as guardarCliente, type Cambios } from './clientes/api'
import { cifrasDe, esPropio, todosClientes, type Prospecto, type TarjetaCliente } from './clientes/modelo'
import { fraseFalta, loQueFalta, MOTIVO, pideMotivo } from './clientes/pide'
import { aTodas } from './clientes/varias'
import { claveClientes, useClientes } from './clientes/useClientes'
import type { Escribir } from './clientes/piezas'
import { cuenta as cuentaDe, EMBUDOS, enLista, esEmbudo, esOrden, filtrando, filtrar, fraseDeMover, NADIE, ordenar, ORDENES, SIN_FILTRO, todas, type ClaveEmbudo, type FiltroEmbudo, type Orden, type PasoEmbudo, type TarjetaEmbudo } from './modelo'
import type { AbrirPersona } from './piezas'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import './embudos.css'
import './clientes/clientes.css'

type Forma = 'tablero' | 'lista'
const CLAVE_EMBUDO = 'sumied.embudos.cual'
const CLAVE_FUENTE = 'sumied.embudos.clientes.de'
const CLAVE_PROPIO = 'sumied.embudos.propio'
const CLAVE_FORMA = 'sumied.embudos.forma'
const CLAVE_ORDEN = 'sumied.embudos.orden'
const leer = (clave: string) => { try { return window.localStorage.getItem(clave) } catch { return null } }
const recordar = (clave: string, valor: string) => { try { window.localStorage.setItem(clave, valor) } catch { /* sin almacén: solo se pierde el recuerdo */ } }
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function EmbudosPage() {
  const { accountId: cuenta, userId: yo, esAdmin } = useCuentaConta()
  if (!cuenta) return <p style={{ padding: 24 }}>Cargando la cuenta…</p>
  return <Embudos key={cuenta} cuenta={cuenta} yo={yo ?? null} esAdmin={esAdmin} />
}

function Embudos({ cuenta, yo, esAdmin }: { cuenta: string; yo: string | null; esAdmin: boolean }) {
  const qc = useQueryClient()
  const navegar = useNavigate()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const [forma, setForma] = useState<Forma>(() => (leer(CLAVE_FORMA) === 'lista' ? 'lista' : 'tablero'))
  const [ordenElegido, setOrden] = useState<Orden>(() => { const o = leer(CLAVE_ORDEN); return esOrden(o) ? o : 'urgente' })
  const [filtro, setFiltro] = useState<FiltroEmbudo>(SIN_FILTRO)
  const [creando, setCreando] = useState(false)
  const [pregunta, setPregunta] = useState<(Pregunta & { alAcabar?: () => void }) | null>(null)
  const [quitando, setQuitando] = useState<string | null>(null)
  const [paraEnvio, setParaEnvio] = useState<string[] | null>(null)
  const [menu, setMenu] = useState<MenuAbierto | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const { tostada, decir, callar } = useTostada()
  const buscar = useRef<HTMLInputElement>(null)

  const [recordado] = useState(() => leer(CLAVE_EMBUDO))
  const pedido = params.get('embudo')
  const cual: ClaveEmbudo = esEmbudo(pedido) ? pedido : esEmbudo(recordado) ? recordado : 'clientes'
  const esCobros = cual === 'cobros'
  const esClientes = cual === 'clientes'
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa ?? empresas[0] ?? null
  const fichaPedida = params.get('ficha')
  const ajustes = esCobros && params.get('ajustes') === '1'

  const poner = useCallback((cambios: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    return n
  }, { replace: true }), [setParams])

  const C = useConstituciones(cuenta)
  const K = useCobros(cuenta, empresa?.id ?? null, params.get('mes'))
  // Sin decir embudo se vuelve al último; «Clientes nuevos» a secas es siempre el de ventas (o el de Bitrix24 elegido).
  const [fuenteRecordada] = useState(() => leer(CLAVE_FUENTE))
  const [propioRecordado] = useState(() => leer(CLAVE_PROPIO))
  const [todosCerrados, setTodosCerrados] = useState(false)
  const [escribir, setEscribir] = useState<Escribir>('nota')
  const N = useClientes(cuenta, { embudo: params.get('de') ?? ((!esEmbudo(pedido) && propioRecordado) || fuenteRecordada), ficha: esClientes && esEmbudo(pedido) ? params.get('ficha') : null, todos: todosCerrados, delante: esClientes })
  const T = esCobros ? K : C
  const propio = N.fuente && esPropio(N.fuente) ? N.fuente : null
  const propios = N.fuentes.filter(esPropio)
  const deVentas = N.fuentes.find((f) => !esPropio(f) && f.id === fuenteRecordada) ?? N.fuentes.find((f) => !esPropio(f)) ?? null
  const nombreEmbudo = esClientes && propio ? propio.nombre : EMBUDOS.find((e) => e.clave === cual)!.nombre
  const cifraDe = (id: string | undefined) => (id === N.fuente?.id || !id ? cuentaDe(N.cols.map((c) => ({ ...c, total: null }))) : cifrasDe(N.resumen, id, N.resumenAt))
  const cifras = { clientes: cifraDe(propio ? deVentas?.id : N.fuente?.id), constituciones: cuentaDe(C.cols), cobros: cuentaDe(K.cols) }
  // Un embudo de Sumied con el que crear otros: sus fichas son del mismo tipo.
  const deSumied = N.fuentes.find((f) => !f.deBitrix) ?? null
  const editar = esAdmin && deSumied ? params.get('editar') : null
  const aEditar = editar && editar !== 'nuevo' ? N.fuentes.find((f) => f.id === editar && !f.deBitrix) ?? null : null
  const editando = editar === 'nuevo' || !!aEditar
  // EMB8 · Los formularios: la lista o el que se edita. Como el editor de un embudo, a pantalla completa.
  const formularios = deSumied && !editando ? params.get('formularios') : null
  // EMB9 · Las plantillas de documento, igual.
  const plantillas = deSumied && !editando && !formularios ? params.get('plantillas') : null
  // EMB10 y EMB11 · Los envíos (solo un administrador) y las citas, igual.
  const envios = esAdmin && deSumied && !editando && !formularios && !plantillas ? params.get('envios') : null
  const citas = deSumied && !editando && !formularios && !plantillas && !envios ? params.get('citas') : null
  // CHW1 · El chat de la web: verlo, prepararlo o cambiarlo.
  const chatWeb = deSumied && !editando && !formularios && !plantillas && !envios && !citas ? params.get('chatweb') : null
  const otrosPasos = (menos: string | undefined) => (N.resumen?.pasos ?? []).filter((p) => p.embudo_id !== menos && !p.cierre)
    .flatMap((p) => { const f = N.fuentes.find((x) => x.id === p.embudo_id); return f ? [{ p, f }] : [] })

  // Un aviso trae la tarjeta y no de qué embudo es: se mira, y si no es de ninguno de estos, a la pantalla de fichas.
  const sinEmbudo = !!fichaPedida && !esEmbudo(pedido)
  const dondeQ = useQuery({ queryKey: ['crm', cuenta, 'donde-esta', fichaPedida], queryFn: () => cons.dondeEsta(cuenta, fichaPedida!), enabled: sinEmbudo, staleTime: 60_000 })
  useEffect(() => {
    if (!sinEmbudo || !dondeQ.isSuccess || !N.fuentesListas) return
    const d = dondeQ.data
    if (d?.embudo === 'constitucion_circe') poner({ embudo: 'constituciones' })
    else if (d?.embudo === 'cobros') poner({ embudo: 'cobros', empresa: d.empresa })
    else if (d?.embudoId && N.fuentes.some((f) => f.id === d.embudoId)) poner({ embudo: 'clientes', de: d.embudoId })
    // REN3 · Las rentas tienen su mesa, fuera del CRM.
    else navegar(`${rutaConta(d?.embudo === 'renta' ? 'renta/declaraciones' : 'crm')}?ficha=${fichaPedida}`, { replace: true })
  }, [sinEmbudo, dondeQ.isSuccess, dondeQ.data, fichaPedida, navegar, poner, N.fuentesListas, N.fuentes])

  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000 })
  const personas = useMemo(() => personasQ.data ?? [], [personasQ.data])
  const nombreDe = useCallback((u: string | null) => (u ? personas.find((p) => p.user_id === u)?.nombre ?? 'Otra persona' : 'Nadie'), [personas])

  // Las constituciones no tienen importe: si se eligió en Cobros, aquí manda lo urgente.
  const orden: Orden = !esCobros && ordenElegido === 'importe' ? 'urgente' : ordenElegido
  const vistas = useMemo(() => ordenar(filtrar(T.cols, filtro), orden), [T.cols, filtro, orden])
  const filas = useMemo(() => enLista(vistas, orden), [vistas, orden])
  const pasos = T.cols.map((c) => c.paso)
  const enPaso = useMemo(() => { const m = new Map<string, number>(); for (const f of N.resumen?.fichas ?? []) if (f.paso_id) m.set(f.paso_id, (m.get(f.paso_id) ?? 0) + 1); return m }, [N.resumen])
  const abierta = fichaPedida && !sinEmbudo && !esClientes ? todas(T.cols).find((t) => t.id === fichaPedida) ?? null : null
  const constitucion = !esCobros && abierta ? C.fichas.find((f) => f.id === abierta.id) ?? null : null
  const nota = esCobros && abierta ? K.notas.find((n) => n.id === abierta.id) ?? null : null
  const cliente = esClientes && fichaPedida && !sinEmbudo ? todosClientes(N.cols).find((t) => t.id === fichaPedida) ?? null : null
  const hay = !esClientes && todas(T.cols).length > 0
  const { cerrar, alternar } = { cerrar: () => poner({ ficha: null }), alternar: (id: string) => poner({ embudo: cual, ficha: fichaPedida === id ? null : id }) }

  // Primero se corta lo que se esté leyendo: react-query no repite una primera lectura a medias (visto en Tareas).
  const releer = useCallback(async () => {
    const claves = [[...claveClientes(cuenta)], ['crm', cuenta, 'constituciones'], ['crm', cuenta, 'cobros'], ['crm', 'tareas'], ['crm', 'ficha']]
    await Promise.all(claves.map((queryKey) => qc.cancelQueries({ queryKey })))
    await Promise.all(claves.map((queryKey) => qc.invalidateQueries({ queryKey })))
  }, [qc, cuenta])

  /** Hace algo y lo dice: su frase, o la frase y cómo deshacerlo. Si falla, el porqué. Al acabar, vuelve a leer. */
  const hacer = useCallback<Hacer>(async (f) => {
    const fallo = (e: unknown) => decir(false, mensaje(e))
    setOcupado(true)
    try {
      const r = await f()
      if (typeof r === 'string') decir(true, r)
      else if (r) decir(true, r.texto, () => void r.deshacer().then((t) => decir(true, t), fallo).then(releer))
      return true
    } catch (e) { fallo(e); return false } finally {
      await releer()
      setOcupado(false)
    }
  }, [decir, releer])

  /** Cambia una constitución en pantalla antes de que conteste la base; si falla, al volver a leer queda como estaba. */
  const alMomento = async (id: string, cambios: Partial<Constitucion>) => {
    const queryKey = claveFichas(cuenta, C.circe?.id)
    await qc.cancelQueries({ queryKey })
    qc.setQueryData<Constitucion[]>(queryKey, (l) => l?.map((x) => (x.id === id ? { ...x, ...cambios } : x)))
  }
  const clienteAlMomento = async (id: string, cambios: Partial<Prospecto>) => {
    const queryKey = [...claveClientes(cuenta), 'fichas']
    await qc.cancelQueries({ queryKey })
    qc.setQueriesData<Prospecto[]>({ queryKey }, (l) => l?.map((x) => (x.id === id ? { ...x, ...cambios } : x)))
  }
  const mover = (t: TarjetaEmbudo, a: PasoEmbudo) => {
    if (ocupado) return
    void hacer(async () => {
      await alMomento(t.id, { paso_id: a.id, paso_desde: new Date().toISOString() })
      await moverFicha(cuenta, t.id, a.id, a.nombre)
      return {
        texto: fraseDeMover(t, a),
        deshacer: async () => { await cons.devolverAlPaso(t.id, t.paso.id, t.pasoDesde); return `${t.nombre} vuelve a «${t.paso.nombre}».` },
      }
    })
  }
  // EMB3 · Los clientes: antes de mover se pide lo que falta. Con varios solo se pregunta el motivo; a quien le falte otra cosa, se dice.
  const moverYa = (ts: TarjetaCliente[], a: PasoEmbudo, cambiosDe: ((t: TarjetaCliente) => Cambios) | null, alAcabar?: () => void) => {
    const otro = N.pasos.some((p) => p.id === a.id) ? null : N.fuentes.find((f) => f.id === N.resumen?.pasos.find((p) => p.id === a.id)?.embudo_id) ?? null
    const aqui = N.fuente?.id ?? null, seguirla = !!otro && !!cliente
    const uno = ts.length === 1 ? ts[0] : null
    const avisos = uno ? loQueFalta({ ...uno.ficha, ...cambiosDe?.(uno) }, N.pasos, uno.paso, a, N.campos).avisos : []
    void hacer(async () => {
      const r = await aTodas(ts, async (t) => {
        const c = cambiosDe?.(t)
        if (c && Object.keys(c).length) await guardarCliente(t.ficha, c)
        if (!otro) await clienteAlMomento(t.id, { ...c, paso_id: a.id, paso_desde: new Date().toISOString() })
        await moverFicha(cuenta, t.id, a.id, a.nombre)
      })
      if (seguirla) poner({ embudo: 'clientes', de: otro.id })
      const donde = otro ? `«${a.nombre}», de ${otro.nombre}` : `«${a.nombre}»`
      const texto = r.bien.length > 1 ? `${r.bien.length} están ahora en ${donde}.${r.resto}`
        : uno && !otro ? `${fraseDeMover(uno, a)}${avisos.length ? ` Recuerda: ${fraseFalta(avisos, N.campos)}.` : ''}` : `${r.bien[0].nombre} está ahora en ${donde}.${r.resto}`
      return { texto, deshacer: async () => {
        const d = await aTodas(r.bien, (t) => cons.devolverAlPaso(t.id, t.paso.id, t.pasoDesde))
        if (seguirla) poner({ embudo: 'clientes', de: aqui })
        return `${d.bien.length === 1 ? `${d.bien[0].nombre} vuelve a «${d.bien[0].paso.nombre}».` : `${d.bien.length} vuelven a donde estaban.`}${d.resto}`
      } }
    }).then((ok) => { if (ok) { setPregunta(null); alAcabar?.() } })
  }
  const moverClientes = (todosEllos: TarjetaCliente[], a: PasoEmbudo, alAcabar?: () => void) => {
    const ts = todosEllos.filter((t) => t.paso.id !== a.id)
    if (ocupado) return
    if (!ts.length) { decir(true, `Ya ${todosEllos.length === 1 ? 'estaba' : 'estaban'} en «${a.nombre}».`); return }
    const falta = ts.length === 1 ? loQueFalta(ts[0].ficha, N.pasos, ts[0].paso, a, N.campos) : { obligatorios: [], avisos: [] }
    const obligatorios = pideMotivo(a) ? [...falta.obligatorios.filter((c) => c !== MOTIVO), MOTIVO] : falta.obligatorios
    if (obligatorios.length) setPregunta({ tarjetas: ts, a, obligatorios, avisos: falta.avisos.filter((c) => c !== MOTIVO), alAcabar })
    else moverYa(ts, a, null, alAcabar)
  }
  /** «Pasar a…»: los pasos de aquí y los abiertos de los demás embudos de Sumied. */
  const menuPasos = (ts: TarjetaCliente[], ancla: HTMLElement, alAcabar?: () => void, soloOtros = false) => {
    const aqui = soloOtros ? [] : N.pasos.filter((p) => ts.length > 1 || p.id !== ts[0]?.paso.id)
    const fuera = otrosPasos(N.fuente?.id)
    setMenu({
      ancla, titulo: soloOtros ? 'Pasar a otro embudo' : 'Pasar a', alElegir: (id) => { const a = aqui.find((p) => p.id === id) ?? fuera.find((x) => x.p.id === id)?.p; if (a) moverClientes(ts, a, alAcabar) },
      opciones: [...aqui.map((p) => ({ clave: p.id, nombre: p.nombre })), ...fuera.map(({ p, f }) => ({ clave: p.id, nombre: `${f.nombre}: ${p.nombre}` }))],
    })
  }
  const marcar = (c: Constitucion) => (clave: string, hecho: boolean) => void hacer(async () => {
    const datos = conPunto(c.datos, clave, hecho)
    await alMomento(c.id, { datos })
    await cons.guardar(c, { datos })
  })
  const elegirPersona = (ts: TarjetaEmbudo[], ancla: HTMLElement, alAcabar?: () => void) => {
    const t = ts[0]
    const opcion = (u: string, nombre: string) => ({ clave: u, nombre, nodo: <CaraDeUsuario userId={u} nombre={nombreDe(u)} tam={22} /> })
    const elegir = (u: string | null) => {
      if (ts.length > 1) {
        void hacer(async () => {
          const r = await aTodas(ts, (x) => cons.ponerResponsable(x.id, u))
          return {
            texto: `${r.bien.length === 1 ? r.bien[0].nombre : r.bien.length}: ${!u ? 'sin responsable' : u === yo ? 'ahora los llevas tú' : `ahora los lleva ${nombreDe(u)}`}.${r.resto}`,
            deshacer: async () => { const d = await aTodas(r.bien, (x) => cons.ponerResponsable(x.id, x.responsableId)); return `${d.bien.length === 1 ? 'Uno vuelve' : `${d.bien.length} vuelven`} con quien estaba.${d.resto}` },
          }
        }).then((ok) => { if (ok) alAcabar?.() })
        return
      }
      if (u === t.responsableId) return
      const lo = esClientes ? 'lo' : 'la'
      const frase = (x: string | null) => (!x ? `${t.nombre}: sin responsable.` : x === yo ? `${t.nombre}: ahora ${lo} llevas tú.` : `${t.nombre}: ahora ${lo} lleva ${nombreDe(x)}.`)
      void hacer(async () => {
        await cons.ponerResponsable(t.id, u)
        return { texto: frase(u), deshacer: async () => { await cons.ponerResponsable(t.id, t.responsableId); return frase(t.responsableId) } }
      }).then((ok) => { if (ok) alAcabar?.() })
    }
    setMenu({
      ancla, titulo: 'Persona', alElegir: (u) => elegir(u === NADIE ? null : u),
      opciones: [...(yo ? [opcion(yo, 'Yo')] : []), ...personas.filter((p) => p.user_id !== yo).map((p) => opcion(p.user_id, p.nombre)),
        { clave: NADIE, nombre: 'Nadie', nodo: <span className="tl-nadie" aria-hidden>?</span> }],
    })
  }

  const abrirPersona: AbrirPersona = (t, ancla) => elegirPersona([t], ancla)

  // Las que siguen vivas en el embudo de la vía tradicional (el de Bitrix24) y el paso de aquí que les toca.
  const deAntes = C.deAntes.flatMap((f) => {
    const nuevo = PASO_NUEVO[C.anterior?.pasos.find((s) => s.id === f.paso_id)?.clave ?? '']
    const paso = C.circe?.pasos.find((s) => s.clave === nuevo)
    return paso ? [{ f, paso }] : []
  })

  /** Una pestaña: su embudo y, si es uno propio, cuál. */
  const elegirEmbudo = (e: ClaveEmbudo, suyo: string | null = null) => {
    recordar(CLAVE_EMBUDO, e); recordar(CLAVE_PROPIO, suyo ?? ''); setFiltro(SIN_FILTRO); setCreando(false)
    poner({ embudo: e, de: e === 'clientes' ? suyo ?? deVentas?.id ?? null : null, ficha: null, ajustes: null, editar: null, formularios: null, plantillas: null, envios: null, citas: null, chatweb: null })
  }
  const elegirForma = (f: Forma) => { setForma(f); recordar(CLAVE_FORMA, f) }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)
      if (menu || creando || document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'Escape') { if (escribiendo) t!.blur(); else if (fichaPedida) poner({ ficha: null }); return }
      if (e.key === '/' && !escribiendo && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); buscar.current?.focus() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [menu, creando, fichaPedida, poner])

  /** Abre un cliente a pantalla completa, con la caja de escribir ya en lo que se ha pulsado. */
  const abrirCliente = (id: string, que: Escribir = 'nota') => { setEscribir(que); poner({ embudo: 'clientes', de: N.fuente?.id ?? null, ficha: id }) }
  const crearNuevo = async (n: Parameters<typeof crearCliente>[1]): Promise<string | null> => {
    try {
      const id = await crearCliente(cuenta, n, N.fuente?.clave)
      setCreando(false)
      decir(true, `${n.titulo} está en «${N.pasos[0]?.nombre ?? 'el primer paso'}».`)
      await releer()
      abrirCliente(id, 'tarea')
      return null
    } catch (e) { return mensaje(e) }
  }

  const paradas = cifras[cual].paradas
  const vacio = esClientes || T.cargando || T.error || hay ? null
    : !esCobros ? (C.sinTablero ? (
      <Vacio icono={Building2} titulo="El tablero de constituciones aún no está puesto">
        {esAdmin ? 'Crea sus ocho pasos, con los días máximos de cada uno. No cambia nada de lo que ya hay en Nexo.' : 'Lo pone un administrador del despacho.'}
        {esAdmin && <button type="button" className="tar-boton principal" disabled={ocupado}
          onClick={() => void hacer(async () => { await cons.crearTablero(cuenta); return 'Tablero puesto, con ocho pasos. Ya puedes abrir la primera constitución.' })}>{ocupado ? 'Poniendo…' : 'Poner el tablero'}</button>}
      </Vacio>
    ) : (
      <Vacio icono={Building2} titulo="Ninguna constitución abierta">
        De los primeros datos a la entrega, en ocho pasos.<button type="button" className="tar-boton principal" onClick={() => setCreando(true)}>Abrir la primera</button>
      </Vacio>
    )) : K.ajuste && !K.ajuste.encendido ? (
      <Vacio icono={Euro} titulo="El embudo de Cobros está apagado para esta empresa">
        Al encenderlo entran sus notas de cargo y cada una se mueve sola: por cargar, cargada, cobrada o devuelta, avisos y suspensión.
        {!ajustes && <button type="button" className="tar-boton" onClick={() => poner({ embudo: cual, ajustes: '1' })}>{K.ajuste.puede_cambiar ? 'Encenderlo en Ajustes' : 'Ver los ajustes'}</button>}
      </Vacio>
    ) : <Vacio icono={Euro} titulo="Aún no hay notas de cargo">Salen aquí en cuanto se emiten en Revisar el cobro.</Vacio>

  return (
    <MarcoCrm actual="embudos" cifras={{ embudos: propios.reduce((s, f) => s + cifraDe(f.id).paradas, 0) + cifras.clientes.paradas + cifras.constituciones.paradas + cifras.cobros.paradas }}>
      {editando ? (
        <div className="tar emb">
          <EditorEmbudo key={editar!} cuenta={cuenta} fuente={aEditar} objetoId={deSumied!.objetoId} personas={personas} hacer={hacer} ocupado={ocupado}
            enPaso={enPaso} otros={otrosPasos(aEditar?.id).map(({ p, f }) => ({ ref: p.id, nombre: `${f.nombre}: ${p.nombre}` }))}
            alVolver={() => poner({ editar: null })} alGuardar={(id) => { const suyo = id && id !== deVentas?.id ? id : null; elegirEmbudo('clientes', suyo) }} />
        </div>
      ) : formularios ? (
        <div className="tar emb">
          <Formularios cuenta={cuenta} objetoId={deSumied!.objetoId} esAdmin={esAdmin} personas={personas} cual={formularios} abrir={(f) => poner({ formularios: f })} hacer={hacer} ocupado={ocupado}
            pasos={otrosPasos(undefined).map(({ p, f }) => ({ id: p.id, embudo_id: f.id, nombre: p.nombre, embudo: f.nombre }))} />
        </div>
      ) : plantillas ? (
        <div className="tar emb"><Plantillas cuenta={cuenta} objetoId={deSumied!.objetoId} esAdmin={esAdmin} cual={plantillas} abrir={(x) => poner({ plantillas: x })} hacer={hacer} ocupado={ocupado} /></div>
      ) : envios ? (
        <div className="tar emb"><Envios cuenta={cuenta} personas={personas} elegidos={paraEnvio} cual={envios} abrir={(x) => { if (x !== 'nuevo') setParaEnvio(null); poner({ envios: x }) }} hacer={hacer} ocupado={ocupado}
          pasos={(N.resumen?.pasos ?? []).flatMap((s) => { const f = N.fuentes.find((x) => x.id === s.embudo_id && !x.deBitrix); return f ? [{ id: s.id, embudo_id: f.id, nombre: s.nombre, embudo: f.nombre, cierre: !!s.cierre }] : [] })} /></div>
      ) : citas ? (
        <div className="tar emb"><Citas cuenta={cuenta} esAdmin={esAdmin} yo={yo} personas={personas} cual={citas} abrir={(x) => poner({ citas: x })} hacer={hacer} ocupado={ocupado} abrirFicha={(id) => poner({ citas: null, embudo: null, de: null, ficha: id })}
          pasos={otrosPasos(undefined).map(({ p, f }) => ({ id: p.id, embudo_id: f.id, nombre: p.nombre, embudo: f.nombre }))} /></div>
      ) : chatWeb ? (
        <div className="tar emb"><ChatWeb cuenta={cuenta} esAdmin={esAdmin} personas={personas} cual={chatWeb} abrir={(x) => poner({ chatweb: x })} hacer={hacer} ocupado={ocupado}
          pasos={otrosPasos(undefined).map(({ p, f }) => ({ id: p.id, embudo_id: f.id, nombre: p.nombre, embudo: f.nombre }))} /></div>
      ) : cliente && N.fuente ? (
        <div className="tar emb">
          <FichaCliente key={cliente.id} cuenta={cuenta} t={cliente} cols={N.cols} campos={N.campos} fuente={N.fuente} yo={yo} personas={personas} nombreDe={nombreDe} ocupado={ocupado} hacer={hacer} decir={decir}
            escribir={escribir} ponerEscribir={setEscribir} alMover={N.fuente.deBitrix ? null : (t, a) => moverClientes([t], a)} abrirPersona={N.fuente.deBitrix ? null : abrirPersona} alVolver={cerrar} aPlantillas={() => poner({ plantillas: 'lista', ficha: null })}
            embudo={nombreEmbudo} alCambiarEmbudo={N.fuente.deBitrix || !otrosPasos(N.fuente.id).length ? null : (ancla) => menuPasos([cliente], ancla, undefined, true)} />
        </div>
      ) : (
      <div className="tar3 emb" data-lado={!!abierta}>
        <div className="tar3-principal">
          <Cabecera titulo="Embudos" derecha={esClientes ? (
            N.fuente && !N.fuente.deBitrix && <>
              <button type="button" className="tar-boton" onClick={() => poner({ citas: 'semana', ficha: null })}><CalendarClock size={14} aria-hidden />Citas</button>
              {esAdmin && <button type="button" className="tar-boton" onClick={() => poner({ envios: 'lista', ficha: null })}><Send size={14} aria-hidden />Envíos</button>}
              <button type="button" className="tar-boton" onClick={() => poner({ formularios: 'lista', ficha: null })}><ClipboardList size={14} aria-hidden />Formularios</button>
              <button type="button" className="tar-boton" onClick={() => poner({ chatweb: 'ver', ficha: null })}><MessagesSquare size={14} aria-hidden />Chat web</button>
              <button type="button" className="tar-boton" onClick={() => poner({ plantillas: 'lista', ficha: null })}><FileText size={14} aria-hidden />Plantillas</button>
              {esAdmin && <button type="button" className="tar-boton" onClick={() => poner({ editar: N.fuente!.id, ficha: null })}><Settings size={14} aria-hidden />Pasos y automatizaciones</button>}
              {/* Sin los pasos leídos no se sabe en cuál entra: el botón los espera. */}
              <button type="button" className="tar-boton principal tar3-nueva" disabled={!N.pasos.length} onClick={() => setCreando(true)}><Plus size={15} aria-hidden />{propio ? `Añadir a ${propio.nombre}` : 'Nuevo cliente'}</button>
            </>
          ) : esCobros ? (
            <>
              <button type="button" className="tar-boton" aria-expanded={ajustes} onClick={() => poner({ embudo: cual, ajustes: ajustes ? null : '1' })}><Settings size={14} aria-hidden />Ajustes</button>
              <Link className="tar-boton" to={rutaCobroGestoria(empresa?.id ?? null, K.mes)}>Revisar el cobro</Link>
            </>
          ) : C.circe && <button type="button" className="tar-boton principal tar3-nueva" onClick={() => setCreando(true)}><Plus size={15} aria-hidden />Nueva constitución</button>} />
          <div className="tar crm-cuerpo">
            <div className="tar-barra-vistas" role="tablist" aria-label="Qué embudo">
              {[EMBUDOS[0], ...propios, ...EMBUDOS.slice(1)].map((e) => {
                const suyo = 'id' in e ? e.id : null, clave: ClaveEmbudo = 'id' in e ? 'clientes' : e.clave
                const n = 'id' in e ? cifraDe(e.id) : cifras[e.clave]
                return (
                  <button key={suyo ?? clave} role="tab" aria-selected={cual === clave && (!esClientes || (propio?.id ?? null) === suyo)} onClick={() => elegirEmbudo(clave, suyo)}>
                    {e.nombre}{n.vivas > 0 && <span className="tar-num">{n.vivas}</span>}{n.paradas > 0 && <span className="tar-num" data-tono="duda">{n.paradas} {clave === 'clientes' ? (n.paradas === 1 ? 'parado' : 'parados') : n.paradas === 1 ? 'parada' : 'paradas'}</span>}
                  </button>
                )
              })}
              {esAdmin && deSumied && <button type="button" className="emb-mas-embudo" onClick={() => poner({ editar: 'nuevo', ficha: null })}><Plus size={14} aria-hidden />Nuevo embudo</button>}
            </div>

            {ajustes && <AjustesCobros cuenta={cuenta} empresa={empresa} ajuste={K.ajuste} personas={personas} alGuardar={(t) => { decir(true, t); void releer() }} />}

            {(hay || (esCobros && empresas.length > 1)) && (
              <div className="tar-herramientas">
                {hay && <>
                  <label className="tar-buscar"><Search size={14} aria-hidden />
                    <input ref={buscar} type="search" value={filtro.texto} onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })} placeholder={esCobros ? 'Buscar cliente o nota' : 'Buscar sociedad'} aria-label={`Buscar en ${nombreEmbudo}`} />
                  </label>
                  <button type="button" className="tl-filtro" aria-pressed={filtro.paradas} onClick={() => setFiltro({ ...filtro, paradas: !filtro.paradas })}>Solo paradas<span className="tar-num" data-tono={paradas ? 'duda' : undefined}>{paradas}</span></button>
                </>}
                {esCobros && empresas.length > 1 && (
                  <select className="tar-select" aria-label="Empresa" value={empresa?.id ?? ''} onChange={(e) => poner({ embudo: cual, empresa: e.target.value, mes: null, ficha: null })}>
                    {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                  </select>
                )}
                {esCobros && K.meses.length > 0 && (
                  <select className="tar-select" aria-label="Mes" value={K.mes ?? ''} onChange={(e) => poner({ embudo: cual, mes: e.target.value || null, ficha: null })}>
                    <option value="">Todos los meses</option>
                    {K.meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
                  </select>
                )}
                {hay && <>
                  <select className="tar-select" aria-label="Persona" value={filtro.persona} onChange={(e) => setFiltro({ ...filtro, persona: e.target.value })}>
                    <option value="">Cualquier persona</option>
                    {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.user_id === yo ? 'Yo' : p.nombre}</option>)}
                    <option value={NADIE}>Sin responsable</option>
                  </select>
                  <select className="tar-select" aria-label="Orden" value={orden} onChange={(e) => { const o = e.target.value as Orden; setOrden(o); recordar(CLAVE_ORDEN, o) }}>
                    {ORDENES.filter((o) => esCobros || o.clave !== 'importe').map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
                  </select>
                  <div className="tar-formas" role="group" aria-label="Cómo verlo">
                    <button type="button" aria-pressed={forma === 'tablero'} title="Tablero" onClick={() => elegirForma('tablero')}><Columns3 size={15} aria-hidden />Tablero</button>
                    <button type="button" aria-pressed={forma === 'lista'} title="Lista" onClick={() => elegirForma('lista')}><List size={15} aria-hidden />Lista</button>
                  </div>
                </>}
              </div>
            )}

            {esClientes && N.error && <div className="tar-aviso" data-tono="falta" role="alert">{N.error.message}</div>}
            {esClientes && fichaPedida && !sinEmbudo && !N.cargando && !N.error && (
              <div className="tar-aviso" data-tono="duda" role="status"><span>Ese cliente ya no está en este embudo, o no lo puedes ver.</span><button type="button" className="tar-boton" onClick={cerrar}>Entendido</button></div>
            )}
            {esClientes && (
              <ClientesNuevos key={N.fuente?.id ?? ''} cuenta={cuenta} yo={yo} esAdmin={esAdmin} C={N} nombreDe={nombreDe} ocupado={ocupado} hacer={hacer} abrir={abrirCliente} alMover={(t, a) => moverClientes([t], a)} abrirPersona={abrirPersona}
                nombre={nombreEmbudo} moverVarias={menuPasos} personaVarias={elegirPersona} escribirVarias={esAdmin && deSumied && !N.fuente?.deBitrix ? (ts) => { setParaEnvio(ts.map((t) => t.id)); poner({ envios: 'nuevo', ficha: null }) } : null}
                elegirFuente={(id) => { recordar(CLAVE_FUENTE, id); poner({ embudo: 'clientes', de: id, ficha: null }) }} alNuevo={() => setCreando(true)} todos={todosCerrados} verTodos={() => setTodosCerrados(true)} buscar={buscar} />
            )}

            {!esClientes && T.error && <div className="tar-aviso" data-tono="falta" role="alert">{T.error.message}</div>}
            {dondeQ.isError && <div className="tar-aviso" data-tono="falta" role="alert">{mensaje(dondeQ.error)}</div>}
            {!esClientes && T.cargando && !T.error && <p className="tar-gris">Cargando el embudo…</p>}
            {!esClientes && fichaPedida && !sinEmbudo && !abierta && !T.cargando && !T.error && (
              <div className="tar-aviso" data-tono="duda" role="status"><span>La tarjeta que buscas ya no está en este embudo, o no la puedes ver.</span><button type="button" className="tar-boton" onClick={cerrar}>Entendido</button></div>
            )}

            {cual === 'constituciones' && deAntes.length > 0 && (
              <section className="emb-antes" aria-label="Del embudo anterior">
                <b>Siguen en el embudo anterior</b>
                {deAntes.map(({ f, paso }) => (
                  <div key={f.id}><span>{nombreSociedad(f.titulo)}</span>
                    <button type="button" className="tar-boton" disabled={ocupado}
                      onClick={() => void hacer(async () => { await moverFicha(cuenta, f.id, paso.id, paso.nombre); return `${nombreSociedad(f.titulo)} está ahora en «${paso.nombre}».` })}>Traer a «{paso.nombre}»</button>
                  </div>
                ))}
              </section>
            )}

            {vacio}
            {hay && (
              <p className="emb-resumen">
                {esCobros ? <>
                  <span>Se mueve solo con lo que pasa en el banco: no hay que arrastrar nada.</span>
                  <span><b>{euros(K.cifras.cobradoCent)}</b> cobrados de {euros(K.cifras.totalCent)}</span><span><b>{euros(K.cifras.pendienteCent)}</b> pendientes</span>
                  {K.cifras.devueltas > 0 && <span data-tono="falta"><b>{K.cifras.devueltas}</b> {K.cifras.devueltas === 1 ? 'devuelta sin cobrar' : 'devueltas sin cobrar'}</span>}
                </> : <>
                  <span><b>{C.cifras.terminadas}</b> {C.cifras.terminadas === 1 ? 'terminada' : 'terminadas'}</span>
                  {C.cifras.mediaDias != null && <span><b>{C.cifras.mediaDias === 1 ? '1 día' : `${C.cifras.mediaDias} días`}</b> de media, de abrirla a terminarla</span>}
                </>}
              </p>
            )}
            {hay && !filas.length && (
              <div className="tar-vacio"><p>Nada en {nombreEmbudo} con lo que has elegido.</p><button type="button" className="tar-boton" onClick={() => setFiltro(SIN_FILTRO)}>Quitar los filtros</button></div>
            )}
            {!esClientes && filas.length > 0 && (forma === 'tablero' ? (
              <TableroEmbudo key={cual} nombre={nombreEmbudo} cols={vistas} yo={yo} nombreDe={nombreDe} abierta={abierta?.id ?? null} alAbrir={alternar} alMover={esCobros ? null : mover} abrirPersona={abrirPersona} abrirCerradas={filtrando(filtro)} />
            ) : (
              <ListaEmbudo key={cual} nombre={nombreEmbudo} filas={filas} yo={yo} nombreDe={nombreDe} abierta={abierta?.id ?? null} alAbrir={alternar} abrirPersona={abrirPersona} />
            ))}
          </div>
        </div>

        {abierta && (
          <PanelEmbudo key={abierta.id} cuenta={cuenta} t={abierta} pasos={pasos} yo={yo} personas={personas} nombreDe={nombreDe} ocupado={ocupado} hacer={hacer} alMover={esCobros ? null : mover}
            alMarcar={constitucion ? marcar(constitucion) : undefined} abrirPersona={abrirPersona} alCerrar={cerrar}
            datos={nota && <>
              <dt>Nota</dt><dd>{[nota.datos.numero, nota.datos.mes ? nombreMes(nota.datos.mes) : null].filter(Boolean).join(', ')}</dd>
              {nota.datos.motivo && <><dt>Motivo</dt><dd>{nota.datos.motivo}</dd></>}
              {nota.party_id && <><dt>Cliente</dt><dd><Link className="tar-enlace" to={rutaConta(`crm/clientes/${nota.party_id}`)}>Abrir su ficha</Link></dd></>}
            </>}
            pie={constitucion && (
              <div className="emb-quitar">
                {quitando === abierta.id ? <>
                  <span>Se quita del tablero y un administrador puede recuperarla durante 30 días.</span>
                  <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await archivarFicha(abierta.id); return `${abierta.nombre} se ha quitado del tablero.` }).then((ok) => { setQuitando(null); if (ok) cerrar() })}>Sí, quitarla</button>
                  <button type="button" className="tar-boton" onClick={() => setQuitando(null)}>No</button>
                </> : <button type="button" className="tar-enlace" onClick={() => setQuitando(abierta.id)}>Quitar del tablero</button>}
              </div>
            )}>
            {constitucion && <DatosConstitucion cuenta={cuenta} c={constitucion} ocupado={ocupado} hacer={hacer} />}
            {nota && <Link className="tar-boton principal emb-siguiente" to={rutaCobroGestoria(nota.datos.company_id ?? empresa?.id ?? null, nota.datos.mes ?? null)}>Revisar el cobro</Link>}
          </PanelEmbudo>
        )}
      </div>
      )}

      <div className="tar tar3-encima">
        {creando && esClientes && (
          <NuevoCliente titulo={propio ? `Añadir a ${propio.nombre}` : undefined} cuenta={cuenta} campos={N.campos} yo={yo} personas={personas} cerrar={() => setCreando(false)} alCrear={crearNuevo} alAbrir={(id) => { setCreando(false); poner({ embudo: null, de: null, ficha: id }) }} />
        )}
        {creando && !esClientes && (
          <NuevaConstitucion cuenta={cuenta} yo={yo} personas={personas} cerrar={() => setCreando(false)}
            alAbrir={(id, nombre) => { setCreando(false); decir(true, `Constitución de ${nombre} abierta en «${pasos[0]?.nombre}».`); void releer().then(() => poner({ embudo: 'constituciones', ficha: id })) }} />
        )}
        {pregunta && <PedirDatos q={pregunta} campos={N.campos} personas={personas} ocupado={ocupado} cerrar={() => setPregunta(null)} alSeguir={(c) => moverYa(pregunta.tarjetas, pregunta.a, c, pregunta.alAcabar)} />}
        {menu && <MenuCelda menu={menu} cerrar={() => setMenu(null)} />}
        {tostada && <Tostada tostada={tostada} cerrar={callar} />}
      </div>
    </MarcoCrm>
  )
}
