// src/modules/conta/crm/clientes/ClientesPage.tsx
//
// «Clientes»: la lista de clientes del despacho. DIR1: los clientes de sus clientes no entran aquí (lo decide la base).
// CLI27 (Julio, 1/01/2027, con «Tareas» de referencia) · Una tabla: una línea por cliente con quién lo lleva, su situación, su cuota, lo que debe y
// sus tareas. Cada cliente está en un grupo y solo en uno, y los grupos suman «Todos» (regla 9). Nada se esconde (regla 7).
// El nombre abre su ficha; «Entrar», su contabilidad. Lo nuevo de Bitrix24 sin cliente sigue abajo (NuevasDeBitrix.tsx).
import { Fragment, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { ListFilter, Plus, Search } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { BotonExcel } from '@/modules/conta/crm/listas/BotonesLista'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { leerClientes, leerEmpresaDeCadaCliente, leerExtras, leerResumenIdentidad } from '@/modules/conta/crm/clientes/api'
import { NuevasDeBitrix } from '@/modules/conta/crm/clientes/NuevasDeBitrix'
import { buscarClientes, esSociedad, excelDeListaClientes, grupoDe, GRUPOS, marcarSuspendidos, type Cliente, type ExtraCliente, type Grupo } from '@/modules/conta/crm/clientes/modelo'
import { guardarListaDeOrigen, precargarFicha } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import './clientes.css'

const DE_100_EN_100 = 100
const SIN: ExtraCliente = { cobra: null, contable: null, debe_cent: 0, tareas: 0, situacion: null, ultimo_mes: null, ultimo_cent: null }
type Fila = Cliente & { x: ExtraCliente; grupo: Grupo; empresa?: string; quien: string | null }
type Tramo = 'todos' | 'deben' | 'suspendidos' | 'sin_responsable' | 'baja'
type Orden = 'nombre' | 'quien' | 'cuota' | 'debe' | 'tareas'
const TRAMOS: { id: Tramo; nombre: string; vale: (f: Fila) => boolean }[] = [
  { id: 'todos', nombre: 'Todos', vale: () => true },
  { id: 'deben', nombre: 'Deben', vale: (f) => f.x.debe_cent > 0 },
  { id: 'suspendidos', nombre: 'Suspendidos', vale: (f) => !!f.suspendido },
  { id: 'sin_responsable', nombre: 'Sin responsable', vale: (f) => !f.x.contable },
  { id: 'baja', nombre: 'De baja en Bitrix', vale: (f) => f.x.situacion === 'baja' },
]
const num = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' })
const eur = (cent: number) => (cent / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
const cuota = (f: Fila) => Math.round((f.cobroAlMes ?? 0) * 100)
const suma = (fs: readonly Fila[], de: (f: Fila) => number) => fs.reduce((s, f) => s + de(f), 0)
const tipo = (nif: string | null) => { const s = esSociedad(nif); return s === null ? '' : s ? 'Sociedad' : 'Autónomo' }
const mes = (m: string) => new Date(`${m}-15`).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })

function situacion(f: Fila): { t: string; tono?: string } {
  if (f.suspendido) return { t: 'Suspendido', tono: 'falta' }
  if (f.x.debe_cent > 0) return { t: 'Debe', tono: 'falta' }
  if (f.grupo === 'activos') return f.x.situacion === 'baja' ? { t: 'De baja en Bitrix', tono: 'duda' } : { t: 'Al día', tono: 'ok' }
  return { t: { revisar: 'Por revisar', solo_renta: 'Solo renta', bajas: 'Baja', sin_clasificar: 'Sin clasificar' }[f.grupo], tono: f.grupo === 'revisar' ? 'duda' : undefined }
}

export default function ClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient(), navegar = useNavigate()
  const q = useQuery({ queryKey: ['crm', cuenta, 'clientes'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerClientes(cuenta!) })
  const extrasQ = useQuery({ queryKey: ['crm', cuenta, 'clientes-lista'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerExtras(cuenta!) })
  const resumenQ = useQuery({ queryKey: ['crm', cuenta, 'identidad-resumen'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerResumenIdentidad(cuenta!) })
  const empresaQ = useQuery({ queryKey: ['crm', cuenta, 'empresa-de-cada-cliente'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerEmpresaDeCadaCliente(cuenta!) })
  const { empresas, inactivas, activa, elegir } = useEmpresas()
  const { persona } = useEquipo(cuenta)
  const susp = useSuspendidos(cuenta)
  const [grupo, setGrupo] = useState<Grupo | 'todos'>('activos'), [tramo, setTramo] = useState<Tramo>('todos')
  const [texto, setTexto] = useState(''), [quien, setQuien] = useState(''), [clase, setClase] = useState(''), [agrupar, setAgrupar] = useState('')
  const [orden, setOrden] = useState<Orden>('nombre'), [hasta, setHasta] = useState(DE_100_EN_100), [filtros, setFiltros] = useState(false), [conta, setConta] = useState(''), [dup, setDup] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  const filas = useMemo((): Fila[] => {
    const hay = new Set([...(empresas ?? []), ...(inactivas ?? [])].map((e) => e.id))
    return marcarSuspendidos(q.data ?? [], new Set(susp.indice.porCliente.keys())).map((c) => {
      const x = extrasQ.data?.[c.id] ?? SIN, e = empresaQ.data?.get(c.id)
      return { ...c, x, grupo: grupoDe(c, x), empresa: e && hay.has(e) ? e : undefined, quien: x.contable ? persona(x.contable)?.nombre ?? null : null }
    })
  }, [q.data, extrasQ.data, empresaQ.data, empresas, inactivas, susp.indice, persona])
  const delGrupo = useMemo(() => filas.filter((f) => grupo === 'todos' || f.grupo === grupo), [filas, grupo])
  const filtradas = useMemo(() => {
    const ok = new Set(buscarClientes(delGrupo, texto).map((c) => c.id))
    return delGrupo.filter((f) => ok.has(f.id) && (!quien || (quien === 'nadie' ? !f.x.contable : f.x.contable === quien)) && (!clase || tipo(f.nif) === clase)
      && (!conta || (conta === 'si') === !!f.empresa) && (!dup || !!f.duplicado))
  }, [delGrupo, texto, quien, clase, conta, dup])
  const conTramos = grupo === 'activos'
  const lista = useMemo(() => {
    const vale = conTramos ? TRAMOS.find((t) => t.id === tramo)!.vale : () => true
    const nombre = (a: Fila, b: Fila) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    const por: Record<Orden, (a: Fila, b: Fila) => number> = { nombre, quien: (a, b) => (a.quien ?? '~').localeCompare(b.quien ?? '~', 'es'), cuota: (a, b) => cuota(b) - cuota(a), debe: (a, b) => b.x.debe_cent - a.x.debe_cent, tareas: (a, b) => b.x.tareas - a.x.tareas }
    return filtradas.filter(vale).sort((a, b) => por[orden](a, b) || nombre(a, b))
  }, [filtradas, tramo, orden, conTramos])
  const grupos = useMemo(() => {
    if (!agrupar) return [{ nombre: '', suyas: lista }]
    const m = new Map<string, Fila[]>()
    for (const f of lista) { const k = agrupar === 'quien' ? f.quien ?? 'Sin responsable' : agrupar === 'cobra' ? f.x.cobra ?? 'Sin cuota' : tipo(f.nif) || 'Sin NIF'; m.set(k, [...(m.get(k) ?? []), f]) }
    return [...m].map(([nombre, suyas]) => ({ nombre, suyas })).sort((a, b) => b.suyas.length - a.suyas.length)
  }, [lista, agrupar])
  const equipo = useMemo(() => [...new Map(delGrupo.filter((f) => f.x.contable && f.quien).map((f) => [f.x.contable!, f.quien!]))].sort((a, b) => a[1].localeCompare(b[1], 'es')), [delGrupo])

  const abrir = () => guardarListaDeOrigen({ ids: lista.map((f) => f.id), etiqueta: `Clientes · ${GRUPOS.find((g) => g.id === grupo)!.etiqueta}` })
  const entrar = (e: string) => { if (e !== activa?.id) elegir(e); navegar(DE_SIEMPRE.libros()) }
  const listo = !q.isPending && !extrasQ.isPending
  const revisar = grupo === 'revisar', sin = resumenQ.data?.sin_cliente
  const cab = (o: Orden, t: string, n = false) => <button type="button" className={n ? 'cn-num' : undefined} data-puesto={orden === o} onClick={() => setOrden(o)}>{t}{orden === o ? ' ↓' : ''}</button>
  const sumas = (fs: readonly Fila[]) => <><span /><span /><span /><span />{revisar ? <span /> : <><span /><span className="cn-num cn-cuota">{eur(suma(fs, cuota))}</span></>}<span className="cn-num">{eur(suma(fs, (f) => f.x.debe_cent))}</span><span className="cn-num">{num(suma(fs, (f) => f.x.tareas))}</span><span /><span /><span /></>

  let quedan = hasta
  return (
    <MarcoCrm actual="clientes">
      <div className="cn27">
        <Cabecera titulo="Clientes" derecha={<>
          <BotonExcel cuantas={lista.length} clase="tar-boton" alBajar={() => void sacarAExcel(excelDeListaClientes('Clientes', lista), 'cliente', 'clientes').then(setAviso, (e) => setAviso(String(e)))} />
          <button type="button" className="tar-boton principal tar3-nueva" onClick={() => navegar(rutaConta('alta'))}><Plus size={15} aria-hidden />Nuevo cliente</button>
        </>} />
        <div className="crm-cuerpo">
          <div className="tar-barra-vistas" role="tablist" aria-label="Qué clientes">
            {GRUPOS.map((g) => <button key={g.id} type="button" role="tab" data-grupo={g.id} aria-selected={grupo === g.id} onClick={() => { setGrupo(g.id); setHasta(DE_100_EN_100) }}>{g.etiqueta}{listo && <span className="tar-num">{num(g.id === 'todos' ? filas.length : filas.filter((f) => f.grupo === g.id).length)}</span>}</button>)}
          </div>
          <div className="tar-herramientas">
            {conTramos && <div className="tar-tramos" role="group" aria-label="Cuáles">{TRAMOS.map((t) => <button key={t.id} type="button" aria-pressed={tramo === t.id} onClick={() => setTramo(t.id)}>{t.nombre}<span>{listo ? filtradas.filter(t.vale).length : ''}</span></button>)}</div>}
            <span className="tar-hueco" />
            <label className="tar-buscar"><Search size={14} aria-hidden /><input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, NIF, correo o teléfono" aria-label="Buscar clientes" /></label>
            <select className="tar-select" aria-label="Persona" value={quien} onChange={(e) => setQuien(e.target.value)}><option value="">Cualquier persona</option>{equipo.map(([u, n]) => <option key={u} value={u}>{n}</option>)}<option value="nadie">Sin responsable</option></select>
            <select className="tar-select" aria-label="Tipo" value={clase} onChange={(e) => setClase(e.target.value)}><option value="">Autónomos y sociedades</option><option value="Autónomo">Autónomos</option><option value="Sociedad">Sociedades</option></select>
            <div className="tar-filtros">
              <button type="button" className="tl-filtro" aria-expanded={filtros} data-puesto={!!conta || dup} onClick={() => setFiltros(!filtros)}><ListFilter size={14} aria-hidden />Filtros</button>
              {filtros && <div className="lst-panel" data-lado="derecha" role="dialog" aria-label="Filtros">
                <label><input type="checkbox" checked={conta === 'si'} onChange={() => setConta(conta === 'si' ? '' : 'si')} />Con contabilidad en Sumied<span>{delGrupo.filter((f) => f.empresa).length}</span></label>
                <label><input type="checkbox" checked={conta === 'no'} onChange={() => setConta(conta === 'no' ? '' : 'no')} />Sin contabilidad en Sumied<span>{delGrupo.filter((f) => !f.empresa).length}</span></label>
                <label><input type="checkbox" checked={dup} onChange={() => setDup(!dup)} />Posibles duplicados<span>{delGrupo.filter((f) => f.duplicado).length}</span></label>
              </div>}
            </div>
            <select className="tar-select" aria-label="Agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}><option value="">Sin agrupar</option><option value="quien">Agrupar: quién lo lleva</option><option value="cobra">Agrupar: quién cobra</option><option value="tipo">Agrupar: tipo</option></select>
          </div>
          {aviso && <p className="cl-excel" role="status">{aviso}</p>}
          {[q, extrasQ, empresaQ, susp].filter((x) => x.isError).map((x, i) => <p key={i} className="eq-error" role="alert">{(x.error as Error).message}</p>)}

          <section className="cn-tabla" data-vista={revisar ? 'revisar' : 'normal'} aria-label="Lista de clientes">
            <div className="cn-cabeza">{cab('nombre', 'Cliente')}<span>NIF</span><span>Tipo</span>{cab('quien', 'Lo lleva')}<span>{revisar ? 'En Bitrix' : 'Situación'}</span>
              {revisar ? <span>Último pago</span> : <><span>Cobra</span>{cab('cuota', 'Cuota al mes', true)}</>}{cab('debe', 'Debe', true)}{cab('tareas', 'Tareas', true)}<span>Teléfono</span><span>Correo</span><span>{revisar ? '¿Sigue siendo cliente?' : 'Contabilidad'}</span></div>
            {listo && <div className="cn-total"><span>{num(lista.length)} {lista.length === 1 ? 'cliente' : 'clientes'}</span>{sumas(lista)}</div>}
            {grupos.map(({ nombre, suyas }) => {
              const ver = suyas.slice(0, Math.max(0, quedan)); quedan -= ver.length
              return <Fragment key={nombre}>
                {nombre && <div className="cn-grupo"><span>{nombre}<small>{num(suyas.length)}</small></span>{sumas(suyas)}</div>}
                {ver.map((f) => {
                  const s = situacion(f), ruta = rutaConta(`crm/clientes/${encodeURIComponent(f.id)}`)
                  return (
                    <div key={f.id} className="cn-fila" onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) { abrir(); navegar(ruta) } }} onMouseEnter={() => precargarFicha(qc, cuenta, f.id)}>
                      <Link className="cn-nombre cn-corta" to={ruta} onClick={abrir} title={f.nombre}>{f.nombre}</Link>
                      <span className="cn-tenue">{f.nif ?? 'Sin NIF'}</span>
                      <span className="cn-tenue">{tipo(f.nif)}</span>
                      <span className="cn-quien">{f.x.contable ? <><Cara persona={persona(f.x.contable)} nombre={f.quien} tam={22} titulo={false} /><span className="cn-corta">{f.quien ?? 'Ya no está'}</span></> : <><span className="cn-hueco" aria-hidden /><span className="cn-tenue">Sin responsable</span></>}</span>
                      {revisar ? <><span className="cn-estado" data-tono="duda">{f.x.situacion === 'moroso' ? 'Moroso' : 'Activo'}</span><span className={f.x.ultimo_mes ? undefined : 'cn-tenue'}>{f.x.ultimo_mes ? `${mes(f.x.ultimo_mes)} · ${eur(f.x.ultimo_cent ?? 0)}` : 'Ninguno desde octubre'}</span></>
                        : <><span className="cn-estado" data-tono={s.tono}>{s.t}</span><span className="cn-tenue">{f.x.cobra}</span><span className="cn-num cn-cuota">{f.cobroAlMes ? eur(cuota(f)) : ''}</span></>}
                      <span className="cn-num cn-debe">{f.x.debe_cent ? eur(f.x.debe_cent) : ''}</span>
                      <span className="cn-num">{f.x.tareas || ''}</span>
                      <span>{f.telefono && <a href={telefonoParaLlamar(f.telefono)}>{telefonoBonito(f.telefono)}</a>}</span>
                      <span className="cn-corta">{f.correo && <a href={`mailto:${f.correo}`}>{f.correo}</a>}</span>
                      {revisar ? <span className="cn-acciones"><button type="button" className="cn-accion">Sigue</button><button type="button" className="cn-accion">Ya no</button></span>
                        : <span>{f.empresa && <button type="button" className="cn-entrar" onClick={() => entrar(f.empresa!)}>Entrar</button>}</span>}
                    </div>)
                })}
              </Fragment>
            })}
            {listo && !lista.length && <p className="cn-pie">Ningún cliente con lo que has elegido.</p>}
            {lista.length > hasta && <div className="cn-pie">Se ven {num(hasta)} de {num(lista.length)}<button type="button" className="cn-accion" onClick={() => setHasta(hasta + DE_100_EN_100)}>Ver {Math.min(DE_100_EN_100, lista.length - hasta)} más</button></div>}
          </section>
          {sin && (sin.empresas > 0 || sin.contactos_sueltos > 0) && <NuevasDeBitrix cuenta={cuenta!} sin={sin} nuevas={resumenQ.data?.nuevas ?? []} />}
        </div>
      </div>
    </MarcoCrm>
  )
}
