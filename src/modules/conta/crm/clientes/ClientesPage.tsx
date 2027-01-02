// src/modules/conta/crm/clientes/ClientesPage.tsx
//
// «Clientes»: la lista de clientes del despacho. DIR1: los clientes de sus clientes no entran aquí (lo decide la base).
// CLI27 (Julio, 1/01/2027, con «Tareas» de referencia) · Una tabla: una línea por cliente con quién lo lleva, su situación, su cuota, lo que debe y
// sus tareas. Cada cliente está en un grupo y solo en uno, y los grupos suman «Todos» (regla 9). Nada se esconde (regla 7).
// El nombre abre su ficha; «Entrar», su contabilidad. Lo nuevo de Bitrix24 sin cliente sigue abajo (NuevasDeBitrix.tsx).
import { cuentaDeLaEmpresa } from '@/modules/conta/fichaCliente/contabilidadCliente'
import { useMisEmpresas } from '@/modules/multitenancy/hooks/useMisEmpresas'
import { abrirEmpresa } from '@/modules/multitenancy/services/empresasService'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { ListFilter, MoreHorizontal, Plus, Search } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { BotonExcel } from '@/modules/conta/crm/listas/BotonesLista'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { ANTES_NOMBRE, ANTES_NOTA } from '../../../../../supabase/functions/_shared/cobros/antesDeNoviembre.ts'
import { leerAntes, leerClientes, leerDebe, leerEmpresaDeCadaCliente, leerExtras, leerResumenIdentidad } from '@/modules/conta/crm/clientes/api'
import { NuevasDeBitrix } from '@/modules/conta/crm/clientes/NuevasDeBitrix'
import {
  buscarClientes, cuotaCent, cobraEnCorto, cobraEnPalabras, excelDeListaClientes, grupoDe, GRUPOS, marcarSuspendidos, situacionDe, tipoDe, TRAMOS,
  type ExtraCliente, type FilaCliente as Fila, type Grupo, type Tramo,
} from '@/modules/conta/crm/clientes/modelo'
import { decidirEstado, type DecisionEstado } from '@/modules/conta/crm/clientes/ficha/datosEstado'
import { guardarListaDeOrigen, precargarFicha } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import './clientes.css'

const DE_100_EN_100 = 100
const SIN: ExtraCliente = { cobra: [], contable: null, tareas: 0, situacion: null, ultimo_mes: null, ultimo_cent: null }
type Orden = 'nombre' | 'quien' | 'cuota' | 'debe' | 'antes' | 'tareas'
const num = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' })
const eur = (cent: number) => (cent / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
const suma = (fs: readonly Fila[], de: (f: Fila) => number) => fs.reduce((s, f) => s + de(f), 0)
const mes = (m: string) => new Date(`${m}-15`).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })
const fallo = (que: string, e: unknown) => `${que}: ${e instanceof Error ? e.message : String(e)}`
type Aviso = { mal?: boolean; t: string; deshacer?: () => void }

/** Un botón que abre su panel; se cierra al pulsar fuera o con Escape. */
function Desplegable({ boton, clase, nombre, puesto, children }: { boton: ReactNode; clase: string; nombre: string; puesto?: boolean; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])
  return (
    <div className="cll-desplegable" ref={caja}>
      <button type="button" className={clase} aria-haspopup="dialog" aria-expanded={abierto} data-puesto={puesto} onClick={() => setAbierto(!abierto)}>{boton}</button>
      {abierto && <div className="lst-panel" data-lado="derecha" role="dialog" aria-label={nombre}>{children}</div>}
    </div>
  )
}

export default function ClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient(), navegar = useNavigate()
  const q = useQuery({ queryKey: ['crm', cuenta, 'clientes'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerClientes(cuenta!) })
  const extrasQ = useQuery({ queryKey: ['crm', cuenta, 'clientes-lista'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerExtras(cuenta!) })
  // Lo que debe cada uno, con la misma cuenta que Recibos y deudas. Sin cobradoras (no cobra por GoCardless, o quien mira no ve los cobros) no se sabe.
  const cobradoras = extrasQ.data?.cobradoras ?? []
  const debeQ = useQuery({ queryKey: ['crm', cuenta, 'clientes-debe', cobradoras], enabled: cobradoras.length > 0, staleTime: 60_000, queryFn: () => leerDebe(cobradoras) })
  // CLI30 · Antes de noviembre sin pago comprobado: su columna, aparte de «Debe».
  const antesQ = useQuery({ queryKey: ['crm', cuenta, 'clientes-antes'], enabled: cobradoras.length > 0, staleTime: 60_000, queryFn: () => leerAntes(cuenta!) })
  const resumenQ = useQuery({ queryKey: ['crm', cuenta, 'identidad-resumen'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerResumenIdentidad(cuenta!) })
  const empresaQ = useQuery({ queryKey: ['crm', cuenta, 'empresa-de-cada-cliente'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerEmpresaDeCadaCliente(cuenta!) })
  const { empresas, inactivas, activa, elegir } = useEmpresas()
  const { persona } = useEquipo(cuenta)
  const susp = useSuspendidos(cuenta)
  const [grupo, setGrupo] = useState<Grupo | 'todos'>('activos'), [tramo, setTramo] = useState<Tramo>('todos')
  const [texto, setTexto] = useState(''), [quien, setQuien] = useState(''), [clase, setClase] = useState(''), [agrupar, setAgrupar] = useState('')
  const [orden, setOrden] = useState<Orden>('nombre'), [hasta, setHasta] = useState(DE_100_EN_100), [conta, setConta] = useState(''), [dup, setDup] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null), [decidiendo, setDecidiendo] = useState<string | null>(null)

  const filas = useMemo((): Fila[] => {
    const hay = new Map([...(empresas ?? []), ...(inactivas ?? [])].map((e) => [e.id, e.nombre]))
    return marcarSuspendidos(q.data ?? [], new Set(susp.indice.porCliente.keys())).map((c) => {
      const x = extrasQ.data?.clientes[c.id] ?? SIN, e = empresaQ.data?.get(c.id)
      return { ...c, x, grupo: grupoDe(c, x), empresa: e && hay.has(e) ? e : undefined, quien: x.contable ? persona(x.contable)?.nombre ?? null : null,
        cobra: cobraEnPalabras(x.cobra.map((id) => hay.get(id)), x.transferencia), debeCent: debeQ.data ? debeQ.data.get(c.id) ?? 0 : null, antesCent: antesQ.data ? antesQ.data.get(c.id) ?? 0 : null }
    })
  }, [q.data, extrasQ.data, debeQ.data, antesQ.data, empresaQ.data, empresas, inactivas, susp.indice, persona])
  const delGrupo = useMemo(() => filas.filter((f) => grupo === 'todos' || f.grupo === grupo), [filas, grupo])
  const filtradas = useMemo(() => {
    const ok = new Set(buscarClientes(delGrupo, texto).map((c) => c.id))
    return delGrupo.filter((f) => ok.has(f.id) && (!quien || (quien === 'nadie' ? !f.x.contable : f.x.contable === quien)) && (!clase || tipoDe(f.nif) === clase)
      && (!conta || (conta === 'si') === !!f.empresa) && (!dup || !!f.duplicado))
  }, [delGrupo, texto, quien, clase, conta, dup])
  const conTramos = grupo === 'activos'
  const lista = useMemo(() => {
    const vale = conTramos ? TRAMOS.find((t) => t.id === tramo)!.vale : () => true
    const nombre = (a: Fila, b: Fila) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    const por: Record<Orden, (a: Fila, b: Fila) => number> = { nombre, quien: (a, b) => (a.quien ?? '~').localeCompare(b.quien ?? '~', 'es'), cuota: (a, b) => cuotaCent(b) - cuotaCent(a), debe: (a, b) => (b.debeCent ?? 0) - (a.debeCent ?? 0), antes: (a, b) => (b.antesCent ?? 0) - (a.antesCent ?? 0), tareas: (a, b) => b.x.tareas - a.x.tareas }
    return filtradas.filter(vale).sort((a, b) => por[orden](a, b) || nombre(a, b))
  }, [filtradas, tramo, orden, conTramos])
  const grupos = useMemo(() => {
    if (!agrupar) return [{ nombre: '', suyas: lista }]
    const m = new Map<string, Fila[]>()
    for (const f of lista) { const k = agrupar === 'quien' ? f.quien ?? 'Sin responsable' : agrupar === 'cobra' ? f.cobra ?? 'Sin cuota' : tipoDe(f.nif) || 'Sin NIF'; m.set(k, [...(m.get(k) ?? []), f]) }
    return [...m].map(([nombre, suyas]) => ({ nombre, suyas })).sort((a, b) => b.suyas.length - a.suyas.length)
  }, [lista, agrupar])
  const equipo = useMemo(() => [...new Map(delGrupo.filter((f) => f.x.contable && f.quien).map((f) => [f.x.contable!, f.quien!]))].sort((a, b) => a[1].localeCompare(b[1], 'es')), [delGrupo])

  const abrir = () => {
    performance.mark?.('ficha-clic') // lo que tarda en abrir la ficha se mide desde aquí
    guardarListaDeOrigen({ ids: lista.map((f) => f.id), etiqueta: `Clientes · ${GRUPOS.find((g) => g.id === grupo)!.etiqueta}${texto.trim() ? ` · «${texto.trim()}»` : ''}` })
  }
  // Si la lleva en otra cuenta tuya, se abre esa cuenta (no se puede elegir desde esta).
  const misCuentas = useMisEmpresas()
  const entrar = (e: string) => {
    const otra = cuentaDeLaEmpresa(misCuentas, e)
    if (otra && !otra.activa) { void abrirEmpresa(otra.account_id, e, DE_SIEMPRE.libros()); return }
    if (e !== activa?.id) elegir(e)
    navegar(DE_SIEMPRE.libros())
  }
  const listo = !q.isPending && !extrasQ.isPending && !(cobradoras.length > 0 && (debeQ.isPending || antesQ.isPending))
  const elegirGrupo = (g: Grupo | 'todos') => { setGrupo(g); setHasta(DE_100_EN_100) }
  // Al buscar en un grupo lo que está en otro, se dice: nada se queda sin encontrar en silencio.
  const enOtros = useMemo(() => (texto.trim() && !lista.length && grupo !== 'todos' ? buscarClientes(filas, texto).length : 0), [filas, texto, lista.length, grupo])
  const decidir = (f: Fila, que: DecisionEstado | null) => {
    setDecidiendo(f.id)
    decidirEstado(cuenta!, f.id, que).then(async (r) => {
      await qc.invalidateQueries({ queryKey: ['crm', cuenta] })
      setAviso({ t: r.frase, deshacer: que ? () => decidir(f, null) : undefined })
    }).catch((e) => setAviso({ mal: true, t: fallo(`No se ha podido cambiar ${f.nombre}`, e) })).finally(() => setDecidiendo(null))
  }
  const sacarExcel = () => void sacarAExcel(excelDeListaClientes(`Clientes ${GRUPOS.find((g) => g.id === grupo)!.etiqueta.toLowerCase()}`, lista), 'cliente', 'clientes').then((t) => setAviso({ t }), (e) => setAviso({ mal: true, t: fallo('No se ha podido sacar el Excel', e) }))
  const revisar = grupo === 'revisar', sin = resumenQ.data?.sin_cliente
  const cab = (o: Orden, t: string, n = false) => <button type="button" className={n ? 'cll-num' : undefined} data-puesto={orden === o} onClick={() => setOrden(o)}>{t}{orden === o ? ' ↓' : ''}</button>
  const sumas = (fs: readonly Fila[]) => <><span /><span /><span /><span />{revisar ? <span /> : <><span /><span className="cll-num cll-cuota">{eur(suma(fs, cuotaCent))}</span></>}<span className="cll-num">{debeQ.data ? eur(suma(fs, (f) => f.debeCent ?? 0)) : '—'}</span><span className="cll-num cll-antes">{antesQ.data ? eur(suma(fs, (f) => f.antesCent ?? 0)) : '—'}</span><span className="cll-num">{num(suma(fs, (f) => f.x.tareas))}</span><span /><span /><span /></>

  return (
    <MarcoCrm actual="clientes">
      <div className="cll27">
        <Cabecera titulo="Clientes" derecha={<>
          <Desplegable clase="tar-boton" nombre="Más de Clientes" boton={<><MoreHorizontal size={15} aria-hidden />Más</>}>
            <Link to={rutaConta('crm/clientes/duplicados')}>Duplicados y relaciones</Link>
            <Link to={rutaConta('crm/clientes/importar')}>Importar</Link>
            <Link to={rutaConta('crm/clientes/campos')}>Campos de la ficha</Link>
          </Desplegable>
          <BotonExcel cuantas={lista.length} clase="tar-boton" alBajar={sacarExcel} />
          <button type="button" className="tar-boton principal tar3-nueva" onClick={() => navegar(rutaConta('alta'))}><Plus size={15} aria-hidden />Nuevo cliente</button>
        </>} />
        <div className="crm-cuerpo">
          <div className="tar-barra-vistas" role="tablist" aria-label="Qué clientes ver">
            {GRUPOS.map((g) => <button key={g.id} type="button" role="tab" data-grupo={g.id} aria-selected={grupo === g.id} onClick={() => elegirGrupo(g.id)}>{g.etiqueta}{' '}{listo && <span className="tar-num">{num(g.id === 'todos' ? filas.length : filas.filter((f) => f.grupo === g.id).length)}</span>}</button>)}
          </div>
          <div className="tar-herramientas">
            {conTramos && <div className="tar-tramos" role="group" aria-label="Cuáles">{TRAMOS.filter((t) => (t.id !== 'deben' && t.id !== 'antes') || cobradoras.length > 0).map((t) => <button key={t.id} type="button" aria-pressed={tramo === t.id} onClick={() => setTramo(t.id)}>{t.nombre}{' '}<span>{listo ? filtradas.filter(t.vale).length : ''}</span></button>)}</div>}
            <span className="tar-hueco" />
            <label className="tar-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => { setTexto(e.target.value); setHasta(DE_100_EN_100) }} placeholder="Nombre, NIF, correo o teléfono" aria-label="Buscar clientes" /></label>
            <select className="tar-select" aria-label="Persona" value={quien} onChange={(e) => setQuien(e.target.value)}><option value="">Cualquier persona</option>{equipo.map(([u, n]) => <option key={u} value={u}>{n}</option>)}<option value="nadie">Sin responsable</option></select>
            <select className="tar-select" aria-label="Tipo" value={clase} onChange={(e) => setClase(e.target.value)}><option value="">Autónomos y sociedades</option><option value="Autónomo">Autónomos</option><option value="Sociedad">Sociedades</option></select>
            <Desplegable clase="tl-filtro" nombre="Filtros" puesto={!!conta || dup} boton={<><ListFilter size={14} aria-hidden />Filtros</>}>
                <label><input type="checkbox" checked={conta === 'si'} onChange={() => setConta(conta === 'si' ? '' : 'si')} />Con contabilidad en Sumied<span>{delGrupo.filter((f) => f.empresa).length}</span></label>
                <label><input type="checkbox" checked={conta === 'no'} onChange={() => setConta(conta === 'no' ? '' : 'no')} />Sin contabilidad en Sumied<span>{delGrupo.filter((f) => !f.empresa).length}</span></label>
                <label><input type="checkbox" checked={dup} onChange={() => setDup(!dup)} />Posibles duplicados<span>{delGrupo.filter((f) => f.duplicado).length}</span></label>
            </Desplegable>
            <select className="tar-select" aria-label="Agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}><option value="">Sin agrupar</option><option value="quien">Agrupar: quién lo lleva</option>{cobradoras.length > 0 && <option value="cobra">Agrupar: quién cobra</option>}<option value="tipo">Agrupar: tipo</option></select>
          </div>
          {aviso && <p className={aviso.mal ? 'eq-error' : 'cl-excel'} role="status">{aviso.t} {aviso.deshacer && <button type="button" className="cl-enlace" onClick={aviso.deshacer}>Deshacer</button>} <button type="button" className="cl-enlace" onClick={() => setAviso(null)}>Cerrar</button></p>}
          {[{ q, t: 'No he podido leer los clientes' }, { q: extrasQ, t: 'No he podido leer quién lo lleva ni sus tareas' }, { q: debeQ, t: 'No he podido leer lo que debe cada uno' }, { q: antesQ, t: 'No he podido leer lo de antes de noviembre' }, { q: empresaQ, t: 'No he podido leer qué clientes tienen su contabilidad en Sumied' }, { q: susp, t: 'No he podido leer qué clientes están suspendidos' }]
            .filter((x) => x.q.isError).map((x) => <p key={x.t} className="eq-error" role="alert">{fallo(x.t, x.q.error)}</p>)}

          {!!antesQ.data?.size && <p className="cll-nota">«{ANTES_NOMBRE}»: recibos de GoCardless de antes de noviembre de 2026 sin pago comprobado. {ANTES_NOTA}</p>}
          <section className="cll-tabla" data-vista={revisar ? 'revisar' : 'normal'} aria-label="Lista de clientes">
            <div className="cll-cabeza">{cab('nombre', 'Cliente')}<span>NIF</span><span>Tipo</span>{cab('quien', 'Lo lleva')}<span>{revisar ? 'En Bitrix' : 'Situación'}</span>
              {revisar ? <span>Último pago</span> : <><span>Cobra</span>{cab('cuota', 'Cuota al mes', true)}</>}{cab('debe', 'Debe', true)}{cab('antes', ANTES_NOMBRE, true)}{cab('tareas', 'Tareas', true)}<span>Teléfono</span><span>Correo</span><span>{revisar ? '¿Sigue siendo cliente?' : 'Contabilidad'}</span></div>
            {listo && <div className="cll-total"><span>{num(lista.length)} {lista.length === 1 ? 'cliente' : 'clientes'}</span>{sumas(lista)}</div>}
            {grupos.map(({ nombre, suyas }, i) => {
              const antes = grupos.slice(0, i).reduce((n, g) => n + g.suyas.length, 0), ver = suyas.slice(0, Math.max(0, hasta - antes))
              return <Fragment key={nombre}>
                {nombre && <div className="cll-grupo"><span>{nombre}<small>{num(suyas.length)}</small></span>{sumas(suyas)}</div>}
                {ver.map((f) => {
                  const s = situacionDe(f), ruta = rutaConta(`crm/clientes/${encodeURIComponent(f.id)}`)
                  return (
                    <div key={f.id} className="cll-fila" onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) { abrir(); navegar(ruta) } }} onMouseEnter={() => precargarFicha(qc, cuenta, f.id)}>
                      <Link className="cll-nombre cll-corta cl-a-ficha" to={ruta} onClick={abrir} onFocus={() => precargarFicha(qc, cuenta, f.id)} title={f.nombre}>{f.nombre}</Link>
                      <span className="cll-tenue">{f.nif ?? 'Sin NIF'}</span>
                      <span className="cll-tenue">{tipoDe(f.nif)}</span>
                      <span className="cll-quien">{f.x.contable ? <><Cara persona={persona(f.x.contable)} nombre={f.quien} tam={22} titulo={false} /><span className="cll-corta">{f.quien ?? 'Ya no está'}</span></> : <><span className="cll-hueco" aria-hidden /><span className="cll-tenue">Sin responsable</span></>}</span>
                      {revisar ? <><span className="cll-estado" data-tono="duda">{f.x.situacion === 'moroso' ? 'Moroso' : 'Activo'}</span><span className={f.x.ultimo_mes ? undefined : 'cll-tenue'}>{f.x.ultimo_mes ? `${mes(f.x.ultimo_mes)} · ${eur(f.x.ultimo_cent ?? 0)}` : cobradoras.length ? 'Ninguno desde noviembre' : '—'}</span></>
                        : <><span className="cll-estado" data-tono={s.tono}>{s.texto}</span><span className="cll-tenue cll-corta" title={f.cobra ?? undefined}>{cobraEnCorto(f)}</span><span className="cll-num cll-cuota">{cuotaCent(f) ? eur(cuotaCent(f)) : ''}</span></>}
                      <span className="cll-num cll-debe">{f.debeCent ? eur(f.debeCent) : ''}</span>
                      <span className="cll-num cll-antes">{f.antesCent ? eur(f.antesCent) : ''}</span>
                      <span className="cll-num">{f.x.tareas || ''}</span>
                      <span>{f.telefono && <a href={telefonoParaLlamar(f.telefono)}>{telefonoBonito(f.telefono)}</a>}</span>
                      <span className="cll-corta">{f.correo && <a href={`mailto:${f.correo}`}>{f.correo}</a>}</span>
                      {revisar ? <span className="cll-acciones">{(['sigue', 'ya_no'] as const).map((d) => <button key={d} type="button" className="cll-accion" disabled={decidiendo !== null} aria-label={`${d === 'sigue' ? 'Sigue' : 'Ya no'}: ${f.nombre}`} onClick={() => decidir(f, d)}>{d === 'sigue' ? 'Sigue' : 'Ya no'}</button>)}</span>
                        : <span>{f.empresa && <button type="button" className="cll-entrar" onClick={() => entrar(f.empresa!)}>Entrar</button>}</span>}
                    </div>)
                })}
              </Fragment>
            })}
            {!listo && !q.isError && !extrasQ.isError && <p className="cll-pie">Cargando los clientes…</p>}
            {listo && !lista.length && <p className="cll-pie cll-vacio">{!filas.length ? 'Aún no hay clientes aquí. Salen de la facturación de Sumied y de lo que se copia de tu CRM anterior.'
              : texto.trim() ? `Nadie encaja con «${texto.trim()}» en «${GRUPOS.find((g) => g.id === grupo)!.etiqueta}».` : 'Ningún cliente con lo que has elegido.'}
              {enOtros > 0 && <button type="button" className="cll-accion" onClick={() => { elegirGrupo('todos'); setTramo('todos') }}>Hay {enOtros} en todos: verlos</button>}</p>}
            {lista.length > hasta && <div className="cll-pie">Se ven {num(hasta)} de {num(lista.length)}<button type="button" className="cll-accion" onClick={() => setHasta(hasta + DE_100_EN_100)}>Ver {Math.min(DE_100_EN_100, lista.length - hasta)} más</button></div>}
          </section>
          {sin && (sin.empresas > 0 || sin.contactos_sueltos > 0) && <NuevasDeBitrix cuenta={cuenta!} sin={sin} nuevas={resumenQ.data?.nuevas ?? []} />}
        </div>
      </div>
    </MarcoCrm>
  )
}
