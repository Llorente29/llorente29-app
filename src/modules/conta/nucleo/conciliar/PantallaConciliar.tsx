// src/modules/conta/nucleo/conciliar/PantallaConciliar.tsx
//
// X29 · «Gestión de extractos bancarios» de ERP10, en la cinta «Conciliar» (Julio, 23/11): la maqueta nucleo_23
// (aprobada) y, de la 23b y la 23c, lo del punto 3 del encargo. Pieza 1 del conciliador, con lo que ya hay en la base:
//   · los bancos a la izquierda (su barra y sus pendientes); los filtros (desde y hasta, por defecto desde el día de
//     inicio; subcuenta, validados y contabilizados sí/no/todos; buscar por concepto o importe; serie de tesorería);
//   · la lista en colores (verde contabilizado, amarillo pendiente, ámbar lo que propone Sumied, gris lo de antes del
//     inicio), con el saldo línea a línea y la columna «Por qué»; el pie con los recuentos y lo marcado;
//   · la barra: Contabilizar los marcados (Intro), Validar (F5), Quitar validación, No contabilizar, Permitir
//     contabilizar, Borrar líneas y Traer el extracto;
//   · la franja verde de lo que Sumied ha conciliado solo hoy («Verlos», «Deshacer alguno») y la ámbar de avisos;
//   · «Datos del movimiento», con el saldo de Sumied frente al del banco;
//   · el panel «Casar con facturas», plegable (Sumied recuerda por persona si está plegado): con UNA factura, como R08.
// Sin frases en pantalla: el porqué, en el title. Lo que no cabe se corta con «…» y el title lo dice entero.
// X30 (pieza 2): la pantalla usa todo el ancho (las listas se estiran; las fichas, no) y lo que sobra va a las columnas de
// texto; «Solo desde 95 %» y los días del aviso, por empresa, en la barra; el porcentaje en «Por qué» y quién concilió
// solo y cuándo; «Reglas (N)» y «＋ Crear regla con este» (VentanasReglas); el «hoy» de la franja, el de Madrid.
// Tanda 3 (Julio, 21/12): K5 «Datos del movimiento» al lado en una ventana baja; K7 casar con varias facturas del mismo
// tercero; K8 la pasada dice cuántos lleva; K9 qué es Validar; C4 «Sin factura» en vez de «Falta». Los asientos no cambian.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { usePestana, useSeVe } from '@/modules/conta/diseno/plantillas'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { desapartar, facturasPendientes, ignorar, leerDatosBancos, type BancoVista, type FacturaPendiente } from '@/modules/conta/services/bancosPantallas'
import { nombreCorto, PROPUESTA_RECALCULADA } from '@/modules/conta/lib/bancosVista'
import { quienEs } from '@/modules/conta/lib/conciliarVista'
import { atajoDeSubcuenta } from '@/modules/conta/lib/asientoNucleo'
import { cuentasDeApunte, localesDeLaCuenta } from '@/modules/conta/services/diarioService'
import { marcasDeLaCuenta, plataformasDeLaCuenta, type Opcion } from '@/modules/conta/services/asientoGeneralService'
import { bancos as nucleo } from '@/modules/conta/services/bancosService'
import { fechaEscrita, fechaVista } from '../ficha/teclas'
import { useUltimo } from '../ficha/useUltimo'
import { Casilla, Ventana } from '../piezas/Ventana'
import { EnLaBarra } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { CasillaLupa } from '../piezas/Lupa'
import { Lineas, type Columna } from '../piezas/Lineas'
import { formatoImporte } from '../piezas/logica'
import { saldoALaFecha } from '../bancos/servicio'
import { casarConVarias, deshacerCasado, facturasEmitidasPendientes, textoDeshecho } from '../bancos/conciliar'
import { emitidasOfrecidas, porQueNo, recibidasOfrecidas, type FacturaEmitidaPendiente } from '../bancos/factura'
import { enPalabras } from '../bancos/seleccion'
import { usePasadaDelAgente } from '../bancos/pasada'
import { FranjaFalloPasada, FranjaPasada } from '../bancos/FranjaPasada'
import { contabilizar, esDeHosteleria, leerFicheroDelExtracto } from '../tesoreria/servicio'
import { queHaceIntro, type LineaEd } from '../tesoreria/tesoreria'
import {
  aplicarHaciaAtras, borrarLineas, borrarRegla, cuentasDeLosBancos, estadoRegla, guardarAjustes, guardarPlegado, guardarRegla, hechoHoy, leerAjustes, leerBanco,
  leerPlegado, leerReglas, pendientesDeLaEmpresa, quitarValidacion, validar,
} from './servicio'
import { fraseDeRegla, mismoTextoDe, reglaDesdeMovimiento, textoDelMovimiento, type ReglaEd } from './reglas'
import { VentanaListaReglas, VentanaRegla } from './VentanasReglas'
import {
  avisos, colorDe, contabilizada, filtrar, pendiente, porQueDe, recuento, saldos, siguientePendiente, textoDelPie, textoHechoHoy, textoMarcados, avisosQueFiltran, soloRapido,
  type Filtros, type Linea, type Rapido, type Tri,
} from './conciliar'
import './conciliar.css'
import { Ban, Check, FileUp, ListPlus, RefreshCw, RotateCcw, Settings2, SquareCheck, Square, Trash2 } from 'lucide-react'
import { useAspectoNuevo } from '@/modules/conta/piel/useAspecto'
import { BarraTeclas } from '@/modules/conta/piel/piezas'
import './conciliarPiel.css'

/** Por debajo de este ancho de la lista (a 1366, unos 790 px), las columnas estrechas: los conceptos, al menos 150 px. */
const ANCHO_ESTRECHA = 1100
/**
 * K5 (Julio, 21/12) · Por debajo de este alto de la ventana (la de Julio, 700 px: un portátil de 768 con la barra del
 * navegador), «Datos del movimiento» no cabe debajo de la lista sin bajar: va al lado, en el panel de la derecha, con una
 * pestaña para él y otra para «Casar con facturas». Con 768 libres (las e2e de 1366 × 768), cabe y se queda debajo.
 */
const ALTO_LATERAL = 760
/** El alto de la ventana, al día. */
function useAltoVentana(): number {
  const [alto, setAlto] = useState(() => (typeof window === 'undefined' ? 1000 : window.innerHeight))
  useEffect(() => { const f = () => setAlto(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return alto
}
const cifra = (cent: number | null | undefined) => (cent === null || cent === undefined ? '' : formatoImporte(cent / 100))
/**
 * K9 (Julio, 21/12) · Validar se confundía con Contabilizar. Validar es «lo ha revisado una persona»: una marca, no
 * un asiento. Lo dice el title del botón, de la casilla y de la columna ✓.
 */
const TITULO_VALIDAR = 'Validar es marcar «revisado por una persona». No contabiliza ni cambia el asiento: para eso, «Contabilizar».'
type Aviso = { texto: string; tono: 'bien' | 'ambar' | 'gris' }
const lineaVacia = (): LineaEd => ({ cuenta: null, concepto: '', local: null, marca: null, plataforma: null })

/** Sí / No / Todos, como los interruptores de ERP10. */
function TresPosiciones({ id, valor, poner, todos = 'Todos' }: { id: string; valor: Tri; poner: (t: Tri) => void; todos?: string }) {
  return (
    <span className="cn-tres" role="group" id={id}>
      {(['no', 'si', 'todos'] as const).map((t) => (
        <button key={t} type="button" aria-pressed={valor === t} onClick={() => poner(t)}>{t === 'no' ? 'No' : t === 'si' ? 'Sí' : todos}</button>
      ))}
    </span>
  )
}

/** Una fecha que se escribe como en ERP10 (12112026, 12/11, 12-11-26…). */
function Fecha({ id, iso, hoy, poner, etiqueta }: { id: string; iso: string; hoy: string; poner: (f: string) => void; etiqueta: string }) {
  const [texto, setTexto] = useState<string | null>(null)
  const fijar = () => { if (texto !== null) { const f = fechaEscrita(texto, hoy); if (f) poner(f); setTexto(null) } }
  return <input id={id} aria-label={etiqueta} value={texto ?? fechaVista(iso)} onChange={(e) => setTexto(e.target.value)} onBlur={fijar}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fijar() } }} />
}

/** X30 · La pastilla de «Por qué» con la lista estrecha: una palabra que cabe entera. */
const pastilla = (p: { texto: string; tono: string }): string => {
  switch (p.tono) {
    case 'regla': return 'Regla'
    case 'factura': return 'Factura'
    case 'memoria': return 'Como'
    case 'falta': return 'Sin fra.'
    case 'otro': return p.texto.startsWith('★') ? '★' : 'Propone'
    case 'solo': return 'Sumied'
    default: return p.texto === 'Liquidación' ? 'Liquid.' : p.texto.split(' · ')[0]
  }
}

/** Un texto que puede no caber: se corta con «…» y el title lo dice entero. */
const Corto = ({ t, className }: { t: string; className?: string }) => <span className={`cn-corto${className ? ` ${className}` : ''}`} title={t}>{t}</span>

export default function PantallaConciliar() {
  const cuentaConta = useCuentaConta()
  const accountId = cuentaConta.accountId ?? ''
  const userId = cuentaConta.userId ?? ''
  const quien = cuentaConta.userName ?? null
  const { activa } = useEmpresas()
  const companyId = activa?.id ?? ''
  const pestana = usePestana()
  const seVe = useSeVe()
  // D2c · La piel nueva (el interruptor de cada persona): los iconos de la barra y las teclas abajo; el resto, su CSS
  // (conciliarPiel.css). Sin él, lo de hoy tal cual (el mismo texto: el signo de siempre delante de cada botón).
  const pielNueva = useAspectoNuevo()
  const ico = (hoy: string, icono: ReactNode): ReactNode => (pielNueva ? icono : hoy)
  const [query, setQuery] = useSearchParams()
  const hoy = hoyEnMadrid()
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const enfocar = (donde: string) => setTimeout(() => document.querySelector<HTMLElement>(`.cn ${donde}`)?.focus(), 0)

  // Lo de la cuenta y la empresa (como Asiento manual, X28): los bancos, el plan, los locales, las marcas y las plataformas.
  const datos = useUltimo(useLeer(accountId && companyId ? () => leerDatosBancos(accountId, companyId) : null, `${accountId}:${companyId}:${vuelta}:datos`).datos, `${accountId}:${companyId}`)
  const base = useUltimo(useLeer(accountId && companyId ? async () => {
    const [cuentas, locales, marcas, plataformas, hosteleria] = await Promise.all([
      cuentasDeApunte(accountId, companyId), localesDeLaCuenta(accountId), marcasDeLaCuenta(accountId), plataformasDeLaCuenta(accountId), esDeHosteleria(companyId)])
    const locs: Opcion[] = [...locales.map((l, i) => ({ id: l.id, codigo: String(i + 1), descripcion: l.nombre })), { id: 'comun', codigo: 'C', descripcion: 'Común a todos los locales' }]
    return { cuentas, locales: locs, marcas, plataformas, hosteleria }
  } : null, `${accountId}:${companyId}:${vuelta}:base`).datos, `${accountId}:${companyId}`)
  const bancos = useMemo(() => (datos?.bancos ?? []).filter((b) => b.cuenta), [datos])
  const banco: BancoVista | null = bancos.find((b) => b.id === query.get('banco')) ?? bancos[0] ?? null
  const cuenta572 = banco?.cuenta ?? null
  const inicio = datos?.corte ?? null
  const serie = 3

  // Los filtros: por defecto, desde el día de inicio de la empresa hasta el final de este año. K2 (Julio, 21/12): la lista
  // abre en lo pendiente (Contabilizados = No); «Todos» lo devuelve todo.
  const [filtros, setFiltros] = useState<Filtros | null>(null)
  const deInicio = useMemo<Filtros>(() => ({ desde: inicio ?? `${hoy.slice(0, 4)}-01-01`, hasta: `${hoy.slice(0, 4)}-12-31`, subcuenta: 'todos', validados: 'todos', contabilizados: 'no', buscar: '' }), [inicio, hoy])
  if (datos && !filtros) setFiltros(deInicio)
  const f = filtros ?? deInicio
  const poner = (x: Partial<Filtros>) => setFiltros({ ...f, ...x })

  const leida = useLeer(banco && filtros ? () => leerBanco(accountId, companyId, banco, f.desde, f.hasta, inicio) : null, `${banco?.id}:${f.desde}:${f.hasta}:${vuelta}`)
  const lectura = useUltimo(leida.datos, `${companyId}:${banco?.id}:${f.desde}:${f.hasta}`)
  const todas = useMemo(() => lectura?.lineas ?? [], [lectura])
  const saldoDe = useMemo(() => { const s = saldos(todas.map((l) => l.m), lectura?.base ?? null); return new Map(todas.map((l, i) => [l.m.id, s[i]])) }, [todas, lectura])
  const cuentas = useUltimo(useLeer(datos ? () => cuentasDeLosBancos(accountId, bancos, inicio) : null, `${companyId}:${bancos.length}:${inicio}:${vuelta}:cuentas`).datos, companyId)
  const hecho = useUltimo(useLeer(companyId ? () => hechoHoy(companyId, hoy) : null, `${companyId}:${hoy}:${vuelta}:hoy`).datos, companyId)
  const [verHoy, setVerHoy] = useState(false)
  // X30 · El umbral y los días del aviso de la empresa, y sus reglas.
  const ajustes = useUltimo(useLeer(accountId && companyId ? () => leerAjustes(accountId, companyId) : null, `${companyId}:${vuelta}:ajustes`).datos, companyId)
  const reglas = useUltimo(useLeer(accountId && companyId ? () => leerReglas(accountId, companyId) : null, `${companyId}:${vuelta}:reglas`).datos, companyId)
  const [ventana, setVentana] = useState<null | { que: 'lista' } | { que: 'regla'; regla: ReglaEd; volver: boolean; atras?: boolean }>(null)
  // X30 · El ancho de la lista: estrecha (a 1366), los dos conceptos se leen y ceden Subcuenta, Nombre, Por qué y Doc.
  const caja = useRef<HTMLDivElement>(null)
  const [anchoLista, setAnchoLista] = useState(0)
  useEffect(() => {
    const e = caja.current
    if (!e) return
    const o = new ResizeObserver(([x]) => setAnchoLista(Math.round(x.contentRect.width)))
    o.observe(e)
    return () => o.disconnect()
  })
  const estrecha = anchoLista > 0 && anchoLista < ANCHO_ESTRECHA
  const nombreRegla = useMemo(() => new Map((reglas ?? []).map((x) => [x.id!, x.contiene])), [reglas])
  const pendientesTodos = useLeer(ventana?.que === 'regla' ? () => pendientesDeLaEmpresa(accountId, companyId) : null, `${companyId}:${vuelta}:${ventana?.que}:pendientes`).datos
  // C2 (Julio, 21/12) · Un aviso pulsado deja la lista solo con esos (los viejos o los pagos sin factura).
  const [rapido, setRapido] = useState<Rapido | null>(null)
  const filas = useMemo(() => {
    const v = filtrar(todas, f)
    const w = rapido ? soloRapido(v, rapido, hoy, ajustes?.dias) : v
    return verHoy && hecho ? w.filter((l) => hecho.movimientos.includes(l.m.id)) : w
  }, [todas, f, verHoy, hecho, rapido, hoy, ajustes?.dias])
  const r = recuento(todas, lectura?.antesFuera ?? 0)

  // Lo elegido y lo marcado.
  const [selId, setSelId] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const sel = filas.findIndex((l) => l.m.id === selId)
  const l: Linea | null = sel >= 0 ? filas[sel] : null
  const m = l?.m ?? null
  const asientos = lectura?.asientos ?? {}
  const marcadas = filas.filter((x) => marcados.has(x.m.id))
  // C1 (Julio, 21/12) · Los iguales: los pendientes a la vista con el mismo texto y signo. El saldo va línea a línea, así
  // que no se reordenan: se cuentan («× N» en el concepto) y se marcan de un golpe.
  const textoDe = useMemo(() => new Map(filas.filter((x) => pendiente(x)).map((x) => [x.m.id, `${x.m.importeCent < 0 ? '-' : '+'}${textoDelMovimiento(x.m)}`])), [filas])
  const cuantosIguales = useMemo(() => { const n = new Map<string, number>(); for (const t of textoDe.values()) n.set(t, (n.get(t) ?? 0) + 1); return n }, [textoDe])
  const igualesDe = (x: Linea | null): Linea[] => { const t = x ? textoDe.get(x.m.id) : undefined; return t && (cuantosIguales.get(t) ?? 0) > 1 ? filas.filter((y) => textoDe.get(y.m.id) === t) : [] }
  const abierto = useRef('')
  useEffect(() => {
    const k = `${banco?.id}`
    if (!lectura || abierto.current === k) return
    abierto.current = k
    const i = siguientePendiente(filas, -1)
    setSelId(filas[i >= 0 ? i : 0]?.m.id ?? null)
  }, [lectura, filas, banco?.id])

  // La línea que se edita («Datos del movimiento»): la suya (lo contabilizado, su asiento; si no, lo que propone Sumied).
  const originalDe = (x: Linea | null): LineaEd => {
    if (!x) return lineaVacia()
    const a = x.m.casado?.asientoId ? asientos[x.m.casado.asientoId] : null
    if (a) return { cuenta: a.cuenta, concepto: a.concepto, local: a.local, marca: a.marca, plataforma: a.plataforma }
    const d = x.m.propuesta?.destino as { concepto?: string } | null | undefined
    return { cuenta: x.subcuenta, concepto: d?.concepto?.trim() || x.m.conceptoLimpio.trim() || x.m.conceptoBanco.trim(), local: null, marca: null, plataforma: null }
  }
  const original = originalDe(l)
  const [ed, setEd] = useState<LineaEd>(lineaVacia())
  const [clave, setClave] = useState('')
  const claveAhora = `${m?.id ?? ''}:${m?.estado ?? ''}:${vuelta}`
  if (claveAhora !== clave) { setClave(claveAhora); setEd(original) }
  const registrosCuenta = useMemo(() => (base?.cuentas ?? []).map((c) => ({ id: c.code, codigo: c.code, descripcion: c.oficial })), [base])
  const nombreDe = (c: string | null) => (c ? registrosCuenta.find((x) => x.codigo === c)?.descripcion ?? datos?.nombres[c] ?? '' : '')
  const plan = useMemo(() => (base?.cuentas ?? []).map((c) => ({ code: c.code, nombre: c.oficial })), [base])
  const digitos = base?.cuentas[0]?.code.length ?? 8
  const escribe = !!l && !l.antes && !contabilizada(l) && l.m.estado !== 'ignorado'
  const enAmbar = escribe && !!ed.cuenta && ed.cuenta === original.cuenta && !!l?.m.propuesta?.destino
  const saldoSumied = useLeer(cuenta572 && m ? () => saldoALaFecha(companyId, cuenta572, m.fecha) : null, `${companyId}:${cuenta572}:${m?.fecha}:${vuelta}:sumied`).datos
  const saldoBanco = m ? saldoDe.get(m.id) ?? null : null

  // El panel «Casar con facturas», plegado o no, de cada persona.
  const [plegado, setPlegado] = useState<boolean | null>(null)
  useEffect(() => { if (accountId && userId) void leerPlegado(accountId, userId).then(setPlegado) }, [accountId, userId])
  const plegar = (x: boolean) => { setPlegado(x); if (accountId && userId) void guardarPlegado(accountId, userId, x).catch(() => undefined) }
  const propuestasFactura = filas.filter((x) => pendiente(x) && x.m.propuesta?.origen === 'factura').length
  // K5 · En una ventana baja, «Datos del movimiento» va al panel de la derecha (si no está plegado), en su pestaña.
  const lateral = useAltoVentana() < ALTO_LATERAL && !plegado
  const [pestanaLado, setPestanaLado] = useState<'datos' | 'casar'>('datos')

  const recargar = () => { setVuelta((v) => v + 1); refrescarCuentasMenu() }
  // B32 · La pasada del agente: la del día al abrir (una vez por empresa y día, como Bancos del aspecto de antes) y
  // «Conciliar ahora». Al acabar, vuelve a leer: la franja verde de lo hecho hoy y los colores de la lista, al día.
  // La frase de lo hecho lee de la lista ya vuelta a leer (el pie y las filas en ámbar): una sola verdad.
  const pasada = usePasadaDelAgente({ accountId, companyId, hoy, alAcabar: () => setVuelta((v) => v + 1), alLanzar: () => setAviso(null),
    vuelta, lista: leida.datos ? { propuestos: r.propuestos, sinContabilizar: r.sinContabilizar } : null, otrosBancos: bancos.length > 1 })
  const hacer = async (que: () => Promise<string>, despues?: () => void) => {
    if (ocupado) return
    setOcupado(true)
    pasada.olvidar()
    try { setAviso({ tono: 'bien', texto: await que() }); despues?.(); recargar() }
    catch (e) {
      const tx = enPalabras(e instanceof Error ? e.message : String(e))
      setAviso({ tono: 'ambar', texto: tx })
      if (tx === PROPUESTA_RECALCULADA) recargar()
    } finally { setOcupado(false) }
  }
  const elegir = (i: number) => { const x = filas[i]; if (x) { setSelId(x.m.id); setTimeout(() => document.querySelector<HTMLElement>(`.cn tr[data-movimiento="${x.m.id}"]`)?.focus(), 0) } }
  const bajar = (desde: number) => { const j = siguientePendiente(filas, desde); if (j >= 0) elegir(j) }
  const objetivo = (fila: Linea | null = l): Linea[] => (marcadas.length ? marcadas : fila ? [fila] : [])

  /** Contabilizar los marcados (o el elegido), uno a uno, como Intro en Asiento manual: lo que propone Sumied, o la subcuenta de la línea. */
  const contabilizarMarcados = (fila: Linea | null = l) => {
    const lista = objetivo(fila).filter((x) => !x.antes && !contabilizada(x) && x.m.estado !== 'ignorado')
    if (lista.length === 0) { setAviso({ tono: 'ambar', texto: 'No hay nada que contabilizar entre lo marcado.' }); return }
    void hacer(async () => {
      let bien = 0, cent = 0
      const no: string[] = []
      for (const x of lista) {
        const linea = x.m.id === m?.id && x.m.id === fila?.m.id ? ed : originalDe(x)
        const i = queHaceIntro(x.m, linea, originalDe(x), cuenta572)
        if (i.que === 'recalcular') { await nucleo.conciliarPendientes(accountId, companyId, hoy); throw new Error(PROPUESTA_RECALCULADA) }
        if (i.que === 'propuesta' || i.que === 'cuenta') {
          try {
            const nombre = `${linea.cuenta} ${nombreDe(linea.cuenta)}`.trim()
            await contabilizar(x.m.id, i.destino, i.que === 'propuesta' ? (x.m.porque ?? x.m.propuesta?.que ?? 'Lo propone Sumied') : `Lo dijiste tú: ${nombre}.`)
            bien++; cent += Math.abs(x.m.importeCent)
          } catch (e) { no.push(`${quienEs(x.m)}: ${enPalabras(e instanceof Error ? e.message : String(e))}`) }
        } else if (i.que === 'nada' && i.porque) no.push(`${quienEs(x.m)}: ${i.porque.replace(/:.*$/, '')}`)
      }
      setMarcados(new Set())
      const hecho = bien === 0 ? 'No se ha contabilizado ninguno.' : `Contabilizados: ${bien === 1 ? '1 movimiento' : `${bien} movimientos`}, ${formatoImporte(cent / 100)} €, en el diario (serie ${serie}).`
      return no.length ? `${hecho} ${no.length === 1 ? 'Uno no' : `${no.length} no`}: ${no.join(' · ')}.` : hecho
    }, () => bajar(fila ? filas.indexOf(fila) : sel))
  }
  const validarMarcados = () => { const ids = objetivo().map((x) => x.m.id); if (ids.length) void hacer(() => validar(ids, quien)) }
  const quitarMarcados = () => { const ids = objetivo().filter((x) => x.validado).map((x) => x.m.id); if (ids.length) void hacer(() => quitarValidacion(ids)); else setAviso({ tono: 'ambar', texto: 'Ninguno de los marcados está validado.' }) }
  const noContabilizar = () => {
    const lista = objetivo().filter((x) => !contabilizada(x) && x.m.estado !== 'ignorado')
    if (!lista.length) { setAviso({ tono: 'ambar', texto: 'Lo marcado ya está contabilizado o sin contabilizar a propósito.' }); return }
    void hacer(async () => { for (const x of lista) await ignorar(x.m.id, 'No contabilizar (Conciliar)'); setMarcados(new Set()); return `No se contabilizará${lista.length === 1 ? '' : 'n'}: ${lista.length === 1 ? '1 movimiento' : `${lista.length} movimientos`}.` })
  }
  const permitir = () => {
    const lista = objetivo().filter((x) => x.m.estado === 'ignorado')
    if (!lista.length) return
    void hacer(async () => { for (const x of lista) await desapartar(x.m.id); setMarcados(new Set()); return `Se puede${lista.length === 1 ? '' : 'n'} contabilizar otra vez: ${lista.length === 1 ? '1 movimiento' : `${lista.length} movimientos`}.` })
  }
  const [confirmaBorrar, setConfirmaBorrar] = useState(false)
  const borrar = () => {
    const ids = objetivo().map((x) => x.m.id)
    if (!ids.length) return
    if (!confirmaBorrar) { setConfirmaBorrar(true); return }
    setConfirmaBorrar(false)
    void hacer(async () => { const t = await borrarLineas(ids, quien); setMarcados(new Set()); return t })
  }
  const deshacer = () => { if (m?.casado) void hacer(async () => textoDeshecho(quienEs(m), await deshacerCasado(m))) }
  const fichero = useRef<HTMLInputElement>(null)
  const leerFichero = (x: File) => {
    if (banco && datos) void hacer(async () => { const r = await leerFicheroDelExtracto(x, banco, datos.bancos, { accountId, companyId, hoy }); pasada.tomar(r.pasada); return r.frase }, () => { abierto.current = '' })
  }

  // El teclado: ↑ ↓ mueven, Espacio marca, Intro contabiliza, F5 valida; en «Datos del movimiento», Intro pasa a la siguiente.
  const enLista = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.altKey || e.metaKey) return
    if ((e.target as HTMLElement).closest('input, button, select')) return
    // La fila con el foco (no la elegida de antes): con ella trabajan ↑ ↓ y Espacio.
    const tr = (e.target as HTMLElement).closest<HTMLElement>('tr[data-movimiento]')
    const i = tr ? filas.findIndex((x) => x.m.id === tr.dataset.movimiento) : sel
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); elegir(Math.max(0, Math.min(filas.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))) }
    else if (e.key === ' ' && filas[i]) { e.preventDefault(); setSelId(filas[i].m.id); alternar(filas[i]) }
  }
  const alternar = (x: Linea) => setMarcados((s) => { const n = new Set(s); if (n.has(x.m.id)) n.delete(x.m.id); else if (!x.antes) n.add(x.m.id); return n })
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if (!seVe() || e.defaultPrevented) return
      if (e.key === 'F5' && !e.ctrlKey) { e.preventDefault(); validarMarcados(); return }
      if (e.key !== 'Escape') return
      if ((e.target as HTMLElement | null)?.closest('[role="dialog"]')) return
      // X30 · Escape cierra antes la ventana de las reglas que esté abierta que la pestaña.
      if (ventana) { e.preventDefault(); setVentana(ventana.que === 'regla' && ventana.volver ? { que: 'lista' } : null); return }
      if (confirmaBorrar) { setConfirmaBorrar(false); return }
      if (pestana?.cerrar) { e.preventDefault(); pestana.cerrar() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const orden = ['#cn-ed-subcuenta', '#cn-ed-concepto', '#cn-ed-local', ...(base?.hosteleria ? ['#cn-ed-marca', '#cn-ed-plataforma'] : [])]
  const pasar = (desde: string) => {
    const j = orden.indexOf(desde)
    if (j < 0 || j >= orden.length - 1) { contabilizarMarcados(); return }
    const ya = document.querySelector<HTMLElement>(`.cn ${orden[j + 1]}`)
    if (ya) ya.focus(); else enfocar(orden[j + 1])
  }
  const tecla = (desde: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.metaKey && !e.defaultPrevented) { e.preventDefault(); if (e.ctrlKey) contabilizarMarcados(); else pasar(desde) }
  }

  if (datos && bancos.length === 0) return <div className="kp-ventana"><p className="kp-aviso" data-tono="ambar">No hay ningún banco con su subcuenta.</p></div>
  if (leida.error && !lectura) return <div className="kp-ventana"><p className="kp-aviso" data-tono="ambar" role="alert">No se han podido leer los movimientos: {enPalabras(leida.error)}</p></div>
  const cargando = !lectura || !base

  // Estrecha (a 1366): sin Nombre ni Doc. (el nombre, al pasar el ratón por la subcuenta; el documento, por la pastilla de
  // «Por qué»); la subcuenta y la pastilla, enteras; lo que sobra, a los dos conceptos. A 1920, como estaban.
  const columnas: Columna[] = [
    { clave: 'marca', titulo: <span className="cn-sr">Marcar</span>, ancho: estrecha ? '22px' : '24px' },
    { clave: 'fecha', titulo: 'Fecha', ancho: '86px' },
    { clave: 'banco', titulo: 'Concepto bancario' },
    { clave: 'asiento', titulo: 'Concepto del asiento' },
    { clave: 'importe', titulo: 'Importe', cifra: true, ancho: '78px' },
    { clave: 'saldo', titulo: 'Saldo', cifra: true, ancho: estrecha ? '86px' : '90px' },
    { clave: 'subcuenta', titulo: 'Subcuenta', ancho: '76px' },
    ...(estrecha ? [] : [{ clave: 'nombre', titulo: 'Nombre', ancho: '12%' }]),
    { clave: 'porque', titulo: 'Por qué', ancho: estrecha ? '66px' : '144px' },
    ...(estrecha ? [] : [{ clave: 'doc', titulo: 'Doc.', ancho: '7%' }]),
    { clave: 'validado', titulo: <span title={`Validado. ${TITULO_VALIDAR}`}>✓</span>, ancho: '22px' },
  ]
  const celda = (x: Linea, c: string): ReactNode => {
    const a = x.m.casado?.asientoId ? asientos[x.m.casado.asientoId] : null
    switch (c) {
      case 'marca': return <input type="checkbox" aria-label={`Marcar ${quienEs(x.m)}`} checked={marcados.has(x.m.id)} disabled={x.antes} tabIndex={-1}
        onClick={(e) => e.stopPropagation()} onChange={() => alternar(x)} />
      case 'fecha': return fechaVista(x.m.fecha)
      case 'banco': {
        const n = cuantosIguales.get(textoDe.get(x.m.id) ?? '') ?? 0
        return <span className="cn-banco-celda"><Corto t={x.m.conceptoBanco.trim() || x.m.conceptoLimpio} />{n > 1 && <span className="cn-iguales" title={`${n} pendientes con este texto: «Marcar iguales» los marca de un golpe`}>× {n}</span>}</span>
      }
      // K6 (Julio, 21/12) · Sin asiento ni propuesta, la columna no repite el concepto del banco: «—». Solo pantalla; lo
      // que se asienta (originalDe) no cambia.
      case 'asiento': {
        const t = (x.m.casado?.asientos && x.m.casado.asientoConcepto) || a?.concepto || (x.m.propuesta?.destino as { concepto?: string } | undefined)?.concepto || (contabilizada(x) ? x.m.conceptoLimpio : '')
        return t ? <Corto t={t} /> : <span className="cn-nada" title="Sin asiento ni propuesta todavía">—</span>
      }
      case 'importe': return <span data-signo={x.m.importeCent < 0 ? 'menos' : undefined}>{x.m.estado === 'ignorado' ? <s>{cifra(x.m.importeCent)}</s> : cifra(x.m.importeCent)}</span>
      case 'saldo': return cifra(saldoDe.get(x.m.id))
      case 'subcuenta': return <span data-cuenta={x.subcuenta ?? undefined} title={x.subcuenta ? `${x.subcuenta} · ${nombreDe(x.subcuenta)}` : undefined}>{x.subcuenta ?? ''}</span>
      case 'nombre': return <Corto t={nombreDe(x.subcuenta).toUpperCase()} />
      case 'porque': {
        const p = porQueDe(x, nombreRegla)
        if (!p) return null
        if (!estrecha) return <span className="cn-porque" data-tono={p.tono} title={p.title}>{p.texto}</span>
        // Estrecha: la pastilla entera, con una palabra; lo que dice entero, su porqué y el documento, en el title.
        const doc = a?.numero ? `Asiento ${a.serie ?? serie}/${a.numero}` : null
        const titulo = [p.title.startsWith(pastilla(p)) ? null : p.texto, p.title, doc].filter(Boolean).join(' · ')
        return <span className="cn-porque" data-tono={p.tono} data-corta="si" title={titulo}>{pastilla(p)}</span>
      }
      case 'doc': return x.m.casado?.asientos ? `${x.m.casado.asientos.length} asientos` : a?.numero ? <span title={`Asiento ${a.serie ?? serie}/${a.numero}`}>{`${a.serie ?? serie}/${a.numero}`}</span> : ''
      case 'validado': return x.validado ? <span title={`Validado${x.m.validado?.quien ? ` por ${x.m.validado.quien}` : ''}`}>✓</span> : ''
      default: return null
    }
  }

  const textoHoy = hecho ? textoHechoHoy(hecho) : null
  const listaAvisos = avisosQueFiltran(avisos(todas, bancos.filter((b) => b.id === banco?.id).map((b) => ({ nombre: nombreCorto(b), leido: b.conexion?.leida ?? b.ultimoExtracto?.subido ?? null })), hoy, ajustes?.dias))
  const activas = (reglas ?? []).filter((x) => x.estado === 'activa').length
  const ponerAjustes = (x: Partial<{ umbral: number; dias: number }>) => { if (ajustes) void hacer(() => guardarAjustes(companyId, { ...ajustes, ...x })) }
  // K3 (Julio, 21/12) · Varios marcados del mismo texto: la regla para todos, con «aplicar hacia atrás» ya marcado.
  const marcadosIguales = marcadas.every((x) => pendiente(x)) && mismoTextoDe(marcadas.map((x) => x.m)) ? marcadas.length : 0
  const crearRegla = () => {
    if (marcadosIguales) {
      const x = marcadas[0]
      setVentana({ que: 'regla', volver: false, atras: true, regla: reglaDesdeMovimiento(x.m, { ...originalDe(x), concepto: '', local: null, marca: null, plataforma: null }) })
      return
    }
    if (m && l && !l.antes) setVentana({ que: 'regla', volver: false, regla: reglaDesdeMovimiento(m, { cuenta: ed.cuenta,
    // El concepto del asiento, solo si es uno escrito (el del banco cambia en cada movimiento: la regla no lo copia).
    concepto: [m.conceptoLimpio.trim(), m.conceptoBanco.trim()].includes(ed.concepto.trim()) ? '' : ed.concepto, local: ed.local, marca: ed.marca, plataforma: ed.plataforma }) })
  }
  const guardarLaRegla = (rg: ReglaEd, atras: boolean, cuantos: number) => {
    const frase = fraseDeRegla(rg, nombreDe)
    const volver = ventana?.que === 'regla' && ventana.volver
    void hacer(async () => {
      const idRegla = await guardarRegla(companyId, rg, atras)
      if (!atras) return `Regla guardada: «${frase}». Mirará lo que entre desde hoy${cuantos ? ` (ahora casaría con ${cuantos === 1 ? '1 pendiente' : `${cuantos} pendientes`})` : ''}.`
      const a = await aplicarHaciaAtras(idRegla, rg, pendientesTodos ?? todas)
      const hecho = `Regla guardada y aplicada hacia atrás: ${a.bien === 1 ? '1 movimiento conciliado' : `${a.bien} movimientos conciliados`}, ${formatoImporte(a.cent / 100)} €, en el diario (serie ${serie}).`
      return a.no.length ? `${hecho} ${a.no.length === 1 ? 'Uno no' : `${a.no.length} no`}: ${a.no.map(enPalabras).join(' · ')}.` : hecho
    }, () => setVentana(volver ? { que: 'lista' } : null))
  }
  const pie = textoDelPie(r, inicio)
  const ip = m ? { ingreso: m.importeCent > 0, cent: m.importeCent } : null
  const marcadosTexto = textoMarcados(marcadas)

  // «Datos del movimiento»: debajo de la lista o, en una ventana baja (K5), en el panel de la derecha.
  const datosMovimiento = (
    <section className="cn-datos" aria-label="Datos del movimiento" data-prueba="datos-movimiento">
      <h2 className="kp-bloque-titulo cn-datos-titulo"><span>Datos del movimiento</span>
        <button type="button" className="cn-enlace" data-boton="crear-regla" disabled={!m || !!l?.antes || ocupado} onClick={crearRegla}
          title="Una regla con lo de este movimiento: a qué va lo que tenga este concepto">＋ Crear regla con este</button>
      </h2>
      <div className="cn-datos-uno">
        <Casilla rotulo="Fecha" htmlFor="cn-ed-fecha" gris><input id="cn-ed-fecha" readOnly tabIndex={-1} value={m ? fechaVista(m.fecha) : ''} /></Casilla>
        <Casilla rotulo="Concepto bancario" htmlFor="cn-ed-banco" gris><input id="cn-ed-banco" readOnly tabIndex={-1} value={m?.conceptoBanco ?? ''} title={m?.conceptoBanco} /></Casilla>
        <Casilla rotulo="Concepto del asiento" htmlFor="cn-ed-concepto" gris={!escribe}>
          <input id="cn-ed-concepto" readOnly={!escribe} value={ed.concepto} title={ed.concepto} onChange={(e) => setEd((x) => ({ ...x, concepto: e.target.value }))} onKeyDown={tecla('#cn-ed-concepto')} />
        </Casilla>
        <Casilla rotulo="Importe" htmlFor="cn-ed-importe" gris><input id="cn-ed-importe" className="kp-num" readOnly tabIndex={-1} value={ip ? cifra(ip.cent) : ''} /></Casilla>
        <Casilla rotulo="Subcuenta" htmlFor="cn-ed-subcuenta" gris={!escribe} ambar={enAmbar}>
          <CasillaLupa id="cn-ed-subcuenta" etiqueta="Subcuenta" registros={registrosCuenta} valor={ed.cuenta} gris={!escribe} ambar={enAmbar}
            resolver={(texto) => { const a = atajoDeSubcuenta(texto, digitos, plan); const c = a.codigo ? registrosCuenta.find((x) => x.codigo === a.codigo) ?? null : null; return { registro: c, abrir: !c } }}
            poner={(x) => setEd((y) => ({ ...y, cuenta: x?.codigo ?? null }))} alIntro={() => pasar('#cn-ed-subcuenta')}
            teclas={(e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); contabilizarMarcados() } else if (e.key === 'Enter') { e.preventDefault(); pasar('#cn-ed-subcuenta') } }} />
        </Casilla>
        <Casilla rotulo="" htmlFor="cn-ed-nombre" gris><input id="cn-ed-nombre" readOnly tabIndex={-1} aria-label="Nombre de la subcuenta" value={nombreDe(ed.cuenta).toUpperCase()} title={nombreDe(ed.cuenta)} /></Casilla>
      </div>
      <div className="cn-datos-dos" data-hosteleria={base?.hosteleria ? 'si' : undefined}>
        <Casilla rotulo="Local" htmlFor="cn-ed-local" gris={!escribe}>
          <CasillaLupa id="cn-ed-local" etiqueta="Local" registros={base?.locales ?? []} valor={ed.local} gris={!escribe} vista={(x) => x.descripcion}
            poner={(x) => setEd((y) => ({ ...y, local: x?.id ?? null }))} alIntro={() => pasar('#cn-ed-local')} teclas={tecla('#cn-ed-local')} />
        </Casilla>
        {base?.hosteleria && <>
          <Casilla rotulo="Marca" htmlFor="cn-ed-marca" gris={!escribe}>
            <CasillaLupa id="cn-ed-marca" etiqueta="Marca" registros={base.marcas} valor={ed.marca} gris={!escribe} vista={(x) => x.descripcion}
              poner={(x) => setEd((y) => ({ ...y, marca: x?.id ?? null }))} alIntro={() => pasar('#cn-ed-marca')} teclas={tecla('#cn-ed-marca')} />
          </Casilla>
          <Casilla rotulo="Plataforma" htmlFor="cn-ed-plataforma" gris={!escribe}>
            <CasillaLupa id="cn-ed-plataforma" etiqueta="Plataforma" registros={base.plataformas} valor={ed.plataforma} gris={!escribe} vista={(x) => x.descripcion}
              poner={(x) => setEd((y) => ({ ...y, plataforma: x?.id ?? null }))} alIntro={() => pasar('#cn-ed-plataforma')} teclas={tecla('#cn-ed-plataforma')} />
          </Casilla>
        </>}
        <Casilla rotulo="Validar" htmlFor="cn-ed-validar" title={TITULO_VALIDAR}>
          <input id="cn-ed-validar" type="checkbox" checked={!!l?.validado} disabled={!l || ocupado}
            onChange={() => { if (l) void hacer(() => (l.validado ? quitarValidacion([l.m.id]) : validar([l.m.id], quien))) }} />
        </Casilla>
        <Casilla rotulo="Saldo Sumied" htmlFor="cn-saldo-sumied" gris><input id="cn-saldo-sumied" className="kp-num" readOnly tabIndex={-1} value={cifra(saldoSumied)} /></Casilla>
        <Casilla rotulo="Saldo del banco" htmlFor="cn-saldo-banco" gris><input id="cn-saldo-banco" className="kp-num" readOnly tabIndex={-1} value={cifra(saldoBanco)} /></Casilla>
        <Casilla rotulo="Cuadra" htmlFor="cn-cuadra" gris ambar={saldoSumied !== null && saldoSumied !== undefined && saldoBanco !== null && saldoSumied !== saldoBanco}>
          <input id="cn-cuadra" readOnly tabIndex={-1} className="cn-cuadra"
            value={saldoSumied === null || saldoSumied === undefined || saldoBanco === null ? '' : saldoSumied === saldoBanco ? '✓' : '✗'}
            title={saldoSumied !== null && saldoSumied !== undefined && saldoBanco !== null && saldoSumied !== saldoBanco ? `Sumied ${cifra(saldoSumied)} y el banco ${cifra(saldoBanco)}: no cuadran` : undefined} />
        </Casilla>
      </div>
    </section>
  )

  const barra = (
    <div className="kp-barra cn-barra" role="toolbar" aria-label="La barra" data-pieza="barra">
      <EnLaBarra hueco="accion"><button type="button" className="cn-principal" data-boton="contabilizar" disabled={ocupado} onClick={() => contabilizarMarcados()} title="Contabiliza los marcados (o el elegido) en el diario, serie 3">
        {ico('✔ ', <Check aria-hidden="true" />)}Contabilizar {marcadas.length ? 'los marcados' : 'el elegido'} <kbd>Intro</kbd>
      </button></EnLaBarra>
      <button type="button" data-boton="validar" disabled={ocupado} onClick={validarMarcados} title={TITULO_VALIDAR}>{ico('☑ ', <SquareCheck aria-hidden="true" />)}Validar <kbd>F5</kbd></button>
      {/* K4 (Julio, 21/12) · «Quitar validación» y «Permitir contabilizar», solo cuando lo marcado lo admite. */}
      {objetivo().some((x) => x.validado) && <button type="button" data-boton="quitar-validacion" disabled={ocupado} onClick={quitarMarcados}>{ico('☐ ', <Square aria-hidden="true" />)}Quitar validación</button>}
      {igualesDe(l).length > 1 && <button type="button" data-boton="marcar-iguales" disabled={ocupado}
        title="Marca los pendientes con el mismo texto que el elegido: luego, «Crear regla para estos» o «Contabilizar los marcados»"
        onClick={() => setMarcados(new Set(igualesDe(l).map((x) => x.m.id)))}>Marcar iguales ({igualesDe(l).length})</button>}
      <button type="button" data-boton="crear-regla-barra" disabled={ocupado || (!marcadosIguales && (!m || !!l?.antes))} onClick={crearRegla}
        title={marcadosIguales ? 'Una regla para los marcados: los que tengan este texto irán siempre a la misma subcuenta, y se aplica ya a estos' : 'Una regla con lo de este movimiento: a qué va lo que tenga este concepto'}>
        {ico('＋ ', <ListPlus aria-hidden="true" />)}{marcadosIguales ? `Crear regla para estos ${marcadosIguales}` : 'Crear regla'}
      </button>
      <span className="cn-sep" aria-hidden="true" />
      <button type="button" data-boton="no-contabilizar" disabled={ocupado} onClick={noContabilizar}>{ico('⊘ ', <Ban aria-hidden="true" />)}No contabilizar</button>
      {objetivo().some((x) => x.m.estado === 'ignorado') && <button type="button" data-boton="permitir" disabled={ocupado} onClick={permitir}>{ico('↺ ', <RotateCcw aria-hidden="true" />)}Permitir contabilizar</button>}
      <span className="cn-sep" aria-hidden="true" />
      <button type="button" data-boton="traer" disabled={ocupado} onClick={() => fichero.current?.click()} title="Norma 43 o Excel">{ico('⇪ ', <FileUp aria-hidden="true" />)}Traer el extracto</button>
      <input ref={fichero} type="file" hidden accept=".n43,.q43,.aeb,.txt,.csv,.xls,.xlsx,text/plain,text/csv" aria-label="Fichero del extracto" data-prueba="fichero-extracto"
        onChange={(e) => { const x = e.target.files?.[0]; if (x) leerFichero(x); e.target.value = '' }} />
      <button type="button" data-boton="conciliar-ahora" disabled={pasada.pasando} onClick={pasada.conciliarAhora}
        title="Sumied mira lo pendiente de todos los bancos: casa lo seguro y te propone el resto, en ámbar">
        {ico('⟳ ', <RefreshCw aria-hidden="true" />)}{pasada.pasando ? 'Conciliando…' : 'Conciliar ahora'}
      </button>
      <span className="cn-sep" aria-hidden="true" />
      <button type="button" data-boton="reglas" disabled={ocupado} onClick={() => setVentana({ que: 'lista' })} title="Las reglas del banco: cuántas veces ha saltado cada una, corregirlas, apagarlas o borrarlas">{ico('⚙ ', <Settings2 aria-hidden="true" />)}Reglas ({activas})</button>
      {m?.casado && <button type="button" data-boton="deshacer" disabled={ocupado} onClick={deshacer} title="Lo quita del diario y vuelve a estar sin contabilizar">Deshacer</button>}
      <span className="cn-sep cn-sep-borrar" aria-hidden="true" />
      <button type="button" data-boton="borrar" disabled={ocupado} onClick={borrar} data-confirma={confirmaBorrar ? 'si' : undefined}>
        {confirmaBorrar ? `¿Borrar ${objetivo().length === 1 ? 'la línea' : `las ${objetivo().length}`}? Sí, borrar` : <>{ico('🗑 ', <Trash2 aria-hidden="true" />)}Borrar líneas</>}
      </button>
      {aviso && <div className="kp-barra-aviso"><span className="kp-aviso" data-tono={aviso.tono} role="status" title={aviso.texto} data-prueba="aviso-conciliar">{aviso.texto}</span></div>}
    </div>
  )

  return (
    <div className="cn" data-prueba="conciliar-nucleo" aria-busy={cargando || undefined}>
      <Ventana id="cn" titulo="Gestión de extractos bancarios" pestanas={[]} alCerrar={pestana?.cerrar}>
        {barra}
        <FranjaPasada pasada={pasada} />
        <FranjaFalloPasada pasada={pasada} />
        {textoHoy && (
          <p className="cn-franja" data-tono="verde" data-prueba="hecho-hoy">
            <span>✔ {textoHoy}</span>
            <button type="button" className="cn-enlace" onClick={() => { if (!verHoy) poner({ contabilizados: 'todos' }); setVerHoy((v) => !v); setAviso(null) }} aria-pressed={verHoy}>{verHoy ? 'Ver todos' : 'Verlos'}</button>
            <button type="button" className="cn-enlace" onClick={() => { poner({ contabilizados: 'todos' }); setVerHoy(true); setAviso({ tono: 'gris', texto: 'Elige el que quieras deshacer y pulsa «Deshacer» en la barra.' }) }}>Deshacer alguno</button>
          </p>
        )}
        {listaAvisos.length > 0 && (
          <p className="cn-franja" data-tono="ambar" data-prueba="avisos">
            {listaAvisos.map((x) => x.rapido
              ? <button key={x.texto} type="button" className="cn-aviso-filtro" data-rapido={x.rapido} aria-pressed={rapido === x.rapido}
                  title={rapido === x.rapido ? 'Volver a ver toda la lista' : 'Ver solo estos'} onClick={() => setRapido(rapido === x.rapido ? null : x.rapido)}>⚠ {x.texto}</button>
              : <span key={x.texto}>⚠ {x.texto}</span>)}
            {rapido && <button type="button" className="cn-enlace" data-prueba="quitar-rapido" onClick={() => setRapido(null)}>Ver todos</button>}
          </p>
        )}
        <div className="cn-cuerpo" data-plegado={plegado ? 'si' : undefined} data-lateral={lateral ? 'si' : undefined}>
          <nav className="cn-bancos" aria-label="Bancos">
            {bancos.map((b) => {
              const c = cuentas?.[b.id]
              const leido = b.conexion?.leida
              return (
                <button key={b.id} type="button" className="cn-banco" aria-current={b.id === banco?.id ? 'true' : undefined} data-banco={b.id}
                  onClick={() => { const p = new URLSearchParams(query); p.set('banco', b.id); setQuery(p, { replace: true }); abierto.current = ''; setMarcados(new Set()); setAviso(null); setRapido(null) }}>
                  <strong className="cn-corto" title={nombreCorto(b)}>{nombreCorto(b)}</strong>
                  <span className="cn-banco-cuenta">{b.cuenta}</span>
                  <span className="cn-banco-estado">{b.conexion ? `conectado${leido ? ` · leído ${leido.slice(0, 10) === hoy ? 'hoy' : fechaVista(leido.slice(0, 10)).slice(0, 5)} ${new Date(leido).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}` : ''}`
                    : b.ultimoExtracto ? `extracto subido el ${fechaVista(b.ultimoExtracto.subido.slice(0, 10)).slice(0, 5)}` : 'sin extracto'}</span>
                  {c && <span className="cn-barrita" aria-hidden="true"><span style={{ width: `${c.total ? Math.round((c.contabilizadas / c.total) * 100) : 100}%` }} /></span>}
                  {c && <span className="cn-banco-cuantos">{c.pendientes === 0 ? 'al día' : <>{c.contabilizadas} de {c.total} · <b>{c.pendientes} {c.pendientes === 1 ? 'pendiente' : 'pendientes'}</b></>}</span>}
                </button>
              )
            })}
          </nav>
          <div className="cn-centro">
            <div className="cn-filtros">
              <Casilla rotulo="Desde · Hasta" htmlFor="cn-desde" className="cn-fechas">
                <Fecha id="cn-desde" etiqueta="Desde" iso={f.desde} hoy={hoy} poner={(x) => poner({ desde: x })} />
                <Fecha id="cn-hasta" etiqueta="Hasta" iso={f.hasta} hoy={hoy} poner={(x) => poner({ hasta: x })} />
              </Casilla>
              <Casilla rotulo="Subcuenta" htmlFor="cn-f-subcuenta"><TresPosiciones id="cn-f-subcuenta" valor={f.subcuenta} poner={(x) => poner({ subcuenta: x })} todos="Todas" /></Casilla>
              <Casilla rotulo="Validados" htmlFor="cn-f-validados"><TresPosiciones id="cn-f-validados" valor={f.validados} poner={(x) => poner({ validados: x })} /></Casilla>
              <Casilla rotulo="Contabilizados" htmlFor="cn-f-contabilizados"><TresPosiciones id="cn-f-contabilizados" valor={f.contabilizados} poner={(x) => poner({ contabilizados: x })} /></Casilla>
              <Casilla rotulo="Buscar (concepto, importe)" htmlFor="cn-buscar" className="cn-buscar">
                <input id="cn-buscar" value={f.buscar} onChange={(e) => poner({ buscar: e.target.value })} title={f.buscar || undefined} />
              </Casilla>
              <Casilla rotulo="Serie de tesorería" htmlFor="cn-serie" gris><input id="cn-serie" readOnly tabIndex={-1} value={`${serie} · TESORERÍA`} /></Casilla>
            </div>
            <div className="cn-lista" ref={caja} onKeyDown={enLista} data-estrecha={estrecha ? 'si' : undefined}>
              {cargando ? <p className="cn-cargando" aria-busy="true">Leyendo los movimientos…</p> : (
                <Lineas etiqueta="Movimientos del extracto" columnas={columnas} filas={filas} celda={celda} elegida={sel >= 0 ? sel : null}
                  alElegir={(i) => setSelId(filas[i]?.m.id ?? null)} alIntro={(i) => { setSelId(filas[i]?.m.id ?? null); contabilizarMarcados(filas[i] ?? null) }}
                  claseFila={(x) => ({ 'data-movimiento': x.m.id, 'data-color': colorDe(x), 'data-marcado': marcados.has(x.m.id) ? 'si' : undefined, 'data-contabilizado': contabilizada(x) ? 'si' : undefined })}
                  vacia="No hay movimientos con estos filtros."
                  suma={(
                    <div className="cn-pie" data-prueba="pie">
                      <span className="cn-pie-cuenta">{pie.map((t, i) => <span key={t} data-parte={i}>{t}</span>)}</span>
                      {marcadosTexto && <strong data-prueba="marcados">{marcadosTexto}</strong>}
                    </div>
                  )} />
              )}
            </div>
            {!lateral && datosMovimiento}
          </div>
          {plegado ? (
            <button type="button" className="cn-panel-plegado" onClick={() => plegar(false)} data-prueba="casar-plegado" aria-expanded="false"
              title="Desplegar «Casar con facturas»">‹ Casar con facturas · {propuestasFactura === 1 ? '1 propuesta' : `${propuestasFactura} propuestas`}</button>
          ) : (
            <CasarConFacturas l={l} companyId={companyId} accountId={accountId} hoy={hoy} ocupado={ocupado}
              plegar={() => plegar(true)} hacer={(q) => hacer(q, () => bajar(sel))}
              lado={lateral ? { pestana: pestanaLado, poner: setPestanaLado, datos: datosMovimiento } : null} />
          )}
        </div>
        {pielNueva && <BarraTeclas teclas={[['↑ ↓', 'moverse'], ['Espacio', 'marca'], ['Intro', 'contabiliza'], ['F5', 'valida'], ['F4', 'lupa'], ['Esc', 'cerrar']]}
          derecha={banco ? `${nombreCorto(banco)} · ${banco.cuenta} · Serie ${serie} Tesorería` : undefined} />}
      </Ventana>
      {ventana?.que === 'regla' && (
        <VentanaRegla key={ventana.regla.id ?? `${m?.id}`} inicial={ventana.regla} atrasInicial={ventana.atras} pendientes={pendientesTodos ?? null} bancos={bancos} cuentas={registrosCuenta} nombreDe={nombreDe}
          base={base ? { locales: base.locales, marcas: base.marcas, plataformas: base.plataformas, hosteleria: base.hosteleria } : null} ocupado={ocupado}
          alGuardar={guardarLaRegla} alCerrar={() => setVentana(ventana.volver ? { que: 'lista' } : null)} />
      )}
      {ventana?.que === 'lista' && (
        <VentanaListaReglas reglas={reglas ?? null} nombreDe={nombreDe} bancos={bancos} ocupado={ocupado}
          ajustes={(
            // K4 (Julio, 21/12) · Los ajustes de la empresa, aquí y no en la barra.
            <div className="cn-dlg-ajustes" data-prueba="ajustes-conciliar">
            <label className="cn-umbral" title="Desde este porcentaje Sumied concilia solo lo que propone por una regla o por lo de antes; por debajo, lo propone en ámbar. Lo seguro (99 %) siempre.">
              Solo desde
              <select id="cn-umbral" data-prueba="umbral" value={ajustes?.umbral ?? 95} disabled={!ajustes || ocupado} onChange={(e) => ponerAjustes({ umbral: Number(e.target.value) })}>
                {[80, 85, 90, 95, 97, 99, 100].map((v) => <option key={v} value={v}>{v} %</option>)}
              </select>
            </label>
            <label className="cn-umbral" title="Avisa de lo que lleva más de estos días sin conciliar">
              Aviso a
              <select id="cn-dias" data-prueba="dias-aviso" value={ajustes?.dias ?? 10} disabled={!ajustes || ocupado} onChange={(e) => ponerAjustes({ dias: Number(e.target.value) })}>
                {[3, 5, 7, 10, 15, 20, 30].map((v) => <option key={v} value={v}>{v} días</option>)}
              </select>
            </label>
            </div>
          )}
          corregir={(x) => setVentana({ que: 'regla', regla: x, volver: true })}
          cambiarEstado={(x, e) => void hacer(async () => { await estadoRegla(x.id!, e); return `Regla «${x.contiene}» ${e === 'apagada' ? 'apagada: ya no propone nada' : 'encendida'}.` })}
          borrar={(x) => void hacer(async () => { await borrarRegla(x.id!); return `Regla «${x.contiene}» borrada.` })}
          alCerrar={() => setVentana(null)} />
      )}
    </div>
  )
}

/**
 * El panel «Casar con facturas» (maqueta 23b). K7 (Julio, 21/12): con una o VARIAS facturas del mismo tercero (un pago
 * agrupado de un proveedor), cada una por lo que le queda; con una sola, lo de siempre. Se marcan con la casilla; la
 * propuesta del motor (una o varias) sale ya marcada. K5: en una ventana baja, el panel lleva también «Datos del
 * movimiento», en su pestaña (`lado`).
 */
function CasarConFacturas({ l, companyId, accountId, hoy, ocupado, plegar, hacer, lado }: {
  l: Linea | null; companyId: string; accountId: string; hoy: string; ocupado: boolean
  plegar: () => void; hacer: (q: () => Promise<string>) => void
  lado: { pestana: 'datos' | 'casar'; poner: (p: 'datos' | 'casar') => void; datos: ReactNode } | null
}) {
  const m = l && pendiente(l) ? l.m : null
  const entra = (m?.importeCent ?? 0) > 0
  const recibidas = useLeer(m && !entra ? () => facturasPendientes(companyId) : null, `${companyId}:${m?.id}:recibidas`)
  const emitidas = useLeer(m && entra ? () => facturasEmitidasPendientes(accountId, companyId, hoy) : null, `${companyId}:${m?.id}:emitidas`)
  const [texto, setTexto] = useState('')
  // Las marcadas por la persona en este movimiento; null, las que propone el motor.
  const [elegidas, setElegidas] = useState<{ mov: string; ids: string[] } | null>(null)
  // K1 (21/12) · Sin el tercero en el banco, solo las de importe exacto y fecha cercana, avisadas; la que propone el
  // motor se ofrece siempre (arriba), aunque no la nombre.
  const ofrecidas = !m ? { lista: [], deOtro: false } : entra ? emitidasOfrecidas(m, emitidas.datos ?? [], texto) : recibidasOfrecidas(m, recibidas.datos ?? [], texto)
  const propuestas = ((m?.propuesta?.destino as { facturas?: { id: string }[] } | undefined)?.facturas ?? []).map((x) => x.id)
  const todas: (FacturaPendiente | FacturaEmitidaPendiente)[] = (entra ? emitidas.datos : recibidas.datos) ?? []
  const ids = elegidas && elegidas.mov === m?.id ? elegidas.ids : propuestas.filter((x) => todas.some((f) => f.id === x))
  const marcadas = ids.map((x) => todas.find((f) => f.id === x)).filter((f): f is FacturaPendiente | FacturaEmitidaPendiente => !!f)
  // Las marcadas, arriba y siempre (aunque lo buscado no las lleve); luego, las ofrecidas, hasta seis.
  const lista: (FacturaPendiente | FacturaEmitidaPendiente)[] = [...marcadas, ...ofrecidas.lista.filter((x) => !ids.includes(x.id)).slice(0, Math.max(0, 6 - marcadas.length))]
  const avisoOtro = m && ofrecidas.deOtro && lista.some((x) => !propuestas.includes(x.id))
    ? (texto.trim()
      ? `El banco nombra a otro ${entra ? 'cliente' : 'proveedor'}: comprueba que la factura es de este ${entra ? 'cobro' : 'pago'}.`
      : `El banco no nombra a ningún ${entra ? 'cliente' : 'proveedor'} con facturas ${entra ? 'por cobrar' : 'sin pagar'}. Estas son de otros, con el importe exacto: comprueba que es la suya.`)
    : null
  const suma = marcadas.reduce((t, f) => t + f.pendienteCent, 0)
  const dif = m && marcadas.length ? Math.abs(m.importeCent) - suma : null
  const noJuntas = m ? porQueNo(m, marcadas) : null
  const quienDe = (x: FacturaPendiente | FacturaEmitidaPendiente) => ('proveedor' in x ? x.proveedor : x.cliente)
  const alternar = (x: string) => { if (m) setElegidas({ mov: m.id, ids: ids.includes(x) ? ids.filter((y) => y !== x) : [...ids, x] }) }
  const conciliar = () => { if (m && marcadas.length && !noJuntas) hacer(() => casarConVarias(m, marcadas, quienEs(m))) }
  const enDatos = lado?.pestana === 'datos'
  return (
    <aside className={`cn-panel${lado ? ' cn-lado' : ''}`} aria-label={lado ? 'Movimiento y facturas' : 'Casar con facturas'} data-prueba="casar-desplegado">
      {lado ? (
        <header className="cn-lado-pestanas" role="tablist" aria-label="El panel">
          <button type="button" role="tab" aria-selected={enDatos} data-prueba="pestana-datos" onClick={() => lado.poner('datos')}>Datos del movimiento</button>
          <button type="button" role="tab" aria-selected={!enDatos} data-prueba="pestana-casar" onClick={() => lado.poner('casar')}>Casar con facturas</button>
          <button type="button" className="cn-plegar" onClick={plegar} title="Plegar el panel («Datos del movimiento» vuelve debajo de la lista)" aria-label="Plegar el panel">›</button>
        </header>
      ) : (
        <header><strong>Casar con facturas</strong><button type="button" className="cn-plegar" onClick={plegar} title="Plegar el panel" aria-label="Plegar el panel">›</button></header>
      )}
      {enDatos && lado.datos}
      {!enDatos && (!m ? <p className="cn-panel-nota">{l && contabilizada(l) ? 'Contabilizado.' : 'Elige un movimiento sin contabilizar.'}</p> : (
        <>
          <p className="cn-panel-nota" title={m.conceptoBanco}>{quienEs(m)} · {entra ? 'cobro' : 'pago'} del {fechaVista(m.fecha).slice(0, 5)} · {formatoImporte(Math.abs(m.importeCent) / 100)} €</p>
          <ul className="cn-facturas" role="group" aria-label="Facturas" title={`Marca una o varias del mismo ${entra ? 'cliente' : 'proveedor'}`}>
            {lista.map((x) => (
              <li key={x.id}>
                <label title={`${quienDe(x)} · ${x.numero ?? 'sin número'} · del ${fechaVista(x.fecha)}`}>
                  <input type="checkbox" name="cn-factura" checked={ids.includes(x.id)} onChange={() => alternar(x.id)} />
                  <span className="cn-corto">{x.numero ?? 'sin número'} · {quienDe(x)}</span>
                  <b>{formatoImporte(x.pendienteCent / 100)}</b>
                </label>
              </li>
            ))}
            {lista.length === 0 && <li className="cn-panel-nota" data-prueba="casar-ninguna">{(entra ? emitidas : recibidas).datos === null ? 'Buscando…'
              : texto.trim() ? `Ninguna factura ${entra ? 'emitida por cobrar' : 'recibida sin pagar'} lleva «${texto.trim()}».`
                : `Ninguna factura de este ${entra ? 'cliente' : 'proveedor'}. Búscala abajo por ${entra ? 'cliente' : 'proveedor'}, número o importe.`}</li>}
          </ul>
          {avisoOtro && <p className="cn-panel-aviso" data-prueba="casar-de-otro">{avisoOtro}</p>}
          <input className="cn-panel-buscar" aria-label="Buscar otra factura" placeholder="Buscar otra factura: proveedor, número o importe" value={texto} onChange={(e) => setTexto(e.target.value)} />
          {dif !== null && (
            <dl className="cn-panel-cuentas" data-prueba="casar-cuentas">
              <dt>{marcadas.length === 1 ? 'Factura' : `${marcadas.length} facturas`}</dt><dd>{formatoImporte(suma / 100)}</dd>
              <dt>Movimiento</dt><dd>{formatoImporte(Math.abs(m.importeCent) / 100)}</dd>
              <dt>Diferencia</dt><dd data-tono={dif !== 0 ? 'ambar' : undefined}>{formatoImporte(dif / 100)}</dd>
            </dl>
          )}
          {noJuntas && <p className="cn-panel-aviso" data-prueba="casar-no-juntas">{noJuntas}</p>}
          <button type="button" className="cn-principal" disabled={!marcadas.length || !!noJuntas || ocupado} onClick={conciliar} data-prueba="conciliar-factura">
            {marcadas.length > 1 ? `Conciliar con las ${marcadas.length} facturas` : 'Conciliar con la factura'}
          </button>
        </>
      ))}
    </aside>
  )
}
