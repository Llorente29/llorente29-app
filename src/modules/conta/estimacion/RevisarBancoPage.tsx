// src/modules/conta/estimacion/RevisarBancoPage.tsx
//
// BAN1 (13/12) · Contabilidad › Ingresos / Gastos › Banco › «Revisar el banco» de un autónomo en estimación, fiel a la
// maqueta aprobada (autónomos, #banco; capturas 25 a 36). El despacho repasa el banco para saber si falta algún gasto o
// ingreso por meter (no es para cuadrar el saldo).
//   · Arriba: la cuenta, el trimestre, «Modelo 130» (llega con el 130) e «Importar extracto»; los tres contadores (cargos
//     sin gasto, por aprobar, abonos sin ingreso) y la regla dicha: nada entra en el libro ni en el 130 sin una persona.
//   · Pestañas: Sin casar · Por aprobar · Aprobados por regla · Aprobados a mano · Apartados · Facturas pedidas · Reglas.
//   · Sin casar, en bloque: cada fila con su casilla y su acción, con lo que propone Sumied ya puesto (★); la barra fija de
//     abajo con «N marcados · importe», el recuento por acción y «Procesar N marcados…» (el único botón azul), que abre el
//     resumen antes de confirmar; después, el resultado con Deshacer. El panel de la derecha, para ver o corregir una línea
//     y «Crear regla» (una regla que SOLO propone; antes «Hacer siempre así»).
// C4 (Julio, 21/12) · Las mismas palabras que Conciliar: «Pendientes» (antes «Sin casar»), «No contabilizar» (antes
//     «Apartar») y «Crear regla». Solo los textos: lo que se procesa no cambia.
//   · Al abrir, la pasada (lo seguro y las reglas: conta_banco_est_pasada). Cada botón confirma con lo hecho (regla 8) y
//     ninguna pestaña esconde filas (regla 7).
//   · BAN2 (13/12): las remesas de GoCardless se casan solas con su payout (la fila, en lo ya casado, con su porqué y los
//     cobros sin factura dichos en la fila) y su comisión sale como gasto propio en «Por aprobar» (FichaComision). Nada
//     nuevo fuera de la maqueta aprobada. La factura mensual de GoCardless manda (Julio, 13/12): con factura del mes, la
//     comisión va en ella (en lo ya casado, «Va en la factura de GoCardless de noviembre (n.º …)», sin nada que aprobar, y si
//     no cuadra se dice con las dos cifras); una aprobada suelta antes de llegar la factura sale arriba en «Por aprobar» como
//     «Cuenta dos veces», con «Quitarla del libro» y su Deshacer.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Download, FileText, Info } from 'lucide-react'
import { CONTA, rutaBancos, rutaConta, rutaFacturarMes } from '@/config/navegacion'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { leerGrupos } from '@/modules/conta/services/estimacionService'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { cambiarRegla, contarPorRevisar, deshacer, encenderPedir, guardarRegla, leerBanco, leerPedir, pasar, procesar, quitarPorLaFactura, type DatosBanco, type LineaProcesar, type Pedir } from '@/modules/conta/services/bancoEstimacionService'
import { eur, fechaEs, type Grupo } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SelectorEjercicio } from './SelectorEjercicio'
import { SinEstimacion } from './SinEstimacion'
import {
  ACCIONES_ABONO, ACCIONES_CARGO, agruparIguales, buscarMovimientos, claveConcepto, claveRegla, comoLoElegido, contar, lineaPedida, ordenarIguales, saludo, sumaDe, correoPedir, pestanaDe, porRevisar, proponer, proveedorDelConcepto, textoAccion, textoCorto, trimestre,
  type Accion, type Iguales, type Marcada, type Movimiento, type Orden, type Pestana, type Revision, type Sugerencia,
} from './banco'
import { AprobarPropuesto, BuscarFactura, FichaAprobar, FichaComision, PedirFactura, ResumenProcesar, type Aprobacion } from './PanelesBanco'
import { comoVa, resultadoEnvio, type PedirComo } from './pedir'
import { conComisiones, dobles, facturaDelMes, mesSinFactura, noCuadra, remesaDe, remesasLeibles, sinFactura, textoDoble, textoEnFactura, textoRemesa, type Comision } from './remesas'
import './estimacion.css'
import './banco.css'

type Abierto =
  | { que: 'resumen' }
  | { que: 'ficha'; mov: Movimiento }
  | { que: 'pedir'; movs: Movimiento[] }
  | { que: 'buscar'; mov: Movimiento; inicial: string[] }
  | { que: 'propuesto' }
  | { que: 'comision'; c: Comision }
  | null

const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: 'sin-casar', nombre: 'Pendientes' }, { id: 'por-aprobar', nombre: 'Por aprobar' }, { id: 'por-regla', nombre: 'Aprobados por regla' },
  { id: 'a-mano', nombre: 'Aprobados a mano' }, { id: 'apartados', nombre: 'No contabilizados' }, { id: 'pedidas', nombre: 'Facturas pedidas' }, { id: 'reglas', nombre: 'Reglas' },
]
const imp = (c: number) => `${c < 0 ? '−' : '+'}${eur(Math.abs(c))}`
const Mono = ({ t }: { t: string }) => <span className="bn-mono" title={t}>{t}</span>
const fechaCorta = (iso: string | null | undefined) => (iso ? fechaEs(iso.slice(0, 10)) : '')

export default function RevisarBancoPage() {
  const e = useEstimacion('gastos')
  const navegar = useNavigate()
  const despacho = useFeatureGate().account?.name ?? 'el despacho'
  const hoy = hoyEnMadrid()
  const [anio, setAnio] = useState(hoyTrimestre(hoy).anio)
  const [t, setT] = useState<1 | 2 | 3 | 4>(hoyTrimestre(hoy).trimestre)
  const { desde, hasta } = trimestre(anio, t)
  const [cuentaId, setCuentaId] = useState<string | null>(null)
  const [pestana, setPestana] = useState<Pestana>('sin-casar')
  const [vuelta, setVuelta] = useState(0)
  const [pasada, setPasada] = useState<string | null>(null)
  const pasadaHecha = useRef<string | null>(null)
  const recargar = () => { setVuelta((v) => v + 1); refrescarCuentasMenu() }

  // La pasada (lo seguro y las reglas), una vez por empresa y trimestre al abrir; después se lee.
  const ambito = `${e.companyId}:${desde}`
  const [listo, setListo] = useState<string | null>(null)
  useEffect(() => {
    if (!e.companyId || !e.accountId || !e.datos || !esEstimacion(e.datos.regimen) || pasadaHecha.current === ambito) return
    pasadaHecha.current = ambito
    // Sin «vivo»: la pasada se hace una vez por ámbito (pasadaHecha) y lo que diga se guarda siempre con su ámbito; si
    // el efecto se limpiara antes de que conteste (otro render), la pantalla se quedaría leyendo para siempre.
    pasar(e.accountId!, e.companyId, desde, hasta).then((r) => { if (r && r.cambios > 0) setPasada(r.texto); setListo(ambito) },
      (err: unknown) => { console.error('[revisar el banco] la pasada no ha salido', err); setListo(ambito) })
  }, [e.companyId, e.accountId, e.datos, ambito, desde, hasta])

  // Conservando lo leído mientras vuelve a leer lo mismo (después de procesar): la pantalla no se vacía y el resultado, con
  // su «Deshacer», sigue a la vista (regla 8).
  const r = useLeerConservando<DatosBanco>(e.accountId && e.companyId && listo === ambito ? () => leerBanco(e.accountId!, e.companyId!, desde, hasta) : null,
    `${ambito}:banco:${listo === ambito ? 'listo' : 'esperando'}:${vuelta}`, `${ambito}:${listo === ambito ? 'listo' : 'esperando'}`)
  const gi = useLeer<Grupo[]>(() => leerGrupos('ingresos'), 'grupos-ingresos')
  const d = r.datos
  // Lo de todas las cuentas y trimestres: el mismo número que el menú.
  const total = useLeer<number>(e.companyId && listo === ambito ? () => contarPorRevisar(e.companyId!) : null, `${ambito}:por-revisar:${vuelta}`)

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="Revisar el banco" />

  const cuenta = d?.cuentas.find((c) => c.id === cuentaId) ?? d?.cuentas[0] ?? null
  return (
    <div className="au au-in bn" data-llena="si">
      <div className="au-ventana">
        <div className="au-cab bn-cab">
          <h1>Revisar el banco</h1>
          <select className="au-control bn-cuenta" aria-label="Cuenta del banco" value={cuenta?.id ?? ''} onChange={(x) => setCuentaId(x.target.value)} disabled={!d || d.cuentas.length === 0}>
            {(d?.cuentas ?? []).map((c) => <option key={c.id} value={c.id}>{c.ultimos ? `··${c.ultimos}  ·  ` : ''}{c.nombre}</option>)}
            {d && d.cuentas.length === 0 && <option value="">Sin cuentas del banco</option>}
          </select>
          <SelectorEjercicio anio={anio} anioDeHoy={hoyTrimestre(hoy).anio} alCambiar={setAnio} />
          <div className="au-seg" role="group" aria-label="Trimestre">
            {([1, 2, 3, 4] as const).map((q) => <button key={q} type="button" aria-pressed={t === q} onClick={() => setT(q)}>{q}T</button>)}
          </div>
          <span className="au-esp" />
          <button type="button" className="au-hb" onClick={() => navegar(`${rutaConta(CONTA.rutas.estModelo130)}?anio=${anio}&t=${t}`)}><FileText aria-hidden="true" />Modelo 130 del {t}T</button>
          <button type="button" className="au-hb" onClick={() => navegar(rutaBancos('subir'))}><Download aria-hidden="true" />Importar extracto</button>
        </div>
        {r.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        {!d && !r.error && <div className="bn-cargando" aria-busy="true">Leyendo el banco…</div>}
        {d && e.datos && e.companyId && (
          <Cuerpo d={d} cuentaId={cuenta?.id ?? null} cuentaTexto={cuenta?.ultimos ? `cuenta ··${cuenta.ultimos}` : 'cuenta'} cuentaNombre={cuenta?.nombre ?? ''}
            companyId={e.companyId} empresa={{ codigo: '', nombre: e.empresa?.razonSocial ?? e.empresa?.nombre ?? '' }} quien={e.quien ?? 'una persona del despacho'}
            despacho={despacho} hoy={hoy} trimestreTxt={`${t}T`} anio={String(anio)} actividades={e.datos.actividades} gruposGastos={e.datos.grupos} gruposIngresos={gi.datos ?? []}
            grupoPorDefecto={e.datos.reglas.actividadPorDefecto} pestana={pestana} setPestana={setPestana} pasada={pasada} quitarPasada={() => setPasada(null)}
            recargar={recargar} navegar={navegar} totalPorRevisar={total.datos} />
        )}
      </div>
    </div>
  )
}

interface PropsCuerpo {
  d: DatosBanco; cuentaId: string | null; cuentaTexto: string; cuentaNombre: string; companyId: string; empresa: { codigo: string; nombre: string }; quien: string; despacho: string
  hoy: string; trimestreTxt: string; anio: string; actividades: NonNullable<ReturnType<typeof useEstimacion>['datos']>['actividades']; gruposGastos: Grupo[]; gruposIngresos: Grupo[]
  grupoPorDefecto: { id: string; grupoGastos: string | null; grupoIngresos: string | null } | null
  pestana: Pestana; setPestana: (p: Pestana) => void; pasada: string | null; quitarPasada: () => void; recargar: () => void; navegar: (to: string) => void; totalPorRevisar: number | null
}

function Cuerpo(p: PropsCuerpo) {
  const { d, companyId } = p
  const movs = useMemo(() => d.movimientos.filter((m) => !p.cuentaId || m.cuentaId === p.cuentaId), [d.movimientos, p.cuentaId])
  const revs = d.revisiones
  const delPeriodo = new Set(movs.map((m) => m.id))
  const comisiones = d.comisiones.filter((c) => delPeriodo.has(c.movimientoId))
  const comisionesPend = comisiones.filter((c) => c.estado === 'por_aprobar').sort((a, b) => b.fecha.localeCompare(a.fecha))
  const comEnFactura = comisiones.filter((c) => c.estado === 'en_factura').sort((a, b) => b.fecha.localeCompare(a.fecha))
  const comDobles = dobles(comisiones, d.facturasGc).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const cont = conComisiones(contar(movs, revs), comisiones)
  const remesaDeMov = remesasLeibles(d.remesas, d.revisiones.values(), d.facturas)
  // BAN2 · Por qué un abono que parece de GoCardless no se ha casado solo (varias remesas, el banco no la nombra, sin facturas).
  const porqueRemesa = (m: Movimiento): string | null => {
    if (m.importe <= 0) return null
    const l = remesaDe(m, d.remesas, d.usadas)
    return l?.tipo === 'no' ? l.porque : l?.tipo === 'casa' ? `${textoRemesa(l.remesa)}: se casará sola al volver a abrir.` : null
  }
  const por = (x: Pestana) => movs.filter((m) => pestanaDe(revs.get(m.id)) === x)
  const sinCasar = por('sin-casar')
  const porAprobar = movs.filter((m) => revs.get(m.id)?.estado === 'por_aprobar')
  const casados = movs.filter((m) => revs.get(m.id)?.estado === 'casado').sort((a, b) => b.fecha.localeCompare(a.fecha))
  const porRegla = por('por-regla')
  const aMano = por('a-mano')
  const apartados = por('apartados')
  const pedidas = movs.filter((m) => { const r = revs.get(m.id); return r?.estado === 'pedida' || (r?.estado === 'por_aprobar' && r.propuesta?.destino === 'recibida') })

  // Lo que propone Sumied para cada sin casar (★), aprendido también de lo que hizo una persona con el mismo concepto.
  const hechas = useMemo(() => d.movimientos.flatMap((m) => {
    const r = d.revisiones.get(m.id)
    if (!r || r.fuente !== 'persona' || !['aprobado', 'apartado'].includes(r.estado) || !r.salida || r.salida === 'factura') return []
    const g = r.otroId ? d.otros.get(r.otroId)?.grupo ?? undefined : undefined
    return [{ clave: claveConcepto(m.concepto), accion: r.salida as Accion, fecha: m.fecha, ...(g ? { grupo: g } : {}) }]
  }), [d])
  const sugerencias = useMemo(() => new Map(sinCasar.filter((m) => d.revisiones.get(m.id)?.estado !== 'pedida').map((m) => [m.id, proponer(m, { facturas: d.facturas, hechas, despacho: d.despacho })] as const)), [sinCasar, d.facturas, d.revisiones, hechas, d.despacho])

  const [acciones, setAcciones] = useState<Map<string, Accion>>(new Map())
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [elegido, setElegido] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<Abierto>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal' | 'rev'; texto: string; deshacer?: { lote?: string; movimientos?: string[] }; soloCorreo?: boolean } | null>(null)
  const [para, setPara] = useState(d.correo ?? '')
  // PED1 · Si el correo puede salir y qué ha pasado con cada uno. Lo que acaba de salir se mira hasta saber cómo ha ido (como mucho dos minutos).
  const [enviar, setEnviar] = useState(true)
  const [seguida, setSeguida] = useState<{ id: string; n: number; vueltas: number } | null>(null)
  const pd = useLeerConservando<PedirComo>(() => leerPedir(companyId), `${companyId}:pedir:${d.peticiones.map((x) => x.id).join()}`, companyId)
  const como = pd.datos
  const deMov = useMemo(() => new Map((como?.peticiones ?? []).map((x) => [x.id, x])), [como])
  // PED1 · Pedidas cuyo correo no ha salido nunca, o ha fallado.
  const sinSalir = pedidas.filter((m) => { const r = revs.get(m.id); const q = r?.estado === 'pedida' && r.peticionId ? deMov.get(r.peticionId) : null; return q?.estado === 'sin_enviar' || q?.estado === 'fallida' })
  const sigue = seguida ? deMov.get(seguida.id) : undefined
  const envio = seguida ? resultadoEnvio(sigue, seguida.n) : null
  const mirarOtraVez = pd.recargar
  useEffect(() => {
    if (!seguida || seguida.vueltas >= 24 || (sigue && sigue.estado !== 'saliendo')) return
    const reloj = setTimeout(() => { mirarOtraVez(); setSeguida((x) => (x ? { ...x, vueltas: x.vueltas + 1 } : x)) }, 5000)
    return () => clearTimeout(reloj)
  }, [seguida, sigue, mirarOtraVez])
  const conectar = () => p.navegar(`${rutaConta('crm')}?ajustes=correo`)
  const [errorEncender, setErrorEncender] = useState<string | null>(null)
  const encender = () => { setErrorEncender(null); setOcupado(true); encenderPedir(companyId).then(() => pd.recargar(), (x: unknown) => setErrorEncender(x instanceof Error ? x.message : String(x))).finally(() => setOcupado(false)) }
  const [extras, setExtras] = useState<Map<string, { grupo?: string; facturas?: string[]; documento?: 'emitida' | 'recibida'; concepto?: string; tercero?: string; nif?: string; actividad?: string | null; proximos?: number | null }>>(new Map())

  // R2 (21/12) · Lo elegido en esta revisión se propone a los iguales que Sumied no sabía qué eran.
  const elegidas = useMemo(() => sinCasar.flatMap((m) => {
    const a = acciones.get(m.id)
    return a ? [{ id: m.id, concepto: m.concepto, fecha: m.fecha, cargo: m.importe < 0, accion: a, grupo: extras.get(m.id)?.grupo ?? null }] : []
  }), [sinCasar, acciones, extras])
  const sugerenciaDe = (m: Movimiento): Sugerencia | null => sugerencias.get(m.id) ?? comoLoElegido(m, elegidas)
  const accionDe = (m: Movimiento): Accion | null => acciones.get(m.id) ?? sugerenciaDe(m)?.accion ?? null
  const marcadasL: Marcada[] = sinCasar.filter((m) => marcadas.has(m.id) && accionDe(m)).map((m) => ({ mov: m, accion: accionDe(m)! }))
  const importeMarcado = marcadasL.reduce((s, x) => s + Math.abs(x.mov.importe), 0)
  const recuento = new Map<string, number>()
  for (const x of marcadasL) recuento.set(textoCorto(x.accion), (recuento.get(textoCorto(x.accion)) ?? 0) + 1)
  // C2 (Julio, 21/12) · «Cargos sin gasto» y «Abonos sin ingreso» dejan «Sin casar» solo con los suyos.
  const [signo, setSigno] = useState<'cargo' | 'abono' | null>(null)
  // Tanda 2 (Julio, 21/12) · R6 buscar; C1 los iguales juntos (encendido por defecto); C3 ordenar por una cabecera.
  const [buscar, setBuscar] = useState('')
  const [agrupar, setAgrupar] = useState(true)
  const [orden, setOrden] = useState<Orden | null>(null)
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set())
  const vista = buscarMovimientos(signo ? sinCasar.filter((m) => (signo === 'cargo') === (m.importe < 0)) : sinCasar, buscar)
  const grupos = (() => { const g = agruparIguales(vista, agrupar); return orden ? ordenarIguales(g, orden) : g })()
  type FilaVista = { clave: string; g: Iguales; m: Movimiento; dentro: boolean; grupo: boolean }
  const filasVista: FilaVista[] = grupos.flatMap((g) => g.movs.length === 1 ? [{ clave: g.movs[0].id, g, m: g.movs[0], dentro: false, grupo: false }]
    : [{ clave: g.clave, g, m: g.movs[0], dentro: false, grupo: true }, ...(abiertos.has(g.clave) ? g.movs.map((m) => ({ clave: m.id, g, m, dentro: true, grupo: false })) : [])])
  const filaSel = filasVista.find((x) => x.clave === elegido) ?? filasVista[0] ?? null
  const sel = filaSel?.m ?? null
  /** A qué movimientos va lo que se decide en la fila elegida: el grupo entero, o ella sola. */
  const destinoSel: Movimiento[] = filaSel ? (filaSel.grupo ? filaSel.g.movs : [filaSel.m]) : []
  const ponerEn = (ms: readonly Movimiento[], a: Accion | '') => {
    setAcciones((mm) => { const n = new Map(mm); for (const m of ms) { if (a) n.set(m.id, a); else n.delete(m.id) } return n })
    if (a) setMarcadas((ss) => { const n = new Set(ss); for (const m of ms) n.add(m.id); return n })
  }
  const marcarEn = (ms: readonly Movimiento[], si: boolean) => setMarcadas((ss) => { const n = new Set(ss); for (const m of ms) { if (si && accionDe(m)) n.add(m.id); else n.delete(m.id) } return n })
  const ordenarPor = (campo: Orden['campo']) => setOrden((o) => (o?.campo === campo ? (o.sube === (campo !== 'importe') ? { campo, sube: !o.sube } : null) : { campo, sube: campo !== 'importe' }))
  const flecha = (campo: Orden['campo']) => (orden?.campo === campo ? (orden.sube ? ' ▲' : ' ▼') : '')
  const ariaOrden = (campo: Orden['campo']) => (orden?.campo === campo ? (orden.sube ? 'ascending' : 'descending') : undefined)
  // R3 · El teclado en «Sin casar».
  const irA = (clave: string) => { setElegido(clave); setTimeout(() => document.querySelector<HTMLElement>(`.bn-tabla tr[data-fila="${CSS.escape(clave)}"]`)?.scrollIntoView({ block: 'nearest' }), 0) }
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    if ((e.target as HTMLElement).closest('input, select, textarea, button, [role="dialog"]')) return
    if (!filaSel) return
    const i = filasVista.indexOf(filaSel)
    const cargo = filaSel.m.importe < 0
    const k = e.key.toLowerCase()
    const hacerCon = (a: Accion) => { e.preventDefault(); ponerEn(destinoSel, a) }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = Math.max(0, Math.min(filasVista.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); if (filasVista[j]) irA(filasVista[j].clave) }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && filaSel.grupo) { e.preventDefault(); setAbiertos((ss) => { const n = new Set(ss); if (e.key === 'ArrowRight') n.add(filaSel.g.clave); else n.delete(filaSel.g.clave); return n }) }
    else if (e.key === ' ') { e.preventDefault(); marcarEn(destinoSel, !destinoSel.every((m) => marcadas.has(m.id))) }
    else if (e.key === 'Enter') { if (marcadasL.length) { e.preventDefault(); setAbierto({ que: 'resumen' }) } }
    else if (k === 'g') hacerCon(cargo ? 'gasto' : 'ingreso')
    else if (k === 'p') hacerCon('personal')
    else if (k === 'n') hacerCon(cargo ? 'no_gasto' : 'no_ingreso')
    else if (k === 'e' && cargo) hacerCon('pedir')
    else if (k === 'f' && !filaSel.grupo) { e.preventDefault(); setAbierto({ que: 'buscar', mov: filaSel.m, inicial: extras.get(filaSel.m.id)?.facturas ?? sugerenciaDe(filaSel.m)?.facturas ?? [] }) }
  }

  const grupoDe = (m: Movimiento): string | null => extras.get(m.id)?.grupo ?? sugerenciaDe(m)?.grupo ?? (m.importe < 0 ? p.grupoPorDefecto?.grupoGastos : p.grupoPorDefecto?.grupoIngresos) ?? null
  const nombreGrupo = (c: string | null | undefined, cargo: boolean) => (c ? `${c} ${(cargo ? p.gruposGastos : p.gruposIngresos).find((g) => g.codigo === c)?.descripcion ?? ''}`.trim() : 'sin grupo')

  async function hacer(f: () => Promise<{ texto: string; deshacer?: { lote?: string; movimientos?: string[] }; tono?: 'ok' | 'rev'; soloCorreo?: boolean }>) {
    setOcupado(true); setAviso(null); setSeguida(null)
    try {
      const x = await f()
      setAviso({ tono: x.tono ?? 'ok', texto: x.texto, deshacer: x.deshacer, soloCorreo: x.soloCorreo })
      setAbierto(null); setMarcadas(new Set()); setAcciones(new Map()); setExtras(new Map())
      p.recargar()
    } catch (err) {
      setAviso({ tono: 'mal', texto: err instanceof Error ? err.message : String(err) })
    } finally { setOcupado(false) }
  }

  const linea = (m: Movimiento, a: Accion): LineaProcesar => {
    const x = extras.get(m.id) ?? {}
    const s = sugerencias.get(m.id)
    const base: LineaProcesar = { movimiento: m.id, accion: a }
    if (a === 'gasto' || a === 'ingreso') return { ...base, grupo: grupoDe(m), concepto: x.concepto ?? null, tercero: x.tercero ?? null, nif: x.nif ?? null, actividad: x.actividad ?? null,
      ...(x.proximos != null && claveRegla(m.concepto, m.importe < 0) ? { proximos: { contiene: claveRegla(m.concepto, m.importe < 0)!, margen: x.proximos } } : {}) }
    if (a === 'buscar') return { ...base, documento: x.documento ?? s?.documento ?? (m.importe < 0 ? 'recibida' : 'emitida'), facturas: x.facturas ?? s?.facturas ?? [] }
    return base
  }

  /** PED1 · Lo que se manda a la base para un correo: además del texto, sus líneas, para el recordatorio. */
  const paraPedir = (movs: Movimiento[], o: { para: string; asunto: string; cuerpo: string; recordatorio: boolean; enviar: boolean; guardarCorreo: boolean }): Pedir => ({
    para: o.para, asunto: o.asunto, cuerpo: o.cuerpo, recordatorio: o.recordatorio, enviar: o.enviar, guardar_correo: o.guardarCorreo, saludo: saludo(p.empresa.nombre), firma: p.despacho, cuenta: p.cuentaTexto,
    lineas: Object.fromEntries(movs.map((m) => [m.id, lineaPedida({ fecha: m.fecha, proveedor: proveedorDelConcepto(m.concepto), importe: m.importe })])),
  })
  /** Enviado: se sigue hasta saber si ha salido, sin «Deshacer» (un correo no vuelve). Guardado: se dice que no ha salido. */
  const trasPedir = (y: { lote: string; texto: string; peticion?: string | null }, n: number, soloCorreo: boolean) => {
    setSeguida(y.peticion ? { id: y.peticion, n, vueltas: 0 } : null)
    return y.peticion ? { texto: y.texto, soloCorreo } : { texto: y.texto, deshacer: { lote: y.lote }, tono: n > 0 ? 'rev' as const : 'ok' as const }
  }

  function procesarMarcadas(sale: boolean) {
    const pedir = marcadasL.filter((x) => x.accion === 'pedir')
    const cuerpoPedir = pedir.length ? correoTexto(pedir.map((x) => x.mov)) : null
    void hacer(async () => {
      const x = await procesar(companyId, marcadasL.map((m) => linea(m.mov, m.accion)), cuerpoPedir ? paraPedir(pedir.map((x) => x.mov), { para: para.trim(), ...cuerpoPedir, recordatorio: true, enviar: sale, guardarCorreo: false }) : null)
      return trasPedir(x, pedir.length, pedir.length === marcadasL.length)
    })
  }
  const correoTexto = (cargos: Movimiento[]) => correoPedir({ razonSocial: p.empresa.nombre, cuenta: p.cuentaTexto, despacho: p.despacho,
    cargos: cargos.map((m) => ({ fecha: m.fecha, proveedor: proveedorDelConcepto(m.concepto), importe: m.importe })) })
  const detalle = (x: Marcada) => {
    if (x.accion === 'gasto' || x.accion === 'ingreso') return `${textoAccion(x.accion)} · Otros ${x.accion === 'gasto' ? 'gastos' : 'ingresos'} ${grupoDe(x.mov) ?? 'sin grupo'}`
    if (x.accion === 'buscar') { const n = (extras.get(x.mov.id)?.facturas ?? sugerencias.get(x.mov.id)?.facturas ?? []).length; return `Buscar la factura${n ? ` · casar con ${n} ${n === 1 ? 'factura' : 'facturas'}` : ' · sin factura elegida'}` }
    return textoAccion(x.accion)
  }

  const vaA = (r: Revision, m: Movimiento) => {
    const cargo = m.importe < 0
    if (r.propuesta?.destino === 'recibida') return `Facturas recibidas · ${r.propuesta.grupo ?? grupoDe(m) ?? ''}`.trim()
    return `${cargo ? 'Otros gastos' : 'Otros ingresos'} · ${r.propuesta?.grupo ?? '—'}`
  }
  const comoAprobado = (r: Revision, m: Movimiento) => {
    const cargo = m.importe < 0
    if (r.otroId) { const o = d.otros.get(r.otroId); return `${cargo ? 'Otros gastos' : 'Otros ingresos'} · ${o?.grupo ?? ''} · otro ${cargo ? 'gasto' : 'ingreso'} n.º ${o?.numero ?? '?'}` }
    if (r.documento === 'recibida') return `Factura recibida ${d.facturas.find((f) => f.id === r.documentoIds[0])?.numero ?? ''}`.trim()
    if (r.salida === 'personal') return 'No contabilizado: es personal'
    if (r.salida === 'no_gasto') return 'No contabilizado: no es un gasto'
    if (r.salida === 'no_ingreso') return 'No contabilizado: no es un ingreso'
    return '—'
  }
  const quitar = (m: Movimiento) => void hacer(async () => ({ texto: await deshacer(companyId, { movimientos: [m.id] }) }))

  const comAMano = comisiones.filter((c) => c.estado === 'aprobado')
  const comApartadas = comisiones.filter((c) => c.estado === 'apartado')
  const quitarComision = (c: Comision) => void hacer(async () => ({ texto: await deshacer(companyId, { comisiones: [c.id] }) }))
  const decidirComision = (c: Comision, accion: 'aprobar' | 'no_gasto', grupo?: string) => void hacer(async () => {
    const y = await procesar(companyId, [], null, [{ comision: c.id, accion, grupo: grupo ?? null }])
    return { texto: y.texto, deshacer: { lote: y.lote } }
  })
  const quitarDobles = (cs: Comision[]) => void hacer(async () => { const y = await quitarPorLaFactura(companyId, cs.map((c) => c.id)); return { texto: y.texto, deshacer: { lote: y.lote } } })
  const nPest: Record<Pestana, number> = { 'sin-casar': sinCasar.length, 'por-aprobar': porAprobar.length + comisionesPend.length + comDobles.length, 'por-regla': porRegla.length, 'a-mano': aMano.length + comAMano.length, apartados: apartados.length + comApartadas.length, pedidas: pedidas.length, reglas: d.reglas.length }

  return (
    <>
      <div className="bn-contadores">
        <button type="button" className="bn-cont" data-tono="rev" aria-pressed={p.pestana === 'sin-casar' && signo === 'cargo'} onClick={() => { p.setPestana('sin-casar'); setSigno(signo === 'cargo' ? null : 'cargo') }}><span>Cargos sin gasto</span><b>{cont.cargosSinGasto.n} <small>· {eur(cont.cargosSinGasto.importe)} €</small></b></button>
        <button type="button" className="bn-cont" data-tono="az" onClick={() => p.setPestana('por-aprobar')}><span>Por aprobar</span><b>{cont.porAprobar.n} <small>· {eur(cont.porAprobar.importe)} €</small></b></button>
        <button type="button" className="bn-cont" data-tono="rev" aria-pressed={p.pestana === 'sin-casar' && signo === 'abono'} onClick={() => { p.setPestana('sin-casar'); setSigno(signo === 'abono' ? null : 'abono') }}><span>Abonos sin ingreso</span><b>{cont.abonosSinIngreso.n} <small>· {eur(cont.abonosSinIngreso.importe)} €</small></b></button>
        <div className="bn-regla"><b>Nada entra en el libro ni en el 130 sin que alguien lo apruebe.</b><span>{p.cuentaNombre} · {p.cuentaTexto} · {movs.length} movimientos del {p.trimestreTxt}</span></div>
      </div>
      {p.totalPorRevisar !== null && (
        <p className="bn-total" role="status" data-prueba="quedan-por-revisar">
          Quedan <b>{p.totalPorRevisar}</b> por revisar en total: {porRevisar(cont)} en esta cuenta y trimestre (la suma de los tres de arriba){p.totalPorRevisar > porRevisar(cont) ? ` y ${p.totalPorRevisar - porRevisar(cont)} en otros trimestres o cuentas` : ''}.
        </p>
      )}
      <div className="bn-pestanas" role="tablist" aria-label="Revisar el banco">
        {PESTANAS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={p.pestana === x.id} onClick={() => p.setPestana(x.id)}>
            {x.nombre} <span className="bn-n" data-fuerte={x.id === 'por-aprobar' && nPest[x.id] > 0 ? 'si' : undefined}>{nPest[x.id]}</span>
          </button>
        ))}
      </div>
      {p.pasada && <div className="au-caja bn-aviso" data-tono="info"><Info className="bn-ic" aria-hidden="true" /><div>{p.pasada}</div><button type="button" className="au-enlace bn-aviso-x" onClick={p.quitarPasada}>Entendido</button></div>}
      {aviso && !(aviso.soloCorreo && envio) && (
        <div className="au-caja bn-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}>
          <span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div>
          {aviso.deshacer && <button type="button" className="au-hb bn-aviso-b" disabled={ocupado} onClick={() => { const dsh = aviso.deshacer!; void hacer(async () => ({ texto: await deshacer(companyId, dsh) })) }}>Deshacer</button>}
          <button type="button" className="au-enlace bn-aviso-x" onClick={() => setAviso(null)}>Cerrar</button>
        </div>
      )}

      {errorEncender && <div className="au-caja bn-aviso" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{errorEncender}</div><button type="button" className="au-enlace bn-aviso-x" onClick={() => setErrorEncender(null)}>Cerrar</button></div>}
      {seguida && envio && (
        <div className="au-caja bn-aviso" data-tono={envio.tono} role={envio.tono === 'mal' ? 'alert' : 'status'} data-prueba="resultado-envio">
          <span className="au-ic">{envio.tono === 'ok' ? '✓' : '!'}</span><div>{envio.texto}</div>
          {envio.tono !== 'info' && <button type="button" className="au-hb bn-aviso-b" onClick={() => { p.setPestana('pedidas'); setSeguida(null); if (aviso?.soloCorreo) setAviso(null) }}>{p.pestana === 'pedidas' ? 'Cerrar' : 'Ver las pedidas'}</button>}
        </div>
      )}

      {p.pestana === 'sin-casar' && (
        <div className="bn-sincasar">
          <div className="bn-lista" onKeyDown={teclas}>
            <div className="bn-barra-sup">
              <label className="au-check"><input type="checkbox" checked={vista.some((m) => sugerenciaDe(m)) && vista.filter((m) => accionDe(m)).every((m) => marcadas.has(m.id))}
                onChange={(x) => setMarcadas(x.target.checked ? new Set(vista.filter((m) => accionDe(m)).map((m) => m.id)) : new Set())} /> Marcar todas las propuestas</label>
              <label className="au-check" title="Los movimientos del mismo concepto, en una fila: lo que eliges en ella vale para todos"><input type="checkbox" data-prueba="agrupar" checked={agrupar}
                onChange={(x) => setAgrupar(x.target.checked)} /> Agrupar iguales</label>
              <input className="au-control bn-buscar" type="search" aria-label="Buscar en el banco" placeholder="Buscar concepto o importe" value={buscar} onChange={(x) => setBuscar(x.target.value)} data-prueba="buscar-banco" />
              {signo && <span className="au-chip" data-tono="az" data-prueba="solo-signo">Solo {signo === 'cargo' ? 'cargos' : 'abonos'} · {vista.length}
                <button type="button" className="au-enlace" onClick={() => setSigno(null)}>Ver todos</button></span>}
              <span className="bn-ayuda" title="↑ ↓ moverse · → ← abrir o cerrar un grupo · G aprobar · P personal · N no es · E pedir la factura · F buscar la factura · Espacio marcar · Intro procesar">
                <kbd>↑</kbd><kbd>↓</kbd> moverse · <kbd>G</kbd> aprobar · <kbd>P</kbd> personal · <kbd>N</kbd> no es · <kbd>E</kbd> pedir · <kbd>F</kbd> factura · <kbd>Espacio</kbd> marca · <kbd>Intro</kbd> procesa</span>
            </div>
            <div className="au-tabla-scroll" tabIndex={0} aria-label="Movimientos pendientes: muévete con las flechas">
              <table className="bn-tabla">
                <thead><tr><th className="au-marca" />
                  <th aria-sort={ariaOrden('fecha')}><button type="button" className="bn-orden" onClick={() => ordenarPor('fecha')}>Fecha{flecha('fecha')}</button></th>
                  <th aria-sort={ariaOrden('concepto')}><button type="button" className="bn-orden" onClick={() => ordenarPor('concepto')}>Concepto del banco{flecha('concepto')}</button></th>
                  <th className="au-num" aria-sort={ariaOrden('importe')}><button type="button" className="bn-orden" onClick={() => ordenarPor('importe')}>Importe{flecha('importe')}</button></th>
                  <th>Por qué lo cree Sumied</th><th>Acción</th></tr></thead>
                <tbody>
                  {vista.length === 0 && sinCasar.length > 0 && <tr><td colSpan={6} className="au-vacia">{buscar.trim() ? `Nada pendiente lleva «${buscar.trim()}».` : `No queda ningún ${signo === 'cargo' ? 'cargo' : 'abono'} pendiente en el ${p.trimestreTxt}.`}</td></tr>}
                  {sinCasar.length === 0 && <tr><td colSpan={6} className="au-vacia">No queda nada pendiente en el {p.trimestreTxt}{movs.length === 0 ? ': no hay movimientos del banco de este trimestre. Tráelos con «Importar extracto».' : '.'}</td></tr>}
                  {filasVista.map((f) => {
                    if (f.grupo) {
                      const ms = f.g.movs
                      const n = ms.length
                      const cargo = f.m.importe < 0
                      const acc = ms.map((m) => accionDe(m))
                      const comun = acc.every((a) => a && a === acc[0]) ? acc[0] : null
                      const ss = ms.map((m) => sugerenciaDe(m))
                      const porque = ss.every((x) => x && x.accion === ss[0]?.accion) ? ss[0]?.porque ?? null : null
                      const conAccion = ms.filter((m) => accionDe(m))
                      const abierto = abiertos.has(f.g.clave)
                      const ops = (cargo ? ACCIONES_CARGO : ACCIONES_ABONO).filter((o) => o !== 'buscar')
                      const primera = fechaEs(ms[0].fecha), ultima = fechaEs(ms[n - 1].fecha)
                      return (
                        <tr key={f.clave} data-fila={f.clave} data-grupo="si" data-clic="si" aria-selected={filaSel?.clave === f.clave} onClick={() => setElegido(f.clave)}>
                          <td className="au-marca" onClick={(x) => x.stopPropagation()}><input type="checkbox" aria-label={`Marcar los ${n} de ${f.m.concepto}`} disabled={conAccion.length === 0}
                            checked={conAccion.length > 0 && conAccion.every((m) => marcadas.has(m.id))} onChange={(x) => marcarEn(ms, x.target.checked)} /></td>
                          <td title={`Del ${primera} al ${ultima}`}>{primera === ultima ? primera : `${primera.slice(0, 5)} – ${ultima.slice(0, 5)}`}</td>
                          <td className="bn-celda-mono">
                            <button type="button" className="bn-abrir" aria-expanded={abierto} aria-label={abierto ? 'Cerrar el grupo' : 'Abrir el grupo'}
                              onClick={(x) => { x.stopPropagation(); setAbiertos((ab) => { const nn = new Set(ab); if (abierto) nn.delete(f.g.clave); else nn.add(f.g.clave); return nn }) }}>{abierto ? '▾' : '▸'}</button>
                            <Mono t={f.m.concepto} /> <span className="au-chip" data-tono="az" data-prueba="cuantos-iguales">× {n}</span>
                          </td>
                          <td className="au-num" data-signo={cargo ? 'cargo' : 'abono'}>{imp(sumaDe(f.g))}</td>
                          <td className="bn-porque">{porque ?? <span className="bn-nada">—</span>}</td>
                          <td onClick={(x) => x.stopPropagation()}>
                            <select className="au-control bn-accion" aria-label={`Acción de los ${n} de ${f.m.concepto}`} value={comun ?? ''}
                              data-prop={comun && ss.every((x) => x?.accion === comun) && ms.every((m) => !acciones.has(m.id)) ? 'si' : undefined}
                              onChange={(x) => ponerEn(ms, x.target.value as Accion | '')}>
                              <option value="">{acc.some(Boolean) && !comun ? 'Distintas…' : 'Elige…'}</option>
                              {ops.map((o) => <option key={o} value={o}>{textoAccion(o, cargo)}{ss.every((x) => x?.accion === o) ? ' ★' : ''}</option>)}
                            </select>
                          </td>
                        </tr>
                      )
                    }
                    const m = f.m
                    const s = sugerenciaDe(m)
                    const a = accionDe(m)
                    const rv = revs.get(m.id)
                    const pedida = rv?.estado === 'pedida' ? comoVa(rv.peticionId ? deMov.get(rv.peticionId) : undefined) : null
                    const ops = m.importe < 0 ? ACCIONES_CARGO : ACCIONES_ABONO
                    const porque = rv?.estado === 'sin_casar' ? rv.porque : s?.porque ?? porqueRemesa(m) ?? null
                    return (
                      <tr key={f.clave} data-fila={f.clave} data-dentro={f.dentro ? 'si' : undefined} data-clic="si" aria-selected={filaSel?.clave === f.clave} onClick={() => setElegido(f.clave)}>
                        <td className="au-marca" onClick={(x) => x.stopPropagation()}><input type="checkbox" aria-label={`Marcar el del ${fechaEs(m.fecha)}`} disabled={!a} checked={marcadas.has(m.id)}
                          onChange={(x) => setMarcadas((ss) => { const n = new Set(ss); if (x.target.checked) n.add(m.id); else n.delete(m.id); return n })} /></td>
                        <td>{fechaEs(m.fecha)}</td>
                        <td className="bn-celda-mono"><Mono t={m.concepto} /></td>
                        <td className="au-num" data-signo={m.importe < 0 ? 'cargo' : 'abono'}>{imp(m.importe)}</td>
                        <td className="bn-porque" title={porque ? undefined : 'Sumied no sabe qué es: elige la acción.'}>{pedida && <span className="au-chip" data-tono={pedida.tono}>{pedida.etiqueta}</span>} {porque ?? <span className="bn-nada">—</span>}</td>
                        <td onClick={(x) => x.stopPropagation()}>
                          <select className="au-control bn-accion" aria-label={`Acción del ${fechaEs(m.fecha)}`} value={a ?? ''} data-prop={a && s?.accion === a && !acciones.has(m.id) ? 'si' : undefined}
                            onChange={(x) => ponerEn([m], x.target.value as Accion | '')}>
                            <option value="">Elige…</option>
                            {ops.map((o) => <option key={o} value={o}>{textoAccion(o, m.importe < 0)}{s?.accion === o ? ' ★' : ''}</option>)}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="bn-barra-inf">
              <b>{marcadasL.length} {marcadasL.length === 1 ? 'marcado' : 'marcados'}</b>{marcadasL.length > 0 && <span className="bn-apoyo"> · {eur(importeMarcado)} €</span>}
              {[...recuento].map(([k, n]) => <span key={k} className="bn-recuento">{k} {n}</span>)}
              <span className="au-esp" />
              <button type="button" className="au-hb" data-tipo="pri" disabled={marcadasL.length === 0} onClick={() => setAbierto({ que: 'resumen' })}>Procesar {marcadasL.length} {marcadasL.length === 1 ? 'marcado' : 'marcados'}…</button>
            </div>
          </div>
          {sel && <PanelLinea m={sel} iguales={destinoSel.length} s={sugerenciaDe(sel)} grupo={grupoDe(sel)} remesa={porqueRemesa(sel)} accion={accionDe(sel)} cuentaTexto={p.cuentaTexto} nombreGrupo={nombreGrupo} facturas={d.facturas}
            ponerAccion={(a) => ponerEn(destinoSel, a)}
            abrirFicha={() => setAbierto({ que: 'ficha', mov: sel })} abrirPedir={() => setAbierto({ que: 'pedir', movs: destinoSel })}
            abrirBuscar={() => setAbierto({ que: 'buscar', mov: sel, inicial: extras.get(sel.id)?.facturas ?? sugerencias.get(sel.id)?.facturas ?? [] })}
            guardarRegla={(regla) => void hacer(async () => ({ texto: await guardarRegla(companyId, regla) }))} ocupado={ocupado} />}
        </div>
      )}

      {p.pestana === 'por-aprobar' && (
        <div className="bn-zona">
          <div className="au-caja bn-cabzona" data-tono="info"><Info className="bn-ic" aria-hidden="true" />
            <div>Sumied ha rellenado estos {porAprobar.length + comisionesPend.length} con lo que ha leído del banco, de una factura, de una regla que solo propone o de la comisión de una remesa de GoCardless. <b>No están en el libro ni en el 130</b> hasta que alguien los apruebe. Si alguno es personal, apártalo.</div>
            <button type="button" className="au-hb" data-tipo="pri" disabled={porAprobar.length + comisionesPend.length === 0} onClick={() => setAbierto({ que: 'propuesto' })}>Aprobar lo propuesto…</button>
          </div>
          <div className="au-tabla-scroll">
            <table className="bn-tabla">
              <thead><tr><th>Fecha</th><th>Concepto del banco</th><th className="au-num">Importe</th><th>Gasto propuesto</th><th>Por qué</th><th /></tr></thead>
              <tbody>
                {porAprobar.length + comisionesPend.length + comDobles.length === 0 && <tr><td colSpan={6} className="au-vacia">Nada por aprobar en el {p.trimestreTxt}.</td></tr>}
                {comDobles.map((c) => {
                  const f = facturaDelMes(c, d.facturasGc)!
                  return (
                    <tr key={c.id} data-doble="si">
                      <td>{fechaEs(c.fecha)}</td><td className="bn-celda-mono"><Mono t={c.concepto} /></td><td className="au-num" data-signo="cargo">{imp(-c.importe)}</td>
                      <td className="bn-corta"><span className="au-chip" data-tono="rev">Cuenta dos veces</span> Aprobada en el libro</td>
                      <td className="bn-porque"><span className="bn-linea" title={textoDoble(f)}>{textoDoble(f)}</span></td>
                      <td className="bn-acc"><button type="button" className="au-enlace" disabled={ocupado} onClick={() => quitarDobles([c])}>Quitarla del libro</button></td>
                    </tr>
                  )
                })}
                {porAprobar.map((m) => {
                  const rv = revs.get(m.id)!
                  return (
                    <tr key={m.id}>
                      <td>{fechaEs(m.fecha)}</td><td className="bn-celda-mono"><Mono t={m.concepto} /></td><td className="au-num" data-signo={m.importe < 0 ? 'cargo' : 'abono'}>{imp(m.importe)}</td>
                      <td className="bn-corta">{rv.fueraMargen && <span className="au-chip" data-tono="rev">Fuera del margen</span>} {vaA(rv, m).replace(/ · (\d\d)$/, ' · ')}<b>{rv.propuesta?.grupo ?? ''}</b> {rv.propuesta?.grupo ? nombreGrupo(rv.propuesta.grupo, m.importe < 0).slice(3) : ''}</td>
                      <td className="bn-porque">{rv.porque}</td>
                      <td className="bn-acc"><button type="button" className="au-enlace" onClick={() => setAbierto({ que: 'ficha', mov: m })}>Revisar y aprobar</button> · <button type="button" className="au-enlace" disabled={ocupado}
                        onClick={() => void hacer(async () => { const x = await procesar(companyId, [{ movimiento: m.id, accion: 'personal' }], null); return { texto: x.texto, deshacer: { lote: x.lote } } })}>Es personal</button></td>
                    </tr>
                  )
                })}
                {comisionesPend.map((c) => (
                  <tr key={c.id} data-comision="si">
                    <td>{fechaEs(c.fecha)}</td><td className="bn-celda-mono"><Mono t={c.concepto} /></td><td className="au-num" data-signo="cargo">{imp(-c.importe)}</td>
                    <td className="bn-corta">Otros gastos · <b>{c.grupo}</b> {nombreGrupo(c.grupo, true).slice(3)}</td>
                    <td className="bn-porque">{c.porque}</td>
                    <td className="bn-acc"><button type="button" className="au-enlace" onClick={() => setAbierto({ que: 'comision', c })}>Revisar y aprobar</button> · <button type="button" className="au-enlace" disabled={ocupado}
                      onClick={() => decidirComision(c, 'no_gasto')}>No es un gasto</button></td>
                  </tr>
                ))}
                <tr className="bn-sep"><td colSpan={6}><b>Pagos y cobros casados con lo que ya está en el libro · {casados.length + comEnFactura.length}</b> — la factura ya la aprobó una persona; esto solo la marca como pagada. No añade nada al libro.</td></tr>
                {casados.map((m) => {
                  const rv = revs.get(m.id)!
                  const f = d.facturas.filter((x) => rv.documentoIds.includes(x.id))
                  const rm = rv.payout ? remesaDeMov.get(rv.payout) : undefined
                  if (rv.payout) {
                    const falta = rm ? sinFactura(rm) : null
                    const com = d.comisiones.find((c) => c.movimientoId === m.id)
                    return (
                      <tr key={m.id} data-remesa="si">
                        <td>{fechaEs(m.fecha)}</td><td className="bn-celda-mono"><Mono t={m.concepto} /></td><td className="au-num" data-signo="abono">{imp(m.importe)}</td>
                        <td className="bn-corta"><button type="button" className="au-enlace" onClick={() => p.navegar(rutaConta(CONTA.rutas.estExpedidas))}>
                          Remesa de GoCardless · {rv.documentoIds.length} {rv.documentoIds.length === 1 ? 'factura expedida' : 'facturas expedidas'}</button></td>
                        <td className="bn-porque">
                          {(() => { const t = `${rm ? textoRemesa(rm) : rv.porque}${com ? ` · comisión ${eur(com.importe)} € ${com.estado === 'por_aprobar' ? 'por aprobar' : com.estado === 'aprobado' ? 'aprobada' : com.estado === 'en_factura' ? 'en la factura de GoCardless' : 'no contabilizada'}` : ''}`; return <span className="bn-linea" title={t}>{t}</span> })()}
                          {falta && <span className="bn-linea bn-falta" title={falta}><span className="au-chip" data-tono="rev">Sin factura</span> {falta}</span>}
                        </td>
                        <td className="bn-acc">{falta && rm && <><button type="button" className="au-enlace" onClick={() => p.navegar(rutaFacturarMes(companyId, mesSinFactura(rm)))}>Ponerle la factura</button> · </>}
                          <button type="button" className="au-enlace" disabled={ocupado} onClick={() => quitar(m)}>Deshacer</button></td>
                      </tr>
                    )
                  }
                  return (
                    <tr key={m.id}>
                      <td>{fechaEs(m.fecha)}</td><td className="bn-celda-mono"><Mono t={m.concepto} /></td><td className="au-num" data-signo={m.importe < 0 ? 'cargo' : 'abono'}>{imp(m.importe)}</td>
                      <td className="bn-corta"><button type="button" className="au-enlace" onClick={() => p.navegar(rutaConta(rv.documento === 'recibida' ? CONTA.rutas.estRecibidas : CONTA.rutas.estExpedidas))}>
                        {f.length > 1 ? `${f.length} facturas ${rv.documento === 'recibida' ? 'recibidas' : 'expedidas'}` : `Factura ${rv.documento === 'recibida' ? 'recibida' : 'expedida'} ${f[0]?.numero ?? ''}`}</button></td>
                      <td className="bn-porque">{rv.porque}</td>
                      <td className="bn-acc"><button type="button" className="au-enlace" disabled={ocupado} onClick={() => quitar(m)}>Deshacer</button></td>
                    </tr>
                  )
                })}
                {comEnFactura.map((c) => {
                  const f = facturaDelMes(c, d.facturasGc)
                  const mal = f ? noCuadra(f) : null
                  return (
                    <tr key={c.id} data-en-factura="si">
                      <td>{fechaEs(c.fecha)}</td><td className="bn-celda-mono"><Mono t={c.concepto} /></td><td className="au-num" data-signo="cargo">{imp(-c.importe)}</td>
                      <td className="bn-corta"><button type="button" className="au-enlace" onClick={() => p.navegar(rutaConta(CONTA.rutas.estRecibidas))}>Factura recibida {f?.factura?.numero ?? ''}</button></td>
                      <td className="bn-porque">
                        <span className="bn-linea" title={f ? textoEnFactura(f) : undefined}>{f ? textoEnFactura(f) : 'Va en la factura de GoCardless del mes'}: no se aprueba aparte.</span>
                        {mal && <span className="bn-linea bn-falta" title={mal}><span className="au-chip" data-tono="rev">No cuadra</span> {mal}</span>}
                      </td>
                      <td className="bn-acc" />
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(p.pestana === 'por-regla' || p.pestana === 'a-mano' || p.pestana === 'apartados') && (
        <Hechos pestana={p.pestana} movs={p.pestana === 'por-regla' ? porRegla : p.pestana === 'a-mano' ? aMano : apartados} revs={revs} reglas={d.reglas} comoAprobado={comoAprobado}
          trimestre={p.trimestreTxt} ocupado={ocupado} quitar={quitar} comisiones={p.pestana === 'a-mano' ? comAMano : p.pestana === 'apartados' ? comApartadas : []}
          otros={d.otros} quitarComision={quitarComision} />
      )}

      {p.pestana === 'pedidas' && (
        <div className="bn-zona">
          {pd.error && <div className="au-caja bn-cabzona" data-tono="mal" role="alert"><span className="au-ic">!</span><div>No se ha podido mirar qué correos han salido: {pd.error}</div></div>}
          {sinSalir.length > 0 && (
            <div className="au-caja bn-cabzona" data-tono="rev" data-prueba="sin-salir"><span className="au-ic">!</span>
              <div><b>{sinSalir.length === 1 ? '1 factura está sin pedir de verdad' : `${sinSalir.length} facturas están sin pedir de verdad`}: su correo no ha salido.</b> No se envía solo: revísalo y envíalo, o descártalo y {sinSalir.length === 1 ? 'vuelve' : 'vuelven'} a «Pendientes».</div>
              <button type="button" className="au-hb" disabled={ocupado} onClick={() => void hacer(async () => ({ texto: await deshacer(companyId, { movimientos: sinSalir.map((m) => m.id) }) }))}>Descartar</button>
              <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado} onClick={() => setAbierto({ que: 'pedir', movs: sinSalir })}>Revisar y enviar</button>
            </div>
          )}
          <div className="au-caja bn-cabzona" data-tono="ok"><CheckCircle2 className="bn-ic" aria-hidden="true" />
            <div><b>Sin duplicados.</b> Cuando llega la factura de un cargo pedido (mismo importe, del proveedor), Sumied <b>completa ese mismo cargo</b> con ella: queda «Por aprobar» con esa factura y, al aprobarla, entra en el libro una sola vez. No se crea otro gasto.</div>
          </div>
          <div className="au-tabla-scroll">
            <table className="bn-tabla">
              <thead><tr><th>Cargo</th><th>Concepto del banco</th><th className="au-num">Importe</th><th>Proveedor</th><th>Preparada</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {pedidas.length === 0 && <tr><td colSpan={7} className="au-vacia">No hay facturas pedidas en el {p.trimestreTxt}.</td></tr>}
                {pedidas.map((m) => {
                  const rv = revs.get(m.id)!
                  const pet = d.peticiones.find((x) => x.id === rv.peticionId)
                  const llego = rv.estado === 'por_aprobar'
                  const va = comoVa(rv.peticionId ? deMov.get(rv.peticionId) : undefined)
                  const f = llego ? d.facturas.find((x) => x.id === rv.propuesta?.documento_id) : null
                  return (
                    <tr key={m.id}>
                      <td>{fechaEs(m.fecha)}</td><td className="bn-celda-mono"><Mono t={m.concepto} /></td><td className="au-num" data-signo="cargo">{imp(m.importe)}</td>
                      <td className="bn-corta">{proveedorDelConcepto(m.concepto)}</td><td>{pet ? fechaCorta(pet.creadaEn) : ''}</td>
                      <td>{llego
                        ? <><span className="au-chip" data-tono="ok">Recibida</span> {f ? `factura ${f.numero}: completa este cargo, por aprobar` : 'completa este cargo, por aprobar'}</>
                        : <><span className="au-chip" data-tono={va.tono}>{va.etiqueta}</span> {va.texto}</>}</td>
                      <td className="bn-acc">{llego
                        ? <button type="button" className="au-enlace" onClick={() => setAbierto({ que: 'ficha', mov: m })}>Revisar y aprobar</button>
                        : <button type="button" className="au-enlace" onClick={() => setAbierto({ que: 'pedir', movs: [m] })}>{va.boton}</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {p.pestana === 'reglas' && <Reglas d={d} nombreGrupo={nombreGrupo} ocupado={ocupado}
        cambiar={(id, a) => void hacer(async () => ({ texto: await cambiarRegla(companyId, id, a) }))} />}

      {abierto?.que === 'resumen' && <ResumenProcesar marcadas={marcadasL} para={para} ponPara={setPara} detalle={detalle} ocupado={ocupado} como={como} enviar={enviar} ponEnviar={setEnviar} alConectar={conectar} alEncender={encender} alProcesar={procesarMarcadas} alCerrar={() => setAbierto(null)} />}
      {abierto?.que === 'ficha' && (() => {
        const m = abierto.mov
        const rv = revs.get(m.id)
        const pr = rv?.estado === 'por_aprobar' ? rv.propuesta : null
        const x = extras.get(m.id) ?? {}
        const factura = pr?.destino === 'recibida' ? d.facturas.find((f) => f.id === pr.documento_id) ?? null : null
        const inicial: Partial<Aprobacion> = {
          grupo: x.grupo ?? pr?.grupo ?? grupoDe(m) ?? undefined, concepto: x.concepto ?? pr?.concepto ?? proveedorDelConcepto(m.concepto).slice(0, 40),
          tercero: x.tercero ?? pr?.tercero ?? proveedorDelConcepto(m.concepto).slice(0, 40), nif: x.nif ?? pr?.nif ?? '', actividad: x.actividad ?? pr?.actividad ?? undefined,
        }
        return <FichaAprobar mov={m} rev={rv} cuenta={p.cuentaTexto} empresa={p.empresa} quien={p.quien} hoy={p.hoy} actividades={p.actividades}
          grupos={m.importe < 0 ? p.gruposGastos : p.gruposIngresos} inicial={inicial} factura={factura} ocupado={ocupado} alCerrar={() => setAbierto(null)}
          alAbrirPantalla={() => p.navegar(rutaConta(m.importe < 0 ? CONTA.rutas.estOtrosGastos : CONTA.rutas.estOtrosIngresos))}
          alPersonal={() => void hacer(async () => { const y = await procesar(companyId, [{ movimiento: m.id, accion: 'personal' }], null); return { texto: y.texto, deshacer: { lote: y.lote } } })}
          alAprobar={(a) => void hacer(async () => {
            const l: LineaProcesar = { movimiento: m.id, accion: rv?.estado === 'por_aprobar' ? 'aprobar' : (m.importe < 0 ? 'gasto' : 'ingreso'), grupo: a.grupo, concepto: a.concepto, tercero: a.tercero, nif: a.nif, actividad: a.actividad,
              ...(a.proximos != null && claveRegla(m.concepto, m.importe < 0) ? { proximos: { contiene: claveRegla(m.concepto, m.importe < 0)!, margen: a.proximos } } : {}) }
            const y = await procesar(companyId, [l], null)
            return { texto: y.texto, deshacer: { lote: y.lote } }
          })} />
      })()}
      {abierto?.que === 'pedir' && (() => {
        const ya = new Set(abierto.movs.map((m) => m.id))
        const otras = sinCasar.filter((m) => !ya.has(m.id) && m.importe < 0 && (sugerencias.get(m.id)?.accion === 'pedir' || revs.get(m.id)?.estado === 'pedida'))
          .map((m) => { const rv = revs.get(m.id); return { mov: m, pedidaEl: rv?.estado === 'pedida' ? (rv.peticionId ? deMov.get(rv.peticionId)?.creadaEn : null)?.slice(0, 10) ?? p.hoy : null } })
        return <PedirFactura cargos={abierto.movs} otras={otras} razonSocial={p.empresa.nombre} cuenta={p.cuentaTexto} despacho={p.despacho} paraInicial={para} hoy={p.hoy} ocupado={ocupado}
          como={como} sinCorreo={!d.correo} alConectar={conectar} alEncender={encender} alCerrar={() => setAbierto(null)}
          alPedir={(o) => void hacer(async () => {
            // PED1 · Los que ya estaban en otro correo salen de él en la base, a la vez.
            const y = await procesar(companyId, o.movimientos.map((id) => ({ movimiento: id, accion: 'pedir' as const })), paraPedir([...abierto.movs, ...otras.map((x) => x.mov)].filter((m) => o.movimientos.includes(m.id)), o))
            return trasPedir(y, o.movimientos.length, true)
          })} />
      })()}
      {abierto?.que === 'buscar' && <BuscarFactura mov={abierto.mov} facturas={d.facturas} inicial={abierto.inicial} anio={p.anio} ocupado={ocupado} alCerrar={() => setAbierto(null)}
        alCasar={(ids) => { const m = abierto.mov; void hacer(async () => { const y = await procesar(companyId, [{ movimiento: m.id, accion: 'buscar', documento: m.importe < 0 ? 'recibida' : 'emitida', facturas: ids }], null); return { texto: y.texto, deshacer: { lote: y.lote } } }) }} />}
      {abierto?.que === 'propuesto' && <AprobarPropuesto filas={porAprobar.map((m) => ({ mov: m, rev: revs.get(m.id)! }))} comisiones={comisionesPend} trimestre={p.trimestreTxt} vaA={vaA} ocupado={ocupado} alCerrar={() => setAbierto(null)}
        alAprobar={(ids, coms) => void hacer(async () => {
          const y = await procesar(companyId, ids.map((id) => ({ movimiento: id, accion: 'aprobar' as const })), null, coms.map((id) => ({ comision: id, accion: 'aprobar' as const })))
          return { texto: y.texto, deshacer: { lote: y.lote } }
        })} />}
      {abierto?.que === 'comision' && (() => {
        const c = abierto.c
        const rm = remesaDeMov.get(c.payout)
        return <FichaComision c={c} remesa={rm ?? null} grupos={p.gruposGastos} ocupado={ocupado} alCerrar={() => setAbierto(null)}
          alAprobar={(g) => decidirComision(c, 'aprobar', g)} alApartar={() => decidirComision(c, 'no_gasto')} />
      })()}
    </>
  )
}

// ── El panel de la derecha: ver o corregir una línea ────────────────────────────────────────────────────────────────

function PanelLinea({ m, iguales, s, grupo, remesa, accion, cuentaTexto, nombreGrupo, facturas, ponerAccion, abrirFicha, abrirPedir, abrirBuscar, guardarRegla, ocupado }: {
  m: Movimiento; iguales: number; s: Sugerencia | null; grupo: string | null; remesa: string | null; accion: Accion | null; cuentaTexto: string; nombreGrupo: (c: string | null | undefined, cargo: boolean) => string; facturas: DatosBanco['facturas']
  ponerAccion: (a: Accion) => void; abrirFicha: () => void; abrirPedir: () => void; abrirBuscar: () => void
  guardarRegla: (r: { contiene: string; signo: 'cargo' | 'abono'; salida: string; grupo: string | null; concepto: string | null }) => void; ocupado: boolean
}) {
  const cargo = m.importe < 0
  // C1 · Con un grupo elegido, lo de aquí vale para los N iguales; «Buscar la factura», no (cada uno tiene la suya).
  const ops = (cargo ? ACCIONES_CARGO : ACCIONES_ABONO).filter((a) => iguales === 1 || a !== 'buscar')
  const clave = claveRegla(m.concepto, cargo)
  // R1 (Julio, 21/12) · La regla sale de lo que hay en la fila: lo elegido por la persona o, si no, lo que propone Sumied.
  // Antes, solo de lo propuesto: lo que Sumied no sabía (casi todo) no se podía guardar como regla.
  const hecha = accion ?? s?.accion ?? null
  const salidaRegla = hecha && ['gasto', 'ingreso', 'personal', 'no_gasto', 'no_ingreso'].includes(hecha) ? hecha : null
  const fs = s?.facturas ? facturas.filter((f) => s.facturas!.includes(f.id)) : []
  const que = (): ReactNode => {
    if (!s && remesa) return <>parece una remesa de GoCardless. {remesa}</>
    if (!s) return <>No sé qué es. Elige qué hacer con él: si es del negocio, apruébalo o busca su factura; si no, apártalo.</>
    if (s.accion === 'gasto' || s.accion === 'ingreso') return <>{cargo ? 'gasto' : 'ingreso'} sin factura · {nombreGrupo(s.grupo, cargo)}.</>
    if (s.accion === 'buscar') return <>{fs.length === 1 ? 'pago de una factura que ya está en el libro' : `pago de ${fs.length} facturas que ya están en el libro`}.</>
    return <>{textoAccion(s.accion, cargo).toLowerCase()}.</>
  }
  const boton = (a: Accion, alPulsar: () => void) => (
    <button key={a} type="button" className="au-hb bn-boton-linea" data-prop={s?.accion === a ? 'si' : undefined} aria-pressed={accion === a} onClick={alPulsar}>{s?.accion === a ? '★ ' : ''}{a === 'pedir' ? 'Pedir la factura al cliente' : textoAccion(a, cargo)}</button>
  )
  return (
    <aside className="bn-lado" aria-label="Ver o corregir esta línea">
      <div className="bn-lado-imp"><b>{imp(m.importe)} €</b><span>{cargo ? 'Cargo' : 'Abono'} del {fechaEs(m.fecha)} · {cuentaTexto}</span></div>
      {iguales > 1 && <p className="au-caja bn-iguales" data-tono="info" data-prueba="panel-iguales">Es el primero de {iguales} iguales: lo que elijas aquí vale para los {iguales}. Abre el grupo para decidir uno a uno.</p>}
      <div className="bn-lado-concepto"><Mono t={m.concepto} /></div>
      <div className="au-caja" data-tono="prop"><span className="au-ic">S</span>
        <div><b>Lo que cree Sumied:</b> {que()}{s && <ul><li>{s.porque}</li></ul>}</div>
      </div>
      <h2>Ver o corregir esta línea</h2>
      <div className="bn-botones-linea">
        {ops.map((a) => boton(a, a === 'pedir' ? abrirPedir : a === 'buscar' ? abrirBuscar : () => ponerAccion(a)))}
      </div>
      {/* R7 (Julio, 21/12) · Aprobar desde el panel marca la acción como en la fila; la ficha, para cambiar grupo o concepto. */}
      {iguales === 1 && <button type="button" className="au-enlace bn-cambiar" data-prueba="cambiar-ficha" onClick={abrirFicha}>Cambiar grupo, concepto o tercero…</button>}
      {salidaRegla && !clave && (
        <section className="bn-siempre">
          <h2>Crear regla</h2>
          <p className="bn-apoyo">Este abono no dice quién lo envía (el ordenante): una regla sin él casaría con todas las transferencias. Decide este abono a mano.</p>
        </section>
      )}
      {salidaRegla && clave && (
        <section className="bn-siempre">
          <h2>Crear regla</h2>
          <p>Cada {cargo ? 'cargo' : 'abono'} de <b>{clave}</b> → <b>proponer {salidaRegla === 'gasto' ? `Otros gastos, grupo ${grupo ?? ''}` : salidaRegla === 'ingreso' ? `Otros ingresos, grupo ${grupo ?? ''}` : textoAccion(salidaRegla as Accion, cargo).toLowerCase()}</b>.</p>
          <p className="bn-apoyo">Solo propone: lo deja «Por aprobar»; no entra en el libro ni en el 130 hasta que una persona lo apruebe.</p>
          <button type="button" className="au-hb" disabled={ocupado || ((salidaRegla === 'gasto' || salidaRegla === 'ingreso') && !grupo)}
            onClick={() => guardarRegla({ contiene: clave, signo: cargo ? 'cargo' : 'abono', salida: salidaRegla, grupo: salidaRegla === 'gasto' || salidaRegla === 'ingreso' ? grupo : null, concepto: null })}>Guardar la regla</button>
        </section>
      )}
    </aside>
  )
}

// ── Aprobados por regla, a mano y apartados ─────────────────────────────────────────────────────────────────────────

function Hechos({ pestana, movs, revs, reglas, comoAprobado, trimestre, ocupado, quitar, comisiones, otros, quitarComision }: {
  pestana: 'por-regla' | 'a-mano' | 'apartados'; movs: Movimiento[]; revs: Map<string, Revision>; reglas: DatosBanco['reglas']; comoAprobado: (r: Revision, m: Movimiento) => string
  trimestre: string; ocupado: boolean; quitar: (m: Movimiento) => void
  /** BAN2 · Las comisiones de GoCardless aprobadas (a mano) o apartadas: también se ven aquí (regla 7). */
  comisiones: Comision[]; otros: DatosBanco['otros']; quitarComision: (c: Comision) => void
}) {
  const cab = pestana === 'por-regla'
    ? <>Lo que casa con una <b>regla que aprobó una persona</b> («Aprobar también los próximos iguales»): mismo concepto, e importe dentro del margen. Entra solo en el libro, y aquí se ve qué regla fue. Lo que se sale del margen no entra: vuelve a «Por aprobar» con su porqué.</>
    : pestana === 'a-mano' ? <>Lo que aprobó una persona del despacho: está en el libro y en el 130, con quién y cuándo. Deshacer lo saca del libro.</>
      : <>Lo no contabilizado: personal y lo que no es gasto ni ingreso. No va al libro. Deshacer lo devuelve a «Pendientes».</>
  return (
    <div className="bn-zona">
      <div className="au-caja bn-cabzona" data-tono={pestana === 'apartados' ? 'info' : 'ok'}><CheckCircle2 className="bn-ic" aria-hidden="true" /><div>{cab}</div></div>
      <div className="au-tabla-scroll">
        <table className="bn-tabla">
          <thead><tr><th>Fecha</th><th>Concepto del banco</th><th className="au-num">Importe</th><th>{pestana === 'apartados' ? 'No contabilizado como' : 'Aprobado como'}</th><th>Por qué</th><th>{pestana === 'por-regla' ? 'Aprobada por' : 'Quién y cuándo'}</th><th /></tr></thead>
          <tbody>
            {movs.length + comisiones.length === 0 && <tr><td colSpan={7} className="au-vacia">Nada aquí en el {trimestre}.</td></tr>}
            {[...comisiones].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((c) => (
              <tr key={c.id} data-comision="si">
                <td>{fechaEs(c.fecha)}</td><td className="bn-celda-mono"><Mono t={c.concepto} /></td><td className="au-num" data-signo="cargo">{imp(-c.importe)}</td>
                <td className="bn-corta">{c.estado === 'aprobado' ? `Otros gastos · ${c.grupo} · otro gasto n.º ${c.otroId ? otros.get(c.otroId)?.numero ?? '?' : '?'}` : 'No contabilizado: no es un gasto'}</td>
                <td className="bn-porque">{c.porque}</td>
                <td className="bn-corta">{c.quien ?? ''} · {fechaCorta(c.cuando)}</td>
                <td className="bn-acc"><button type="button" className="au-enlace" disabled={ocupado} onClick={() => quitarComision(c)}>Deshacer</button></td>
              </tr>
            ))}
            {[...movs].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((m) => {
              const rv = revs.get(m.id)!
              const rg = reglas.find((x) => x.id === rv.reglaId)
              return (
                <tr key={m.id}>
                  <td>{fechaEs(m.fecha)}</td><td className="bn-celda-mono"><Mono t={m.concepto} /></td><td className="au-num" data-signo={m.importe < 0 ? 'cargo' : 'abono'}>{imp(m.importe)}</td>
                  <td className="bn-corta">{comoAprobado(rv, m)}</td><td className="bn-porque">{rv.porque}</td>
                  <td className="bn-corta">{pestana === 'por-regla' ? `Regla ${rg?.numero ?? '?'} · ${rg?.aprobadaPor ?? ''} · ${fechaCorta(rg?.aprobadaEn)}` : `${rv.quien ?? ''} · ${fechaCorta(rv.cuando)}`}</td>
                  <td className="bn-acc"><button type="button" className="au-enlace" disabled={ocupado} onClick={() => quitar(m)}>Deshacer</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Las reglas ──────────────────────────────────────────────────────────────────────────────────────────────────────

function Reglas({ d, nombreGrupo, ocupado, cambiar }: { d: DatosBanco; nombreGrupo: (c: string | null | undefined, cargo: boolean) => string; ocupado: boolean; cambiar: (id: string, a: 'quitar_aprobacion' | 'borrar') => void }) {
  const veces = new Map<string, number>()
  for (const r of d.revisiones.values()) if (r.reglaId) veces.set(r.reglaId, (veces.get(r.reglaId) ?? 0) + 1)
  const entonces = (r: DatosBanco['reglas'][number]) => r.salida === 'gasto' ? `Otros gastos · grupo ${nombreGrupo(r.grupo, true)}` : r.salida === 'ingreso' ? `Otros ingresos · grupo ${nombreGrupo(r.grupo, false)}`
    : r.salida === 'personal' ? 'No contabilizar: es personal' : r.salida === 'no_gasto' ? 'No contabilizar: no es un gasto' : 'No contabilizar: no es un ingreso'
  return (
    <div className="bn-zona">
      <div className="bn-dos">
        <div className="au-caja" data-tono="ok"><CheckCircle2 className="bn-ic" aria-hidden="true" /><div><b>Aprueba sola</b>: la creó una persona al aprobar un movimiento con «Aprobar también los próximos iguales». Lo que encaja (mismo concepto, importe dentro del margen) entra en el libro y sale en «Aprobados por regla». Si el importe se sale del margen, va a «Por aprobar» con su porqué.</div></div>
        <div className="au-caja" data-tono="info"><Info className="bn-ic" aria-hidden="true" /><div><b>Solo propone</b>: la de «Crear regla». Rellena el gasto y lo deja en «Por aprobar»: <b>no entra en el libro ni en el 130 hasta que una persona lo apruebe</b>.</div></div>
      </div>
      <div className="au-tabla-scroll">
        <table className="bn-tabla">
          <thead><tr><th>N.º</th><th>El concepto lleva</th><th>Importe</th><th>Entonces</th><th>Tipo · quién la aprobó</th><th className="au-num">Veces</th><th /></tr></thead>
          <tbody>
            {d.reglas.length === 0 && <tr><td colSpan={7} className="au-vacia">Aún no hay reglas. Se crean al aprobar con «Aprobar también los próximos iguales» o con «Crear regla».</td></tr>}
            {d.reglas.map((r) => (
              <tr key={r.id}>
                <td>{r.numero}</td><td><b>{r.contiene}</b></td>
                <td>{r.importe == null ? 'Cualquier importe' : `${eur(r.importe)} € ± ${String(r.margen).replace('.', ',')} %`}</td>
                <td className="bn-corta">{entonces(r)}</td>
                <td>{r.aprueba ? <><span className="au-chip" data-tono="ok">Aprueba sola</span><br /><span className="bn-apoyo">{r.aprobadaPor} · {fechaCorta(r.aprobadaEn)}</span></> : <span className="au-chip" data-tono="gris">Solo propone</span>}</td>
                <td className="au-num">{veces.get(r.id) ?? 0}</td>
                <td className="bn-acc">{r.aprueba
                  ? <button type="button" className="au-enlace" disabled={ocupado} onClick={() => cambiar(r.id, 'quitar_aprobacion')}>Quitar la aprobación</button>
                  : <button type="button" className="au-enlace" disabled={ocupado} onClick={() => cambiar(r.id, 'borrar')}>Borrar</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
