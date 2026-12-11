// src/modules/conta/nucleo/emitida/FichaEmitida.tsx
//
// K05 · La ficha de la factura emitida en el núcleo (maqueta nucleo_4,
// aprobada por Julio el 17/11; ERP10, «Introducción de facturas expedidas»).
// Es la recibida dada la vuelta: el mismo sitio para cada cosa, con el cliente
// en lugar del proveedor, «A qué cuenta de venta va» y «Cómo se cobra».
//
// Tres modos:
//   · a mano (ventas/facturas/nueva): se escribe; «Guardar y siguiente» la
//     guarda y la valida (el asiento de conta_venta_emitir, asiento.ts), le
//     adjunta su PDF si se ha soltado, apunta el cobro si toca, lo dice todo
//     (regla 8) y deja la siguiente en blanco;
//   · rellenada (ventas/facturas/asiento/<asiento> de un asiento de expedida
//     propuesto o en borrador): se lee; como hoy, de un propuesto solo se
//     cambia la cuenta (cambiarCuenta: la duda de la cuenta de venta) y el
//     cobro; Intro valida y pasa a la siguiente de la cola;
//   · hecha sola (la emitida de Facturación con su asiento, o un asiento de
//     expedida ya validado): se lee, con «Hecha por Sumied».
// Hacer la factura (numerarla, emitirla) es de Facturación: la borrador y la
// rectificativa de Facturación se abren con su ficha de hoy (`hoy`).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as KE, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { rutaAsiento, rutaEmitidaAsiento, rutaFacturasVenta, rutaFacturaVenta, rutaNuevaFacturaVenta, rutaConta, CONTA } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useVentanas } from '@/modules/conta/nucleo/ventanas/api'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { CrearDesdeBuscador } from '@/modules/conta/plan/CrearDesdeBuscador'
import { LineaErp10 } from '@/modules/conta/nucleo/ficha/LineaErp10'
import { useLineaErp10 } from '@/modules/conta/nucleo/ficha/useLineaErp10'
import { useAnalitica } from '@/modules/conta/marco/nuevo/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useCambiosSinGuardar, useNombreDePestana, usePestana, useSeVe, useAvisoSalir } from '@/modules/conta/diseno/plantillas'
import { ACEPTA_PAPEL, importeEs, rehacerCuota, rehacerRetencion, type LineaIva } from '@/modules/conta/documentos/fichaRecibida'
import { guardarExpedidaPdf } from '@/modules/conta/services/documentosService'
import { cambiarCuenta, leerAsiento, localesDeLaCuenta, validar } from '@/modules/conta/services/diarioService'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { CasillaFecha, Duda, EstadoFicha, NombreDeCuenta } from '../ficha/piezas'
import { Buscador } from '../ficha/Buscador'
import { MayorEnElPanel } from '../ficha/MayorEnElPanel'
import { PanelDocumento } from '../ficha/PanelDocumento'
import { Barra, Casilla as KCasilla, OtrosDatos, Ventana } from '../piezas/Ventana'
import { CasillaLupa } from '../piezas/Lupa'
import { aVisual, nombreDeSerie } from '../recibida/fichaErp10'
import { filasDeIva } from '../recibida/k13'
import { AsientoVisto, BotonMas17, Caja, Calendario, LupaSola, Personas } from '../recibida/piezas17d'
import { FaltaEn } from '../recibida/faltaEn'
import { LocalizacionRegistros } from '../serie/LocalizacionRegistros'
import { BorradoDocumentos } from '../serie/BorradoDocumentos'
import { ayudaDelDocumento, vecinos, type DocumentoSerie } from '../serie/serie'
import { documentosDeLaSerie } from '../serie/servicio'
import { campoQueFalta } from './serieExpedida'
import '../recibida/fichaErp10.css'
import '../recibida/ficha17d.css'
import { SERIE_EXPEDIDAS, conceptoDeLaExpedida, conceptoDelCobro, documentoQueSeVe, otrosDatosExpedida, serieDelCobro } from './expedida17d'
import { cifra } from '../ficha/textos'
import { ArrowLeft, ArrowRight, FilePlus2, FileText, Pencil, Save, UserRound, X } from 'lucide-react'
import { useAspectoNuevo } from '@/modules/conta/piel/useAspecto'
import { parteDelPdfAlAbrir } from '@/modules/conta/piel/aspecto'
import { BarraHerramientas, BarraTeclas, Boton, BotonBarra, Caja as CajaPl, Pastilla, Recuadro, Fila, Rejilla, SeparadorBarra, type Columna } from '@/modules/conta/piel/piezas'
import './expedidasPiel.css'
import { CampoPl, LupaPl } from './piezasPiel'
import { useUltimo } from '../ficha/useUltimo'
import { CondicionesEmitida, HistorialEmitida, ModificarEmitida } from './ModificarEmitida'
import { sePuedeModificar } from './modificar'
import { corregirFactura } from '@/modules/conta/services/ventasService'
import { cuentasQueEncajan, queHaceIntro, type CuentaDelPlan } from '../ficha/teclas'
import { dondeVaElFoco, dudaDelGasto, etiquetaDelAsiento, puedeGuardar, trimestreDe } from '../recibida/estado'
import { calendarioDe } from '../recibida/servicio'
import {
  asientoDeLaEmitida, borradorDesdeAsiento, borradorVacio, comprobacionesEmitida, estadoDeLaEmitida, ETIQUETAS_EMITIDA, fechaDelCobro, nombreDePestanaEmitida,
  queHaceElCobro, textoAsientoDelCobro, textoOperacionCliente, vaciasEmitida, type BorradorEmitida, type CuentasEmitida, type ModoEmitida,
} from './asiento'
import {
  apuntarCobro, asientoDeFacturacion, cobroDeLaFactura, colaEmitidas, deLaEmpresa, documentoDeLaEmitida, emitidaRepetida, guardarEmitida, mayorDelCliente, repartoDeVentas, ultimaCuentaDeCobro,
} from './servicio'

type Aviso = { tono: 'ok' | 'falta' | 'mal'; texto: string; campo?: string }
const num = (x: string): number | null => { const n = Number(x.replace(/\./g, '').replace(',', '.')); return x.trim() && Number.isFinite(n) ? n : null }

function casillasDe(raiz: HTMLElement | null): HTMLElement[] {
  return raiz ? Array.from(raiz.querySelectorAll<HTMLElement>('[data-casilla]')).filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null) : []
}

export default function FichaEmitida({ de, hoy: deHoy }: { de: 'nueva' | 'factura' | 'asiento'; hoy?: ReactNode }) {
  const { facturaId = '', entryId: entryParam = '' } = useParams()
  const { state } = useLocation()
  const navegar = useNavigate()
  // E1 · Lo que se abre desde la ficha (otra factura, la nueva, su asiento) va en su ventana, como ERP10.
  const ventanas = useVentanas()
  const abrir = (ruta: string) => (ventanas ? ventanas.abrirVentana({ ruta }) : navegar(ruta))
  const pestana = usePestana()
  const seVe = useSeVe()
  // D2 · Con el aspecto nuevo de esta persona (el interruptor de la D1), la misma ficha con la piel (piezas .pl-*); sin él, la de hoy.
  const pielNueva = useAspectoNuevo()
  const { accountId, userId, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const { local: ejeLocal } = useAnalitica()
  const hoy = hoyEnMadrid()
  const empresa = activa?.id ?? null
  const [vuelta, setVuelta] = useState(0)
  const [completa, setCompleta] = useState<string | null>(null)
  // Dónde se ha puesto ya el foco y si alguien ha empezado a escribir en esta ficha (dondeVaElFoco).
  const focoPuesto = useRef('')
  const tocada = useRef('')

  // ── De qué emitida es: la de Facturación (su asiento), la del asiento, o una nueva ──
  // Envuelta: datos null es «leyendo»; { r: null }, que no tiene asiento (la de Facturación de hoy).
  const fac = useLeer(de === 'factura' && accountId && facturaId ? () => asientoDeFacturacion(accountId, facturaId).then((r) => ({ r })) : null, `${accountId}:${facturaId}:emitida-fac`)
  const entryId = de === 'asiento' ? entryParam : de === 'factura' ? fac.datos?.r?.entryId ?? '' : ''
  const claveFicha = de === 'nueva' ? 'nueva' : `${de}:${facturaId || entryParam}`
  const asientoL = useLeer(accountId && entryId ? () => leerAsiento(accountId, entryId) : null, `${accountId}:${entryId}:asiento:${vuelta}`)
  const asiento = useUltimo(asientoL.datos, entryId)
  const modo: ModoEmitida = de === 'nueva' ? 'a_mano' : asiento?.estado === 'validado' ? 'hecha_sola' : 'rellenada'
  const empL = useLeer(accountId && empresa ? () => deLaEmpresa(accountId, empresa, hoy) : null, `${accountId}:${empresa}:emitida-empresa:${vuelta}`)
  const emp = useUltimo(empL.datos, empresa ?? '')
  const calendario = useLeer(accountId && empresa ? () => calendarioDe(accountId, empresa) : null, `${accountId}:${empresa}:calendario`).datos ?? null
  const localesL = useLeer(accountId && ejeLocal ? () => localesDeLaCuenta(accountId) : null, `${accountId}:${ejeLocal ? 'con' : 'sin'}:locales`).datos
  const locales = useMemo(() => localesL ?? [], [localesL])
  const cola = useUltimo(useLeer(de === 'asiento' && accountId && empresa ? () => colaEmitidas(accountId, empresa) : null, `${accountId}:${empresa}:cola-emitidas:${vuelta}`).datos, empresa ?? '')
  // E3 · Envuelto: datos null es «leyendo»; { r: null }, que no tiene documento (sin envolver, la que no lo tiene se quedaba «cargando»).
  const doc = useLeer(accountId && entryId ? () => documentoDeLaEmitida(accountId, entryId).then((r) => ({ r })) : null, `${accountId}:${entryId}:doc-emitida:${vuelta}`)

  // ── El borrador ──
  const original = useMemo<BorradorEmitida>(() => (de === 'nueva' || !asiento ? borradorVacio(hoy) : borradorDesdeAsiento(asiento)), [de, asiento, hoy])
  const nombreCliente = useCallback((id: string) => emp?.clientes.find((c) => c.id === id)?.nombre ?? 'otro cliente', [emp])
  const formato = useMemo(() => (campo: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—'
    if (campo === 'clienteId') return nombreCliente(String(v))
    if (campo === 'fecha' || campo === 'cobroFecha') return String(v).split('-').reverse().join('/')
    if (campo === 'iva' || campo === 'ventas') return `${(v as unknown[]).length} líneas`
    if (campo === 'retencion') return `${(v as { tipo: string }).tipo} %`
    return String(v)
  }, [nombreCliente])
  const ed = useCambiosSinGuardar<BorradorEmitida>(original, ETIQUETAS_EMITIDA, formato)
  const b = ed.valor
  const { reiniciar } = ed
  const deFicha = useRef(claveFicha)
  useEffect(() => { if (deFicha.current !== claveFicha) { deFicha.current = claveFicha; reiniciar(borradorVacio(hoy)) } }, [claveFicha, reiniciar, hoy])
  const soloLeer = modo !== 'a_mano'
  const [textoCliente, setTextoCliente] = useState<string | null>(null)
  const [textoCuenta, setTextoCuenta] = useState<Record<number, string>>({})
  const [textoCobro, setTextoCobro] = useState<string | null>(null)
  // X21 · Las subcuentas creadas desde los buscadores de esta ficha («No está: crear la …»): ya elegibles y con su nombre.
  const [creadas, setCreadas] = useState<CuentaDelPlan[]>([])
  const [fichero, setFichero] = useState<{ file: File; url: string } | null>(null)
  useEffect(() => () => { if (fichero) URL.revokeObjectURL(fichero.url) }, [fichero])

  // ── Del cliente: su ficha, su mayor, lo aprendido de sus ventas, su último cobro ──
  const cliente = emp?.clientes.find((c) => c.id === b.clienteId) ?? null
  const sub = cliente?.subcuenta ?? null
  const mayor = useUltimo(useLeer(accountId && empresa && sub ? () => mayorDelCliente(accountId, empresa, sub.id, hoy) : null, `${accountId}:${empresa}:${sub?.id}:mayor:${vuelta}`).datos, `${claveFicha}:${b.clienteId}`)
  const reparto = useUltimo(useLeer(accountId && empresa && b.clienteId && modo !== 'hecha_sola' ? () => repartoDeVentas(accountId, empresa, b.clienteId, entryId || null) : null, `${accountId}:${empresa}:${b.clienteId}:${entryId}:reparto:${vuelta}`).datos, `${claveFicha}:${b.clienteId}`)
  // En la hecha sola, el cobro apuntado de verdad (o nada: pendiente de cobrar), nunca la propuesta de su ficha.
  const cobroApuntado = useLeer(modo === 'hecha_sola' && accountId && empresa && sub && b.numero ? () => cobroDeLaFactura(accountId, empresa, sub.id, b.numero) : null, `${accountId}:${empresa}:${sub?.id}:${b.numero}:cobro:${vuelta}`).datos ?? null
  const ultimoCobro = useLeer(accountId && empresa && sub && !cliente?.cobro ? () => ultimaCuentaDeCobro(accountId, empresa, sub.id) : null, `${accountId}:${empresa}:${sub?.id}:ultimo-cobro`).datos ?? null
  const repetida = useLeer(accountId && empresa && b.numero.trim() ? () => emitidaRepetida(accountId, empresa, b.numero, cliente?.nif ?? null, entryId || null) : null, `${accountId}:${empresa}:${b.numero}:${cliente?.nif}:${entryId}:repetida:${vuelta}`).datos ?? null

  // Lo que se propone donde nadie ha escrito: la cuenta de venta (la de su última factura, o la primera 70x) y el cobro (de su ficha o de la última).
  const ventaPropuesta = reparto?.[0]?.cuenta ?? emp?.ventas[0]?.codigo ?? ''
  const cobroPropuesto = cliente?.cobro ?? ultimoCobro ?? ''
  const origenCobro = b.cobroCuenta !== null ? null : cliente?.cobro ? 'de su ficha' : ultimoCobro ? 'de la última' : null
  const be: BorradorEmitida = useMemo(() => ({
    ...b,
    ventas: b.ventas.map((v, i) => (i === 0 && !v.cuenta && !soloLeer ? { ...v, cuenta: ventaPropuesta } : v)),
    cobroCuenta: b.cobroCuenta ?? cobroPropuesto,
    cobroFecha: b.cobroFecha ?? fechaDelCobro(b.fecha, cliente?.dias ?? null),
  }), [b, ventaPropuesta, cobroPropuesto, cliente?.dias, soloLeer])

  // ── El asiento que sale ──
  const cuentas: CuentasEmitida | null = useMemo(() => (emp ? {
    cliente: sub ? { codigo: sub.codigo, nombre: sub.nombre } : null, tipos: emp.tipos, retencion: emp.retencion,
    nombre: (c: string) => emp.nombres.get(c) ?? null,
  } : null), [emp, sub])
  const previa = cuentas ? asientoDeLaEmitida(be, cuentas, cliente?.nombre ?? null) : null
  const total = previa?.total ?? 0
  const cobroImporte = Math.round(((previa?.total ?? 0)) * 100) / 100
  const nombreVenta = useCallback((c: string) => emp?.nombres.get(c) ?? creadas.find((x) => x.codigo === c)?.nombre ?? 'Cuenta', [emp, creadas])
  const cuentasVenta: CuentaDelPlan[] = useMemo(() => [...(emp?.ventas ?? []).map((c) => ({ codigo: c.codigo, nombre: c.nombre })),
    ...creadas.filter((c) => !(emp?.ventas ?? []).some((v) => v.codigo === c.codigo))], [emp, creadas])
  /** X21 · «No está: crear la …» en los buscadores de cuenta de esta ficha (la empresa, la de la ficha). */
  const crearCuenta = (alCrear: (c: CuentaDelPlan) => void, noVa?: string) => (q: string, cerrar: () => void) => (empresa
    ? <CrearDesdeBuscador accountId={accountId} companyId={empresa} q={q} quien={userName ?? null} noVa={noVa}
        alCrear={(c) => { const n = { codigo: c.code, nombre: c.name }; setCreadas((x) => [...x, n]); alCrear(n); cerrar() }} />
    : null)
  const cuentasCobro: CuentaDelPlan[] = useMemo(() => [...(emp?.cobros ?? []).map((c) => ({ codigo: c.codigo, nombre: c.nombre })),
    ...creadas.filter((c) => !(emp?.cobros ?? []).some((v) => v.codigo === c.codigo))], [emp, creadas])

  // ── Lo que se dice: la duda, las comprobaciones, la franja ──
  const [decidida, setDecidida] = useState<string | null>(null)
  const duda = reparto && modo !== 'hecha_sola' ? dudaDelGasto({ reparto, confianza: reparto.length >= 2 ? 'probable' : 'seguro', cuentaAhora: be.ventas[0]?.cuenta ?? '', decidida: decidida === `${claveFicha}:${b.clienteId}` }) : null
  const comprobaciones = modo === 'a_mano' ? [] : comprobacionesEmitida({ numero: b.numero, fecha: b.fecha, calendario, repetida, hayCliente: !!cliente, nif: cliente?.nif ?? null, iva: b.iva, total })
  const vacias = vaciasEmitida(be, total)
  // X10f · Su línea de ERP10, junto al estado.
  const erp10 = useLineaErp10({ accountId, companyId: empresa, entryId: entryId || null, validado: asiento?.estado === 'validado', fecha: asiento?.fecha ?? null })
  const estado = estadoDeLaEmitida({ modo, comprobaciones, hayDuda: !!duda, vacias, asiento: asiento?.numero ?? null })
  useNombreDePestana(nombreDePestanaEmitida(cliente?.nombre, de !== 'nueva'))

  // ── La cola (‹ ›): la de los asientos de expedida por revisar ──
  const ids = cola ?? []
  const pos = de === 'asiento' ? ids.indexOf(entryParam) : -1
  const siguiente = pos >= 0 && pos < ids.length - 1 ? ids[pos + 1] : null

  const avisoDeAntes = (state as { aviso?: string } | null)?.aviso ?? null
  const claveAviso = `${claveFicha}:${avisoDeAntes ?? ''}`
  const [propio, setPropio] = useState<{ k: string; a: Aviso | null } | null>(null)
  const aviso: Aviso | null = propio && propio.k === claveAviso ? propio.a : avisoDeAntes ? { tono: 'ok', texto: avisoDeAntes } : null
  const setAviso = (a: Aviso | null) => setPropio({ k: claveAviso, a })
  const [guardando, setGuardando] = useState(false)
  // E3 · «Otros datos» (el ⊕ del tipo de operación) y el mayor del cliente en el lado del documento (la lupa del saldo).
  const [otrosAbierto, setOtrosAbierto] = useState(false)
  const [verMayor, setVerMayor] = useState(false)
  // E8 · Modificar la emitida de Facturación: «¿se puede?» (las tres condiciones), el modo Modificar y su historial.
  const [modificando, setModificando] = useState(false)
  const [verHist, setVerHist] = useState(false)
  const [rectificando, setRectificando] = useState(false)
  const seMod = useLeer(de === 'factura' && facturaId && modo === 'hecha_sola' ? () => sePuedeModificar(facturaId) : null, `${facturaId}:${modo}:e8-se-puede:${vuelta}`)
  const se = seMod.datos
  const hacerRectificativa = () => {
    setRectificando(true)
    corregirFactura(facturaId, 'importes', '', userName ?? null).then(
      (r) => abrir(rutaFacturaVenta(r.id)),
      (x: unknown) => setAviso({ tono: 'mal', texto: `No se ha preparado la rectificativa: ${x instanceof Error ? x.message : String(x)}` }),
    ).finally(() => setRectificando(false))
  }
  const otraDelPanel = (mayorPanel: ReactNode) => (verHist && accountId && facturaId
    ? { nombre: 'Historial', contenido: <HistorialEmitida accountId={accountId} facturaId={facturaId} vuelta={vuelta} quien={userName ?? null} alCambiar={() => setVuelta((x) => x + 1)} /> }
    : { nombre: 'El mayor del cliente', contenido: mayorPanel })
  const condiciones = de === 'factura' && se
    ? <CondicionesEmitida se={se} rectificando={rectificando} alRectificar={hacerRectificativa} alVerHistorial={() => { setVerMayor(false); setVerHist(true) }} />
    : de === 'factura' && seMod.error
      ? <p className="pl-exp-aviso-linea" data-tono="mal" role="alert" data-prueba="e8-condiciones-fallo">No he podido saber si se puede modificar: {seMod.error}</p>
      : null
  // E2 · La serie 1 del ejercicio (las expedidas, por número; el de ERP10 si salió): ← →, la lupa del Documento
  // («Localización de registros») y el Borrado, como en la recibida.
  const anioSerie = Number((asiento?.fecha ?? b.fecha ?? hoy).slice(0, 4)) || Number(hoy.slice(0, 4))
  const serieDocs = useUltimo(useLeer(empresa ? () => documentosDeLaSerie(empresa, SERIE_EXPEDIDAS, anioSerie) : null, `${empresa}:serie1:${anioSerie}:${vuelta}`).datos, `${empresa}:${anioSerie}`)
  const [localizar, setLocalizar] = useState(false)
  const [verBorrado, setVerBorrado] = useState(false)
  const enSerie: DocumentoSerie | null = asiento ? (serieDocs ?? []).find((d) => d.id === asiento.id) ?? null : null
  const vecinosSerie = vecinos(serieDocs ?? [], asiento?.estado === 'validado' ? asiento.numero ?? null : null)
  // Como ERP10: las flechas cambian el documento de esta misma ventana.
  const abrirDeLaSerie = (d: DocumentoSerie | null) => { if (d && d.id !== entryId) salida.pedirSalir(() => navegar(rutaEmitidaAsiento(d.id))) }

  /** El cobro, si toca; si no, por qué queda pendiente. Siempre una frase (regla 8). */
  async function elCobro(cuenta430: string, numero: string, fechaFactura: string): Promise<string> {
    if (!empresa || !cliente) return ''
    const bancos = new Map((emp?.cobros ?? []).filter((c) => c.bancoId).map((c) => [c.codigo, c.bancoId!]))
    const q = queHaceElCobro({ cuenta: be.cobroCuenta ?? '', fecha: be.cobroFecha ?? '', hoy, importe: cobroImporte, bancos, cuentaCliente: cuenta430 || null })
    if (q.que === 'pendiente') return `Queda pendiente de cobrar (${q.porque}).`
    try { return await apuntarCobro({ companyId: empresa, cobro: q, cuenta430, partyId: cliente.id, numero, fechaFactura, quien: userName }) }
    catch (e) { return `El cobro no se ha apuntado (${e instanceof Error ? e.message.replace(/\.$/, '') : String(e)}): queda pendiente de cobrar.` }
  }

  async function guardarYSiguiente() {
    if (guardando || !emp || !empresa || !cuentas || !previa) return
    setGuardando(true); setAviso(null)
    try {
      if (modo === 'hecha_sola') { if (siguiente) navegar(rutaEmitidaAsiento(siguiente)); return }
      if (vacias.length) { setAviso({ tono: 'falta', campo: campoQueFalta(vacias[0]) ?? undefined, texto: `No se ha guardado: falta ${vacias.join(', ')}.` }); return }
      if (previa.faltan.length) { setAviso({ tono: 'falta', campo: campoQueFalta(previa.faltan[0]) ?? undefined, texto: `No se ha guardado: falta ${previa.faltan.join(', ')}${previa.faltan.some((f) => /^la 477/.test(f)) ? ' en tu plan' : ''}.` }); return }
      if (!previa.cuadra) { setAviso({ tono: 'falta', campo: 'c1-4', texto: `No se ha guardado: el asiento no cuadra (debe ${cifra(previa.debe)}, haber ${cifra(previa.haber)}).` }); return }
      if (!cliente) return
      if (modo === 'rellenada' && asiento && accountId) {
        // Como hoy en un propuesto: se cambia la cuenta de lo cambiado (cambiarCuenta) y se valida.
        const dicho: string[] = []
        const lineas70 = asiento.apuntes.filter((l) => /^70/.test(l.cuenta))
        for (const [i, v] of be.ventas.entries()) {
          const l = lineas70[i]
          if (!l || !v.cuenta || v.cuenta === l.cuenta) continue
          const nueva = emp.ventas.find((c) => c.codigo === v.cuenta)
          if (!nueva) { setAviso({ tono: 'falta', texto: `No se ha guardado: la ${v.cuenta} no está en el plan.` }); return }
          dicho.push(await cambiarCuenta(accountId, empresa, asiento, l.posicion, { id: nueva.id, code: nueva.codigo, nombre: nueva.nombre, oficial: nueva.nombre }, userName))
        }
        let v: { serie: number; numero: number }
        try { v = await validar(asiento.id, userName) } catch (e) {
          setAviso({ tono: 'falta', texto: `${dicho.join(' ')} Sin validar: ${e instanceof Error ? e.message.replace(/\.$/, '') : String(e)}. No paso a la siguiente.`.trim() }); setVuelta((x) => x + 1); return
        }
        if (fichero) { try { await guardarExpedidaPdf(accountId, asiento.id, fichero.file, userName); dicho.push(`Su PDF, ${fichero.file.name}, adjunto.`); setFichero(null) } catch (e) { dicho.push(`El PDF no se ha adjuntado (${e instanceof Error ? e.message : String(e)}).`) } }
        dicho.push(await elCobro(sub?.codigo ?? '', b.numero, b.fecha))
        refrescarCuentasMenu()
        const texto = `Apuntada y validada: 1 / ${v.numero}, la ${b.numero} de ${cliente.nombre} por ${cifra(total)}. ${dicho.join(' ')}${siguiente ? '' : ' No quedan más por revisar.'}`.replace(/\s+/g, ' ').trim()
        if (siguiente) { navegar(rutaEmitidaAsiento(siguiente), { state: { aviso: texto } }); return }
        setAviso({ tono: 'ok', texto }); setVuelta((x) => x + 1); return
      }
      // A mano: el asiento de conta_venta_emitir, validado; su PDF; su cobro.
      const local = ejeLocal ? (be.ventas[0]?.local || null) : null
      const r = await guardarEmitida({ companyId: empresa, b: be, cliente, cuentas, local, quien: userName })
      const dicho = [...r.frases]
      if (!r.validada) {
        navegar(rutaEmitidaAsiento(r.entryId), { state: { aviso: `Guardada la ${b.numero} de ${cliente.nombre}, sin validar: ${String(r.porque).replace(/\.$/, '')}. ${dicho.join(' ')}`.trim() } }); return
      }
      if (fichero && accountId) {
        try { const x = await guardarExpedidaPdf(accountId, r.entryId, fichero.file, userName); dicho.push(`Su PDF, ${x.nombre}, adjunto.`) }
        catch (e) { dicho.push(`El PDF no se ha adjuntado (${e instanceof Error ? e.message : String(e)}): adjúntalo desde su asiento.`) }
        setFichero(null)
      }
      const c430 = sub?.codigo ?? (await deLaEmpresa(accountId!, empresa, hoy)).clientes.find((c) => c.id === cliente.id)?.subcuenta?.codigo ?? ''
      dicho.push(await elCobro(c430, b.numero, b.fecha))
      refrescarCuentasMenu()
      ed.reiniciar(borradorVacio(hoy))
      setTextoCliente(null); setTextoCuenta({}); setTextoCobro(null)
      setAviso({ tono: 'ok', texto: `Apuntada y validada: 1 / ${r.validada.numero}, la ${b.numero} de ${cliente.nombre} por ${cifra(total)}. ${dicho.join(' ')} Escribe la siguiente.`.replace(/\s+/g, ' ').trim() })
      setVuelta((x) => x + 1)
      focoPuesto.current = ''; tocada.current = ''
      setTimeout(() => document.getElementById('kf-cliente')?.focus(), 0)
    } catch (e) {
      setAviso({ tono: 'mal', texto: `No se ha podido: ${e instanceof Error ? e.message.replace(/\.$/, '') : String(e)}. No paso a la siguiente.` })
    } finally { setGuardando(false) }
  }

  const salida = useAvisoSalir({ hay: ed.hay, cambios: ed.cambios, donde: cliente ? `${cliente.nombre}${b.numero ? ` ${b.numero}` : ''}` : 'la factura nueva',
    onGuardar: async () => 'Se guarda con «Guardar y siguiente» (Intro).', onDescartar: ed.descartar })

  // ── El teclado: Intro, Esc ──
  const raiz = useRef<HTMLDivElement>(null)
  const alPulsar = (e: KE<HTMLDivElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return
    const t = e.target as HTMLElement
    if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const lista = casillasDe(raiz.current)
      const sobre = t.closest('button, a, summary') ? 'boton' : t.closest('textarea') ? 'texto' : null
      const que = queHaceIntro({ orden: lista.length, actual: lista.indexOf(t), sobre })
      if (!que) return
      e.preventDefault()
      if (que.que === 'siguiente') { const s = lista[que.a]; s.focus(); if (s instanceof HTMLInputElement) s.select() }
      else void guardarYSiguiente()
    } else if (e.key === 'Escape' && !t.closest('[role="dialog"]')) {
      // Sin parar la pulsación, llega a window cuando la ventana de «cambios sin guardar» ya está puesta (React la pinta
      // dentro de este mismo Esc) y su Esc la cierra al momento: no se veía (e2e 44479781525; reproducido en Chromium).
      e.preventDefault(); e.stopPropagation()
      if (pestana?.cerrar) pestana.cerrar(); else salida.pedirSalir(() => navegar(rutaFacturasVenta()))
    }
  }
  useEffect(() => {
    const fuera = (e: KeyboardEvent) => {
      if (!seVe() || (e.key !== 'Enter' && e.key !== 'Escape') || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (t && (raiz.current?.contains(t) || t.closest('input, textarea, select, button, a, [role="dialog"], [contenteditable="true"]'))) return
      e.preventDefault()
      if (e.key === 'Enter') void guardarYSiguiente()
      else if (pestana?.cerrar) pestana.cerrar()
    }
    window.addEventListener('keydown', fuera)
    return () => window.removeEventListener('keydown', fuera)
  })

  // El foco: en la nueva, el cliente; con la duda, su «Dejar …». Una vez por ficha, cuando ya está pintada.
  const pintada = de === 'nueva' ? !!emp : !!asiento && !!emp
  const marcarTocada = () => { if (pintada) tocada.current = claveFicha }
  useEffect(() => {
    if (!seVe()) return
    const donde = dondeVaElFoco({ pintada, yaPuesto: focoPuesto.current === claveFicha, tocada: tocada.current === claveFicha, aMano: de === 'nueva', hayDuda: !!duda })
    if (!donde) return
    const x = raiz.current?.querySelector<HTMLElement>(donde === 'proveedor' ? '#kf-cliente' : '.kf-duda .kf-boton-ambar')
    if (!x) return
    x.focus()
    focoPuesto.current = claveFicha
  }, [claveFicha, pintada, de, duda, seVe])

  // ── Lo que no es de esta ficha: la de Facturación (borrador, rectificativa) o «La ficha completa» ──
  if (de === 'factura' && fac.datos && !fac.datos.r) return <>{deHoy}</>
  if (de === 'factura' && completa === facturaId) {
    return <><p className="kf-aviso" data-tono="ok"><button type="button" className="kf-enlace" onClick={() => setCompleta(null)}>‹ Volver a la ficha nueva</button></p>{deHoy}</>
  }
  if (fac.error || asientoL.error || empL.error) return <div className="kf-ficha" data-prueba="ficha-emitida-nucleo" data-error="si"><p className="kf-aviso" data-tono="mal" data-prueba="aviso-ficha">No se ha podido abrir la factura: {fac.error ?? asientoL.error ?? empL.error}</p></div>
  const cargando = !emp || (de !== 'nueva' && !asiento)

  // ── Lo que se pinta ──
  const ponerIva = (i: number, c: Partial<LineaIva>, rehacer = true) => {
    const iva = b.iva.map((l, j) => (j === i ? (rehacer ? rehacerCuota({ ...l, ...c }) : { ...l, ...c }) : l))
    ed.poner('iva', iva)
    const base = iva.reduce((t, l) => t + (num(l.base) ?? 0), 0)
    if (b.retencion) ed.poner('retencion', rehacerRetencion(b.retencion, base))
  }
  const ponerVenta = (i: number, c: Partial<BorradorEmitida['ventas'][number]>) => ed.poner('ventas', be.ventas.map((v, j) => (j === i ? { ...v, ...c } : v)))
  const elegirCliente = (id: string) => {
    ed.poner('clienteId', id)
    setTextoCliente(null)
    const c = emp?.clientes.find((x) => x.id === id)
    if (c?.retencion && !b.retencion) ed.poner('retencion', rehacerRetencion({ tipo: String(c.retencion), importe: '' }, previa?.base ?? 0))
  }
  const tiposIva = [...(emp?.tipos.keys() ?? [])]
  const operacion = cliente ? textoOperacionCliente(cliente.operacion, cliente.recargo) : null
  const conEstaFactura = mayor ? mayor.saldo + (modo === 'hecha_sola' ? 0 : total) : null
  const colaTexto = de === 'nueva' ? 'Nueva' : pos >= 0 ? `${pos + 1} de ${ids.length} por revisar` : ''
  const etiqueta = previa ? etiquetaDelAsiento({ debe: previa.debe, haber: previa.haber, cuadra: previa.cuadra, faltan: previa.faltan, lineas: previa.vista.length }) : { texto: 'Se forma al escribir', tono: 'vacio' as const }
  const documento = fichero ? { url: fichero.url, foto: !/pdf/i.test(fichero.file.type), titulo: fichero.file.name }
    : de === 'nueva' ? null : doc.datos ? (doc.datos.r ? { url: doc.datos.r.url, foto: false, titulo: doc.datos.r.titulo } : null) : doc.error ? null : entryId ? undefined : null
  const puede = puedeGuardar({ guardando, validada: modo === 'hecha_sola' && !siguiente, descartada: false })
  const nombreCobro = be.cobroCuenta ? emp?.nombres.get(be.cobroCuenta) ?? creadas.find((x) => x.codigo === be.cobroCuenta)?.nombre ?? 'Cuenta' : ''
  const nombreDelCobro = modo === 'hecha_sola' ? cobroApuntado?.nombre ?? '' : nombreCobro
  // X23 · Cualquier cuenta vale para cobrar; si no es un banco ni la caja, qué asiento hará al guardar (sin bloquear).
  const asientoDelCobro = modo === 'hecha_sola' ? null
    : textoAsientoDelCobro(queHaceElCobro({ cuenta: be.cobroCuenta ?? '', fecha: be.cobroFecha ?? '', hoy, importe: cobroImporte,
        bancos: new Map((emp?.cobros ?? []).filter((c) => c.bancoId).map((c) => [c.codigo, c.bancoId!])), cuentaCliente: sub?.codigo ?? null }),
      { nombre: (c) => emp?.nombres.get(c) ?? creadas.find((x) => x.codigo === c)?.nombre ?? '', cuentaCliente: sub?.codigo ?? null, importe: `${cifra(cobroImporte)} €` })
  const ejercicio = b.fecha.slice(0, 4)

  // ── E3 · Lo que se pinta: la ventana «Introducción de facturas expedidas» (maqueta 18e3), calcada de ERP10 ──
  const filasIva = soloLeer ? Math.max(2, Math.ceil(b.iva.length / 2)) : filasDeIva(b.iva.length)
  const tipoLibre = () => String(tiposIva.find((t) => !b.iva.some((l) => l.tipo === String(t))) ?? 21)
  const fechaCorta = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('/') : '')
  const docVisto = documentoQueSeVe({ asiento: asiento?.numero ?? null, envio: erp10.datos?.envio ?? null, conElExcel: erp10.datos?.conElExcel ?? null })
  const conceptoVisto = asiento?.concepto ?? conceptoDeLaExpedida(b.numero, cliente?.nombre)
  const unaVenta = be.ventas.length === 1
  // El cobro: en la hecha sola, el apuntado (con su serie y su documento); si no, lo que se apuntará al guardar.
  const queCobro = modo === 'hecha_sola' ? (cobroApuntado ? 'apuntado' : 'pendiente')
    : queHaceElCobro({ cuenta: be.cobroCuenta ?? '', fecha: be.cobroFecha ?? '', hoy, importe: cobroImporte,
        bancos: new Map((emp?.cobros ?? []).filter((c) => c.bancoId).map((c) => [c.codigo, c.bancoId!])), cuentaCliente: sub?.codigo ?? null }).que
  const serieCobro = queCobro === 'apuntado' ? { serie: cobroApuntado?.serie ?? null, nombre: cobroApuntado?.serie ? nombreDeSerie(cobroApuntado.serie) : '' }
    : serieDelCobro(queCobro)
  const cuentaCobroVista = modo === 'hecha_sola' ? cobroApuntado?.cuenta ?? '' : be.cobroCuenta ?? ''
  const fechaCobroVista = modo === 'hecha_sola' ? cobroApuntado?.fecha ?? '' : be.cobroFecha ?? ''
  const importeCobroVisto = modo === 'hecha_sola' ? cobroApuntado?.importe ?? null : cobroImporte
  const conceptoCobro = cuentaCobroVista ? conceptoDelCobro(b.numero, cliente?.nombre) : ''
  // La visualización: el asiento de la factura y, si hay, el de su cobro (al debe la cuenta del cobro, al haber la 430).
  const visualFactura = aVisual(previa && total !== 0 ? previa.vista : [])
  const visualCobro = cuentaCobroVista && (importeCobroVisto ?? 0) > 0 && queCobro !== 'pendiente' && sub
    ? aVisual([{ codigo: cuentaCobroVista, nombre: nombreDelCobro || 'Cuenta del cobro', debe: importeCobroVisto, haber: null },
        { codigo: sub.codigo, nombre: cliente?.nombre ?? sub.nombre, debe: null, haber: importeCobroVisto }])
    : []
  const otros = otrosDatosExpedida({ fecha: b.fecha, fechaAsiento: asiento?.fecha ?? null, nifCliente: cliente?.nif ?? null, operacion: cliente?.operacion ?? null, recargo: !!cliente?.recargo })
  const comprobacion = (id: string) => comprobaciones.find((c) => c.id === id && c.tono !== 'bien') ?? null
  const marcaComprobacion = (id: string): { title?: string; datos?: Record<`data-${string}`, string> } => {
    const c = comprobacion(id)
    return c ? { title: c.texto, datos: { 'data-comprobacion': id } } : {}
  }
  const registrosRetencion = [...new Set([...(emp?.retenciones ?? []).map((r) => r.tipo), ...(b.retencion?.tipo ? [Number(b.retencion.tipo)] : [])])]
    .map((t) => ({ id: String(t), codigo: String(t), descripcion: `${t} %` }))
  const comunLocal = { id: '', codigo: ejeLocal ? '000' : '', descripcion: ejeLocal ? 'Común a todos los locales' : 'Sin locales' }
  const registrosLocal = [comunLocal, ...locales.map((l) => ({ id: l.id, codigo: l.nombre, descripcion: l.nombre }))]

  const faltaEn = aviso?.campo && aviso.tono !== 'ok' ? { sitio: aviso.campo, texto: aviso.texto } : null
  if (modificando && se?.puede && accountId) {
    return <ModificarEmitida accountId={accountId} facturaId={facturaId} quien={userName ?? null} se={se}
      empresa={{ nombre: activa?.razonSocial ?? activa?.nombre ?? '', nif: activa?.nif ?? null }}
      alSalir={(r) => { setModificando(false); if (r.texto) setAviso({ tono: r.tono ?? 'ok', texto: r.texto }); if (r.guardada) { setVerMayor(false); setVerHist(true); setVuelta((x) => x + 1) } }} />
  }
  // ── D2 · La misma ficha con la piel nueva (maqueta del marco aprobada por Julio el 06/12: la ficha de recibidas, con el
  //    cliente, las contrapartidas de ingreso con su analítica, el cobro y «Otros datos» con el desglose del IVA). La misma
  //    lógica, los mismos datos y las mismas teclas que la de hoy (arriba); cambia cómo se ve: recuadros con su nombre a la
  //    izquierda, casillas de 26 px, el asiento que se genera siempre a la vista abajo y el PDF a la derecha si lo hay.
  if (pielNueva) {
    const cerrarFicha = () => (pestana?.cerrar ? pestana.cerrar() : salida.pedirSalir(() => navegar(rutaFacturasVenta())))
    // El asiento que se genera: la factura y, si lo hay, su cobro; con su debe, su haber y su descuadre.
    type FilaAsiento = { k: string; grupo: string; cuenta: string; nombre: string; concepto: string; debe: number | null; haber: number | null; cobro: boolean }
    const lineasFactura = previa && total !== 0 ? previa.vista : []
    const filasAsiento: FilaAsiento[] = [
      ...lineasFactura.map((l, i) => ({ k: `f${i}`, grupo: i === 0 ? `Factura${modo === 'hecha_sola' && asiento?.numero ? ` · 1 / ${asiento.numero}` : ''}` : '', cuenta: l.codigo, nombre: l.nombre, concepto: conceptoVisto, debe: l.debe, haber: l.haber, cobro: false })),
      ...(visualCobro.length ? [
        { k: 'c0', grupo: `Cobro${modo === 'hecha_sola' && cobroApuntado?.numero ? ` · ${cobroApuntado.serie ?? ''} / ${cobroApuntado.numero}` : ''}`, cuenta: cuentaCobroVista, nombre: nombreDelCobro || 'Cuenta del cobro', concepto: conceptoCobro, debe: importeCobroVisto, haber: null, cobro: true },
        { k: 'c1', grupo: '', cuenta: sub?.codigo ?? '', nombre: cliente?.nombre ?? sub?.nombre ?? '', concepto: conceptoCobro, debe: null, haber: importeCobroVisto, cobro: true },
      ] : []),
    ]
    const sumaDebe = filasAsiento.reduce((t, l) => t + Math.round((l.debe ?? 0) * 100), 0) / 100
    const sumaHaber = filasAsiento.reduce((t, l) => t + Math.round((l.haber ?? 0) * 100), 0) / 100
    const descuadre = Math.round((sumaDebe - sumaHaber) * 100) / 100
    const colsAsiento: Columna<FilaAsiento>[] = [
      { id: 'grupo', titulo: 'Asiento', ancho: 108, celda: (l) => <span className="pl-exp-grupo">{l.grupo}</span> },
      { id: 'cuenta', titulo: 'Cuenta', mono: true, ancho: 82, celda: (l) => l.cuenta || <span className="pl-exp-rojo" data-prueba="cuenta-falta">(falta)</span> },
      { id: 'nombre', titulo: 'Nombre', maximo: 230, celda: (l) => <span title={l.nombre}>{l.nombre}</span> },
      { id: 'concepto', titulo: 'Concepto', maximo: 220, celda: (l) => <span title={l.concepto}>{l.concepto}</span> },
      { id: 'debe', titulo: 'Debe', numero: true, ancho: 84, celda: (l) => (l.debe ? cifra(l.debe) : '') },
      { id: 'haber', titulo: 'Haber', numero: true, ancho: 84, celda: (l) => (l.haber ? cifra(l.haber) : '') },
    ]
    const hayPdf = documento !== null || modo !== 'hecha_sola' || verHist
    const ventaLibre = () => ed.poner('iva', [...b.iva, rehacerCuota({ base: '', tipo: tipoLibre(), cuota: '' })])
    const ivaFilas = b.iva.length ? b.iva : soloLeer ? [] : [null]
    const nombreLocal = (id: string) => registrosLocal.find((r) => r.id === id)?.descripcion ?? ''
    return (
      <FaltaEn.Provider value={faltaEn}>
      <div className="kf-ficha kf-emitida pl-exp-ficha" ref={raiz} onKeyDown={(e) => { marcarTocada(); alPulsar(e) }} onPointerDown={marcarTocada} data-prueba="ficha-emitida-nucleo" data-modo={modo} data-piel="nueva" aria-busy={cargando || undefined}>
        {salida.aviso}
        <Ventana id="ke" titulo={de === 'nueva' ? 'Introducción de facturas expedidas · nueva' : 'Introducción de facturas expedidas'} pestanas={[]} alCerrar={cerrarFicha}>
          <BarraHerramientas etiqueta="La barra"
            derecha={<>
              <span className="pl-exp-barra-estado">
                {!cargando && <span className="pl-exp-oculto"><EstadoFicha {...estado} /></span>}
                {!cargando && <span className="pl-exp-oculto"><LineaErp10 linea={erp10.linea} companyId={empresa} entryId={entryId || null} fecha={asiento?.fecha ?? null} quien={userName} releer={erp10.releer} /></span>}
                {colaTexto && <span className="kf-cola">{colaTexto}</span>}
              </span>
              <Mas de={de} entryId={entryId} abrirCompleta={() => setCompleta(facturaId)} borrar={asiento ? () => setVerBorrado(true) : undefined} />
              {se?.puede && <Boton tipo="primario" icono={<Pencil size={15} aria-hidden="true" />} data-boton="modificar" onClick={() => setModificando(true)} title="Corregir esta factura sin rectificativa: el número no cambia">Modificar</Boton>}
              <Boton tipo="primario" tecla="Intro" disabled={!puede || cargando} data-guardar-y-siguiente="" onClick={() => void guardarYSiguiente()}
                title={modo === 'hecha_sola' ? 'La siguiente (Intro)' : 'Guardar, validar y la siguiente (Intro)'}>
                {modo === 'hecha_sola' ? 'Siguiente' : 'Contabilizar y siguiente'}
              </Boton>
            </>}>
            <BotonBarra icono={<Save aria-hidden="true" />} etiqueta={modo === 'hecha_sola' ? 'La siguiente' : 'Guardar'} tecla="Intro" destacado data-boton="guardar" disabled={!puede || cargando} onClick={() => void guardarYSiguiente()} />
            <BotonBarra icono={<X aria-hidden="true" />} etiqueta="Cancelar lo escrito" tecla="Esc" data-boton="cancelar" disabled={!ed.hay} onClick={() => ed.descartar()} />
            <BotonBarra icono={<FilePlus2 aria-hidden="true" />} etiqueta="Factura nueva, a mano" data-boton="nuevo" disabled={de === 'nueva'} onClick={() => salida.pedirSalir(() => abrir(rutaNuevaFacturaVenta()))} />
            <SeparadorBarra />
            <BotonBarra icono={<ArrowLeft aria-hidden="true" />} data-boton="anterior" disabled={!vecinosSerie.antes} onClick={() => abrirDeLaSerie(vecinosSerie.antes)}
              etiqueta={vecinosSerie.antes ? `El documento anterior de la serie ${SERIE_EXPEDIDAS} (${vecinosSerie.antes.erp10Documento ?? vecinosSerie.antes.numero})` : `No hay anterior en la serie ${SERIE_EXPEDIDAS}`} />
            <BotonBarra icono={<ArrowRight aria-hidden="true" />} data-boton="siguiente" disabled={!vecinosSerie.despues} onClick={() => abrirDeLaSerie(vecinosSerie.despues)}
              etiqueta={vecinosSerie.despues ? `El documento siguiente de la serie ${SERIE_EXPEDIDAS} (${vecinosSerie.despues.erp10Documento ?? vecinosSerie.despues.numero})` : `No hay siguiente en la serie ${SERIE_EXPEDIDAS}`} />
            <SeparadorBarra />
            {cliente
              ? <Link className="pl-exp-enlace-barra" to={rutaConta(CONTA.rutas.tercero, { partyId: cliente.id })} data-prueba="ficha-cliente"><UserRound size={16} aria-hidden="true" />Ficha cliente</Link>
              : <span className="pl-exp-enlace-barra" aria-disabled="true" title="Elige el cliente"><UserRound size={16} aria-hidden="true" />Ficha cliente</span>}
            <BotonBarra icono={<FileText aria-hidden="true" />} etiqueta={documento ? 'Abrir el documento' : 'Sin documento'} texto="Documento" data-boton="documento" disabled={!documento}
              onClick={() => { if (documento) window.open(documento.url, '_blank', 'noopener') }} />
          </BarraHerramientas>
          {condiciones}
          {aviso && <p className="pl-exp-aviso-linea" data-tono={aviso.tono} role={aviso.tono === 'ok' ? 'status' : 'alert'} data-prueba="aviso-ficha" title={aviso.texto}>{aviso.texto}</p>}
          <div className="pl-exp-dos">
            <div className="pl-exp-izq">
              {cargando ? <p className="pl-exp-cargando" aria-busy="true">Abriendo la factura…</p> : (
              <div className="pl-exp-form" data-analitica={ejeLocal ? 'si' : 'no'}>
                {/* ── La factura: tipo, periodo, serie, documento y fechas; el cliente; el número y el concepto ── */}
                <fieldset className="pl-exp-campos" disabled={soloLeer} data-solo-lectura={soloLeer ? 'si' : undefined}>
                <Recuadro nombre="Factura">
                  <Fila columnas="minmax(112px,0.9fr) 56px minmax(130px,1fr) 78px 90px 92px minmax(0,1.6fr)">
                    <CampoPl rotulo="Tipo de introducción" para="ke-tipo" gris><input id="ke-tipo" readOnly tabIndex={-1} value="Factura expedida" /></CampoPl>
                    <CampoPl rotulo="Periodo" para="ke-ejercicio" gris title={`Se declara en el ${trimestreDe(b.fecha)}`}><input id="ke-ejercicio" className="pl-codigo" readOnly tabIndex={-1} value={ejercicio} /></CampoPl>
                    <CampoPl rotulo="Serie" para="ke-serie" gris><input id="ke-serie" readOnly tabIndex={-1} value={`${SERIE_EXPEDIDAS} · Facturas expedidas`} /></CampoPl>
                    <CampoPl rotulo="Documento" para="kf-serie" gris title={enSerie ? ayudaDelDocumento({ serie: SERIE_EXPEDIDAS, numero: enSerie.numero, erp10Serie: enSerie.erp10Serie, erp10Documento: enSerie.erp10Documento }) : docVisto.titulo}>
                      <input id="kf-serie" className="pl-codigo" readOnly tabIndex={-1} data-prueba="documento" value={docVisto.valor} />
                      <LupaPl etiqueta="Localización de registros" puede={!!empresa} hacer={() => setLocalizar(true)} />
                    </CampoPl>
                    <CampoPl rotulo="F. introducción" para="ke-contable" gris><input id="ke-contable" className="pl-codigo" readOnly tabIndex={-1} value={fechaCorta(asiento?.fecha ?? b.fecha)} /></CampoPl>
                    <CampoPl sitio="f1-6" rotulo="F. factura" para="kf-fecha" ambar={!!comprobacion('periodo')} title={comprobacion('periodo')?.texto} datos={marcaComprobacion('periodo').datos}>
                      {soloLeer ? <input id="kf-fecha" className="pl-codigo" readOnly tabIndex={-1} value={fechaCorta(b.fecha)} />
                        : <CasillaFecha id="kf-fecha" ayuda="" etiqueta="Fecha factura" iso={b.fecha} hoy={hoy} poner={(x) => ed.poner('fecha', x)} />}
                    </CampoPl>
                    <div className="pl-campo">
                      <span className="pl-rotulo"><label htmlFor="kf-operacion">Tipo de operación</label>
                        <button type="button" className="pl-exp-mas-chico" aria-label="Otros datos" aria-expanded={otrosAbierto} title="Otros datos: las marcas del IVA y del 347" onClick={() => setOtrosAbierto((x) => !x)}>{otrosAbierto ? '−' : '+'}</button>
                      </span>
                      <span className="pl-caja" data-viene="gris" title={operacion ? `${operacion} · de su ficha` : 'De la ficha del cliente'}><input id="kf-operacion" readOnly tabIndex={-1} value={operacion ?? ''} /></span>
                    </div>
                  </Fila>
                  <Fila columnas="118px minmax(0,1fr) 112px 108px">
                    <CampoPl sitio="f2-1" rotulo="Cliente" para="kf-cliente" gris={soloLeer}>
                      {soloLeer ? <input id="kf-cliente" className="pl-codigo" readOnly tabIndex={-1} value={sub?.codigo ?? cliente?.nombre ?? ''} data-cuenta={sub?.codigo} />
                        : <Buscador id="kf-cliente" lupa etiqueta="Cliente" cargando={!emp} valor={textoCliente ?? (b.clienteId ? sub?.codigo || cliente?.nombre || '' : '')} cuenta={sub?.codigo ?? null}
                            placeholder="Código o NIF"
                            ponerTexto={setTextoCliente} lista={(t) => { const q = t.toLowerCase(); return (emp?.clientes ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q) || (c.nif ?? '').toLowerCase().includes(q) || (c.subcuenta?.codigo ?? '').startsWith(q)) }}
                            texto={(c) => `${c.subcuenta ? `${c.subcuenta.codigo} · ` : ''}${c.nombre}${c.nif ? ` · ${c.nif}` : ''}`} elegir={(c) => elegirCliente(c.id)} />}
                    </CampoPl>
                    <CampoPl rotulo="Nombre" para="kf-nombre" gris title={cliente?.nombre}><input id="kf-nombre" readOnly tabIndex={-1} value={cliente?.nombre ?? ''} /></CampoPl>
                    <CampoPl rotulo="N.I.F." para="kf-nif" gris ambar={!!comprobacion('nif')} title={comprobacion('nif')?.texto} datos={marcaComprobacion('nif').datos}>
                      <input id="kf-nif" className="pl-codigo" readOnly tabIndex={-1} value={cliente?.nif ?? ''} />
                      <LupaPl etiqueta="Buscar el cliente por su NIF" puede={!soloLeer} hacer={() => { setTextoCliente(cliente?.nif ?? ''); document.getElementById('kf-cliente')?.focus() }} />
                    </CampoPl>
                    <CampoPl rotulo="Saldo a la fecha" para="ke-saldo" gris title={conEstaFactura !== null ? `Con esta factura: ${cifra(conEstaFactura)}` : undefined}>
                      <input id="ke-saldo" className="pl-num" readOnly tabIndex={-1} data-prueba="saldo-cliente" value={mayor ? cifra(mayor.saldo) : ''} />
                      <LupaPl etiqueta="El mayor del cliente" puede={!!sub} hacer={() => { setVerHist(false); setVerMayor((x) => !x) }} />
                    </CampoPl>
                  </Fila>
                  <Fila columnas="150px minmax(0,1fr)">
                    <CampoPl sitio="f3-1" rotulo="Nº factura" para="kf-numero" gris={soloLeer} ambar={!!comprobacion('repetida')} title={comprobacion('repetida')?.texto} datos={marcaComprobacion('repetida').datos}>
                      <input id="kf-numero" className="pl-codigo" data-casilla={soloLeer ? undefined : ''} readOnly={soloLeer} value={b.numero} onChange={(e) => ed.poner('numero', e.target.value)} />
                    </CampoPl>
                    <CampoPl rotulo="Concepto del asiento" para="kf-concepto" gris title={conceptoVisto}><input id="kf-concepto" readOnly tabIndex={-1} value={conceptoVisto} /></CampoPl>
                  </Fila>
                </Recuadro>

                {/* ── Los importes: la base y el tipo de cada IVA, la retención y el total ── */}
                <Recuadro nombre="Importes"
                  debajo={!soloLeer && <button type="button" className="pl-exp-mas" onClick={ventaLibre} title="Otro tipo de IVA en la misma factura">+ Otro tipo<small>de IVA</small></button>}>
                  {ivaFilas.map((l, idx) => {
                    const primera = idx === 0
                    const tocar = (c: Partial<LineaIva>) => { if (l) ponerIva(idx, c); else ed.poner('iva', [rehacerCuota({ base: '', tipo: tipoLibre(), cuota: '', ...c })]) }
                    return (
                      <Fila key={`iva-${idx}`} columnas="minmax(100px,1fr) 60px minmax(84px,1fr) 14px minmax(116px,1fr) minmax(84px,1fr) 46px minmax(80px,1fr) minmax(104px,1fr)">
                        <CampoPl sitio={idx === 0 ? 'iva-1' : undefined} rotulo={primera ? 'Base imponible' : ''} para={`ke-base-${idx}`} gris={soloLeer}>
                          <input id={`ke-base-${idx}`} className="pl-num" data-casilla={!soloLeer ? '' : undefined} aria-label={`Base ${idx + 1}`} value={l?.base ?? ''} readOnly={soloLeer}
                            onChange={(e) => tocar({ base: e.target.value })}
                            onBlur={() => { if (!l || soloLeer) return; const n = num(l.base); if (n !== null) ponerIva(idx, { base: importeEs(n) }) }} />
                          <span className="pl-unidad">€</span>
                        </CampoPl>
                        <CampoPl rotulo={primera ? '% IVA' : ''} para={`ke-tipo-${idx}`} gris={soloLeer}>
                          <select id={`ke-tipo-${idx}`} data-casilla={!soloLeer ? '' : undefined} aria-label={`Tipo de IVA ${idx + 1}`} value={l?.tipo ?? tipoLibre()} disabled={soloLeer}
                            onChange={(e) => { if (e.target.value) tocar({ tipo: e.target.value }) }}>
                            {[...new Set([...tiposIva.map(String), ...(l ? [l.tipo] : [tipoLibre()])])].filter(Boolean).map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </CampoPl>
                        <CampoPl sitio={idx === 0 ? 'iva-3' : undefined} rotulo={primera ? 'Cuota' : ''} para={`ke-cuota-${idx}`} gris={soloLeer || !l}>
                          <input id={`ke-cuota-${idx}`} className="pl-num" aria-label={`Cuota ${idx + 1}`} value={l?.cuota ?? ''} tabIndex={-1} readOnly={!l || soloLeer} onChange={(e) => l && ponerIva(idx, { cuota: e.target.value }, false)} />
                        </CampoPl>
                        <span className="pl-exp-quitar">{l && b.iva.length > 1 && !soloLeer && <button type="button" className="pl-exp-mas" aria-label={`Quitar el tipo ${l.tipo} %`} tabIndex={-1} onClick={() => ed.poner('iva', b.iva.filter((_, j) => j !== idx))}>×</button>}</span>
                        {primera ? <>
                          <CampoPl rotulo="Retención" para="ke-retencion" gris={soloLeer}>
                            <CasillaLupa id="ke-retencion" etiqueta="Retención" registros={registrosRetencion} gris={soloLeer}
                              valor={b.retencion?.tipo ?? null} vista={(r) => r.descripcion} datos={soloLeer ? undefined : { 'data-casilla': '' }}
                              titulo={b.retencion ? `Retención del ${b.retencion.tipo} %` : 'Sin retención (F4 abre los tipos)'}
                              poner={(r) => ed.poner('retencion', r ? rehacerRetencion({ tipo: r.id, importe: '' }, previa?.base ?? 0) : null)} />
                          </CampoPl>
                          <CampoPl rotulo="Base" para="ke-ret-base" gris><input id="ke-ret-base" className="pl-num" readOnly tabIndex={-1} value={b.retencion ? cifra(previa?.base ?? 0) : ''} /></CampoPl>
                          <CampoPl rotulo="%" para="ke-ret-tipo" gris><input id="ke-ret-tipo" className="pl-num" readOnly tabIndex={-1} value={b.retencion?.tipo ?? ''} /></CampoPl>
                          <CampoPl sitio="iva-10" rotulo="Cuota" para="ke-ret-cuota" gris><input id="ke-ret-cuota" className="pl-num" readOnly tabIndex={-1} value={b.retencion?.importe ?? ''} /></CampoPl>
                          <div className="pl-exp-total" data-ambar={comprobacion('suma') ? 'si' : undefined} title={comprobacion('suma')?.texto} {...marcaComprobacion('suma').datos}>
                            <small>Total factura</small>
                            <b><output id="ke-total" aria-label="Total factura" data-prueba="total">{cifra(total)}</output></b>
                          </div>
                        </> : <><span /><span /><span /><span /><span /></>}
                      </Fila>
                    )
                  })}
                </Recuadro>
                </fieldset>

                {/* ── Las contrapartidas: la subcuenta de ingresos, su nombre, el concepto, la analítica y el importe ── */}
                <fieldset className="pl-exp-campos" disabled={modo === 'hecha_sola'} data-solo-lectura={modo === 'hecha_sola' ? 'si' : undefined}>
                <Recuadro nombre="Contra-partidas"
                  debajo={<>
                    {modo !== 'hecha_sola' && <button type="button" className="pl-exp-mas" title="Otra contrapartida: su subcuenta y su importe"
                      onClick={() => ed.poner('ventas', [...be.ventas, { cuenta: be.ventas[be.ventas.length - 1]?.cuenta ?? '', local: '', importe: '' }])}>+ Otra<small>{be.ventas.length} de {be.ventas.length + 1}</small></button>}
                    <span className="pl-exp-oculto" data-prueba="n-lineas">{be.ventas.length} {be.ventas.length === 1 ? 'línea' : 'líneas'}</span>
                  </>}>
                  <div role="table" aria-label="Las contrapartidas" style={{ display: 'contents' }}>
                  {be.ventas.map((v, i) => {
                    const primera = i === 0
                    return (
                      <div role="row" key={i} data-linea={i} style={{ display: 'contents' }}>
                      <Fila columnas="112px minmax(0,1.2fr) minmax(0,1.4fr) minmax(130px,1fr) minmax(96px,0.6fr) 14px">
                        <CampoPl sitio={primera ? 'c1-1' : undefined} rotulo={primera ? 'Subcuenta ingresos' : ''} para={`kf-venta-${i}`} viene={primera && !soloLeer && !b.ventas[0]?.cuenta && ventaPropuesta ? 'propuesto' : undefined} ambar={!!duda && primera} title={primera ? duda?.texto : undefined}>
                          {modo === 'hecha_sola' ? <input id={`kf-venta-${i}`} className="pl-codigo" readOnly tabIndex={-1} aria-label={`Cuenta de venta ${i + 1}`} value={v.cuenta} data-cuenta={v.cuenta || undefined} />
                            : <Buscador id={`kf-venta-${i}`} lupa etiqueta={`Cuenta de venta ${i + 1}`} cargando={!emp} valor={textoCuenta[i] ?? v.cuenta} cuenta={v.cuenta || null} duda={!!duda && primera}
                                ponerTexto={(t) => setTextoCuenta((x) => ({ ...x, [i]: t }))} lista={(t) => cuentasQueEncajan(t, cuentasVenta, 8)}
                                texto={(c) => `${c.codigo} · ${c.nombre}`} elegir={(c) => { ponerVenta(i, { cuenta: c.codigo }); setTextoCuenta((x) => { const y = { ...x }; delete y[i]; return y }) }}
                                crear={crearCuenta((c) => { ponerVenta(i, { cuenta: c.codigo }); setTextoCuenta((x) => { const y = { ...x }; delete y[i]; return y }) }, 'solo van cuentas de venta (las del 70)')} />}
                        </CampoPl>
                        <CampoPl rotulo={primera ? 'Nombre' : ''} gris title={v.cuenta ? nombreVenta(v.cuenta) : undefined}><input aria-label={`Nombre de la cuenta de venta ${i + 1}`} readOnly tabIndex={-1} value={v.cuenta ? nombreVenta(v.cuenta).toUpperCase() : ''} /></CampoPl>
                        <CampoPl rotulo={primera ? 'Concepto de ingresos' : ''} para={`ke-concepto-${i}`} gris title={conceptoVisto || undefined}><input id={`ke-concepto-${i}`} aria-label={`Concepto de ingresos ${i + 1}`} readOnly tabIndex={-1} value={conceptoVisto} /></CampoPl>
                        {ejeLocal
                          ? <CampoPl rotulo={primera ? `Analítica · ${ejeLocal.nombre.toLowerCase()}` : ''} para={`ke-local-${i}`} gris={soloLeer || !primera} title={primera ? nombreLocal(v.local ?? '') || undefined : 'El local va en la primera línea'}>
                              <CasillaLupa id={`ke-local-${i}`} etiqueta={`${ejeLocal.nombre}${primera ? '' : ` ${i + 1}`}`} registros={registrosLocal} valor={v.local ?? ''}
                                gris={soloLeer || !primera} datos={!soloLeer && primera ? { 'data-casilla': '' } : undefined} vista={(r) => r.descripcion}
                                titulo={primera ? undefined : 'El local va en la primera línea'} poner={(r) => ponerVenta(i, { local: r ? r.id : '' })} />
                            </CampoPl>
                          : <CampoPl rotulo={primera ? 'Analítica' : ''} gris title="Sin analítica: esta empresa no reparte sus ventas por locales"><input aria-label={`Analítica ${i + 1}`} readOnly tabIndex={-1} placeholder="—" value="" /></CampoPl>}
                        <CampoPl sitio={primera ? 'c1-4' : undefined} rotulo={primera ? 'Importe' : ''} para={`ke-importe-${i}`} gris={unaVenta || soloLeer}>
                          <input id={`ke-importe-${i}`} className="pl-num kf-cifra" data-casilla={!unaVenta && !soloLeer ? '' : undefined} aria-label={`Importe de la venta ${i + 1}`}
                            value={unaVenta ? importeEs(previa?.base ?? 0) : v.importe} readOnly={unaVenta || soloLeer}
                            tabIndex={unaVenta ? -1 : 0} onChange={(e) => ponerVenta(i, { importe: e.target.value })} />
                        </CampoPl>
                        <span className="pl-exp-quitar">{!unaVenta && !soloLeer && <button type="button" className="pl-exp-mas" aria-label={`Quitar la cuenta ${i + 1}`} tabIndex={-1} onClick={() => ed.poner('ventas', be.ventas.filter((_, j) => j !== i))}>×</button>}</span>
                      </Fila>
                      </div>
                    )
                  })}
                  </div>
                </Recuadro>
                </fieldset>

                {/* ── El cobro: el apuntado, o el que se apunta al guardar (su asiento en la serie de tesorería) ── */}
                <Recuadro nombre="Cobro"
                  debajo={<button type="button" className="pl-exp-mas" disabled title="Otro cobro: se apunta desde Cobros, una vez guardada la factura">+ Otro<small>cobro</small></button>}>
                  <div role="table" aria-label="El cobro de la factura" style={{ display: 'contents' }}>
                  <div role="row" data-propuesta={modo === 'hecha_sola' ? undefined : 'si'} style={{ display: 'contents' }}>
                  <Fila columnas="112px minmax(0,1fr) 90px minmax(80px,0.5fr) 92px minmax(0,1fr) minmax(0,1fr)">
                    <CampoPl rotulo="Subcuenta cobro" para="kf-cobro" viene={modo !== 'hecha_sola' && origenCobro ? 'propuesto' : undefined} datos={{ 'data-prueba': 'cobro-cuenta' }} title={[nombreDelCobro, origenCobro].filter(Boolean).join(' · ') || 'Pendiente de cobrar'}>
                      {modo === 'hecha_sola' ? <input readOnly tabIndex={-1} id="kf-cobro" className="pl-codigo" aria-label="La cuenta del cobro" placeholder="pendiente" value={cobroApuntado?.cuenta ?? ''} data-cuenta={cobroApuntado?.cuenta} />
                        : <Buscador id="kf-cobro" lupa etiqueta="La cuenta del cobro" cargando={!emp} valor={textoCobro ?? be.cobroCuenta ?? ''} cuenta={be.cobroCuenta || null} placeholder="pendiente"
                            ponerTexto={(t) => { setTextoCobro(t); if (!t.trim()) ed.poner('cobroCuenta', '') }} lista={(t) => cuentasQueEncajan(t, cuentasCobro, 8)}
                            texto={(c) => `${c.codigo} · ${c.nombre}`} elegir={(c) => { ed.poner('cobroCuenta', c.codigo); setTextoCobro(null) }}
                            crear={crearCuenta((c) => { ed.poner('cobroCuenta', c.codigo); setTextoCobro(null) })} />}
                    </CampoPl>
                    <CampoPl rotulo="Nombre" gris title={nombreDelCobro || 'Pendiente de cobrar'}><input aria-label="Nombre de la cuenta del cobro" readOnly tabIndex={-1} placeholder="Pendiente de cobrar" value={nombreDelCobro} /></CampoPl>
                    <CampoPl rotulo="Fecha" para="kf-cobro-fecha" gris={modo === 'hecha_sola'}>
                      {modo === 'hecha_sola' ? <input id="kf-cobro-fecha" className="pl-codigo" readOnly tabIndex={-1} aria-label="La fecha del cobro" value={fechaCorta(cobroApuntado?.fecha)} />
                        : <CasillaFecha id="kf-cobro-fecha" ayuda="" etiqueta="La fecha del cobro" iso={be.cobroCuenta ? be.cobroFecha ?? '' : ''} hoy={hoy} poner={(x) => ed.poner('cobroFecha', x)} />}
                    </CampoPl>
                    <CampoPl rotulo="Importe" para="ke-cobro-importe" gris><input id="ke-cobro-importe" className="pl-num" readOnly tabIndex={-1} aria-label="Importe del cobro" value={importeCobroVisto !== null && cuentaCobroVista ? cifra(importeCobroVisto) : ''} /></CampoPl>
                    <CampoPl rotulo="Asiento de cobro" para="ke-cobro-doc" gris title={serieCobro.serie ? `Serie ${serieCobro.serie} · ${serieCobro.nombre}` : 'Sin cobro: no hay asiento'}>
                      <input id="ke-cobro-doc" className="pl-codigo" aria-label="Documento del cobro" readOnly tabIndex={-1}
                        value={serieCobro.serie ? `S${serieCobro.serie} · ${modo === 'hecha_sola' && cobroApuntado?.numero ? cobroApuntado.numero : 'nuevo'}` : ''} />
                    </CampoPl>
                    <CampoPl rotulo="Concepto" para="ke-cobro-concepto" gris title={[conceptoCobro, asientoDelCobro].filter(Boolean).join(' · ') || undefined}><input id="ke-cobro-concepto" aria-label="Concepto del cobro" readOnly tabIndex={-1} value={conceptoCobro} /></CampoPl>
                    <CampoPl rotulo="Observaciones" para="ke-observaciones" gris title="Aún no está en Sumied: las observaciones de la expedida no se guardan todavía"><input id="ke-observaciones" aria-label="Observaciones" readOnly tabIndex={-1} placeholder="Aún no está en Sumied" value="" /></CampoPl>
                  </Fila>
                  </div>
                  </div>
                  {modo !== 'hecha_sola' && origenCobro && <span className="pl-exp-oculto" data-prueba="origen-cobro">{origenCobro}</span>}
                  {asientoDelCobro && <p className="pl-exp-nota kf-pago-asiento" data-prueba="cobro-asiento">{asientoDelCobro}</p>}
                </Recuadro>

                {/* ── Otros datos: las fechas contable y fiscal y el desglose del IVA (el ⊕ de «Tipo de operación» abre lo demás) ── */}
                <Recuadro nombre="Otros datos">
                  <Fila columnas="92px 92px minmax(0,0.8fr) minmax(0,1fr) minmax(0,1.3fr)">
                    <CampoPl rotulo="F. contable" para="ke-fecha-contable" gris><input id="ke-fecha-contable" className="pl-codigo" readOnly tabIndex={-1} value={fechaCorta(otros.fechaContable)} /></CampoPl>
                    <CampoPl rotulo="F. fiscal" para="ke-fecha-fiscal" gris><input id="ke-fecha-fiscal" className="pl-codigo" readOnly tabIndex={-1} value={fechaCorta(otros.fechaFiscal)} /></CampoPl>
                    <CampoPl rotulo="Tipo de factura" para="ke-tipo-factura" gris title={`${otros.tipoFactura.codigo} · ${otros.tipoFactura.texto}`}><input id="ke-tipo-factura" readOnly tabIndex={-1} value={`${otros.tipoFactura.codigo} · ${otros.tipoFactura.texto}`} /></CampoPl>
                    <CampoPl rotulo="Clave régimen especial" para="ke-clave" gris title={`${otros.clave.codigo} · ${otros.clave.texto}`}><input id="ke-clave" readOnly tabIndex={-1} value={`${otros.clave.codigo} · ${otros.clave.texto}`} /></CampoPl>
                    <CampoPl rotulo="Desglose de I.V.A." para="ke-desglose" gris title={`${otros.desglose.codigo} · ${otros.desglose.texto}`}><input id="ke-desglose" readOnly tabIndex={-1} value={`${otros.desglose.codigo} · ${otros.desglose.texto}`} /></CampoPl>
                  </Fila>
                  {otrosAbierto && (
                    <div className="pl-exp-marcas" title="Aún no está en Sumied: se ven como en ERP10, sin marcar">
                      <label><input type="checkbox" checked={false} disabled readOnly /> No incluir en declaración de I.V.A.</label>
                      <label><input type="checkbox" checked={false} disabled readOnly /> Modificación de bases y cuotas</label>
                      <label><input type="checkbox" checked={false} disabled readOnly /> Factura emitida por terceros</label>
                      <label><input type="checkbox" checked={false} disabled readOnly /> No incluir en modelo 347</label>
                      <label><input type="checkbox" checked={false} disabled readOnly /> Transmisión de inmuebles</label>
                    </div>
                  )}
                </Recuadro>

                {duda && (
                  <div className="pl-exp-duda">
                    <Duda texto={duda.texto}
                      principal={{ texto: `Dejar ${duda.dejar.cuenta}`, hacer: () => { ponerVenta(0, { cuenta: duda.dejar.cuenta }); setDecidida(`${claveFicha}:${b.clienteId}`) } }}
                      secundario={{ texto: `Cambiar a ${duda.cambiar.cuenta}`, hacer: () => { ponerVenta(0, { cuenta: duda.cambiar.cuenta }); setDecidida(`${claveFicha}:${b.clienteId}`) } }} />
                  </div>
                )}

                {/* ── El asiento que se genera: siempre a la vista, abajo ── */}
                <div className="pl-exp-asiento">
                  <CajaPl titulo="El asiento que se genera" etiqueta="El asiento que sale"
                    nota={<span data-prueba="titulo-visual">{modo === 'hecha_sola' ? `validado${asiento?.numero ? ` · asiento 1 / ${asiento.numero}` : ''}` : '● se rehace al teclear'}</span>}
                    acciones={<Boton icono={<Pencil aria-hidden="true" />} disabled={!entryId} title={entryId ? 'Ver y retocar el asiento' : 'Se puede editar una vez guardada'} aria-label="Abrir el asiento" onClick={() => { if (entryId) abrir(rutaAsiento(entryId)) }}>Editar el asiento</Boton>}
                    pie={<span className="pl-exp-asiento-pie">
                      <span>{fechaCorta(asiento?.fecha ?? b.fecha)} · {filasAsiento.length} {filasAsiento.length === 1 ? 'apunte' : 'apuntes'}</span>
                      <span>Total debe <b>{cifra(sumaDebe)}</b></span>
                      <span>Total haber <b>{cifra(sumaHaber)}</b></span>
                      <span title={etiqueta.texto}><Pastilla tono={descuadre === 0 && filasAsiento.length ? 'turquesa' : filasAsiento.length ? 'ambar' : 'neutro'}>Descuadre {cifra(descuadre)}</Pastilla></span>
                      <span className="pl-exp-oculto" data-tono={modo === 'hecha_sola' ? 'bien' : etiqueta.tono} data-prueba="cuadra">{etiqueta.texto}</span>
                    </span>}>
                    <Rejilla etiqueta="El asiento que se genera" columnas={colsAsiento} filas={filasAsiento} clave={(l) => l.k}
                      vacia={etiqueta.texto} />
                  </CajaPl>
                </div>
              </div>
              )}
            </div>
            {hayPdf && (
              <PanelDocumento documento={documento} acepta={ACEPTA_PAPEL} barraErp10 otraPrimero={false} raya={{ usuario: userId }} verOtra={verMayor || verHist} alVolverDeOtra={() => { setVerMayor(false); setVerHist(false) }}
                deSalida={parteDelPdfAlAbrir} alElegir={modo === 'hecha_sola' && doc.datos?.r ? undefined : (file) => setFichero({ file, url: URL.createObjectURL(file) })}
                otra={otraDelPanel(
                  <MayorEnElPanel nombre={cliente?.nombre ?? null} subcuenta={sub?.codigo ?? ''} ejercicio={ejercicio} apuntes={mayor?.apuntes ?? (sub ? null : [])} hay={!!cliente}
                    estaFactura={modo === 'hecha_sola' || !total ? null : { fecha: b.fecha, numero: b.numero, importe: total }} signo={1} queDebe="nos debe" sinElegir="Elige el cliente y sale su mayor." />
                )} />
            )}
          </div>
          <BarraTeclas teclas={[['Tab / Intro', 'siguiente campo'], ['F4', 'lupa'], ['Intro', 'al final, contabiliza y pasa a la siguiente'], ['Esc', 'cierra']]}
            derecha={`Periodo ${ejercicio} · Serie ${SERIE_EXPEDIDAS} Facturas expedidas · Documento ${docVisto.valor || 'nuevo'}`} />
        </Ventana>
        {localizar && empresa && (
          <LocalizacionRegistros companyId={empresa} serie={SERIE_EXPEDIDAS} anio={anioSerie}
            alCerrar={() => setLocalizar(false)} alElegir={(d) => { setLocalizar(false); abrirDeLaSerie(d) }} />
        )}
        {verBorrado && empresa && accountId && asiento && (
          <BorradoDocumentos accountId={accountId} companyId={empresa} quien={userName ?? null}
            asiento={{ id: asiento.id, serie: SERIE_EXPEDIDAS, numero: asiento.numero ?? null, fecha: asiento.fecha ?? b.fecha, concepto: asiento.concepto ?? '', estado: asiento.estado }}
            alCerrar={() => setVerBorrado(false)} alHecho={(texto) => { setVerBorrado(false); setAviso({ tono: 'ok', texto }); setVuelta((x) => x + 1) }} />
        )}
      </div>
      </FaltaEn.Provider>
    )
  }

  return (
    <FaltaEn.Provider value={faltaEn}>
    <div className="kf-ficha kf-emitida kr" ref={raiz} onKeyDown={(e) => { marcarTocada(); alPulsar(e) }} onPointerDown={marcarTocada} data-prueba="ficha-emitida-nucleo" data-modo={modo} aria-busy={cargando || undefined}>
      {salida.aviso}
      <div className="kf-cuerpo kr-cuerpo">
        <div className="kf-izquierda kr-izquierda">
          <Ventana id="ke" titulo={de === 'nueva' ? 'Introducción de facturas expedidas · nueva' : 'Introducción de facturas expedidas'} pestanas={['Datos factura']}
            alCerrar={() => (pestana?.cerrar ? pestana.cerrar() : salida.pedirSalir(() => navegar(rutaFacturasVenta())))}>
            <div className="kr-dos">
            <div className="kr-ficha-col">
            <Barra
              guardar={{ hacer: () => void guardarYSiguiente(), puede: puede && !cargando, titulo: modo === 'hecha_sola' ? 'La siguiente (Intro)' : 'Guardar, validar y la siguiente (Intro)', datos: { 'data-guardar-y-siguiente': '' } }}
              cancelar={{ hacer: () => ed.descartar(), puede: ed.hay, titulo: 'Cancelar lo escrito (Esc)' }}
              nuevo={{ hacer: () => salida.pedirSalir(() => abrir(rutaNuevaFacturaVenta())), puede: de !== 'nueva', titulo: 'Factura nueva, a mano' }}
              anterior={{ hacer: () => abrirDeLaSerie(vecinosSerie.antes), puede: !!vecinosSerie.antes, titulo: vecinosSerie.antes ? `El documento anterior de la serie ${SERIE_EXPEDIDAS} (${vecinosSerie.antes.erp10Documento ?? vecinosSerie.antes.numero})` : `No hay anterior en la serie ${SERIE_EXPEDIDAS}` }}
              siguiente={{ hacer: () => abrirDeLaSerie(vecinosSerie.despues), puede: !!vecinosSerie.despues, titulo: vecinosSerie.despues ? `El documento siguiente de la serie ${SERIE_EXPEDIDAS} (${vecinosSerie.despues.erp10Documento ?? vecinosSerie.despues.numero})` : `No hay siguiente en la serie ${SERIE_EXPEDIDAS}` }}
              documento={{ hacer: () => { if (documento) window.open(documento.url, '_blank', 'noopener') }, puede: !!documento, hay: !!documento, titulo: documento ? 'Abrir el documento' : 'Sin documento' }}
              extra={<>
                {cliente
                  ? <Link className="kp-barra-texto kr-barra-prov" to={rutaConta(CONTA.rutas.tercero, { partyId: cliente.id })} data-prueba="ficha-cliente">Ficha cliente <Personas /></Link>
                  : <span className="kp-barra-texto kr-barra-prov" aria-disabled="true" title="Elige el cliente">Ficha cliente <Personas /></span>}
                <Mas de={de} entryId={entryId} abrirCompleta={() => setCompleta(facturaId)} borrar={asiento ? () => setVerBorrado(true) : undefined} />
                {se?.puede && <button type="button" className="kp-barra-texto" data-boton="modificar" onClick={() => setModificando(true)} title="Corregir esta factura sin rectificativa: el número no cambia"><Pencil size={14} aria-hidden="true" /> Modificar</button>}
              </>}
              aviso={<>
                {!cargando && <span className="kr-oculto"><EstadoFicha {...estado} /></span>}
                {!cargando && <span className="kr-oculto"><LineaErp10 linea={erp10.linea} companyId={empresa} entryId={entryId || null} fecha={asiento?.fecha ?? null} quien={userName} releer={erp10.releer} /></span>}
                {aviso && <span className="kp-aviso" data-tono={aviso.tono === 'ok' ? 'bien' : 'ambar'} role="status" data-prueba="aviso-ficha" title={aviso.texto}>{aviso.texto}</span>}
                {colaTexto && <span className="kf-cola">{colaTexto}</span>}
              </>}
            />
            {condiciones}
            {aviso && aviso.tono !== 'ok' && <p className="kr-falta-linea" role="alert" data-prueba="falta-linea">{aviso.texto}</p>}
            <div className="kr-pantalla">
              {cargando ? <p className="kf-panel-nota" aria-busy="true">Abriendo la factura…</p> : (
              <div className="kr-lienzo" data-analitica={ejeLocal ? 'si' : 'no'} data-ejes={ejeLocal ? 'local' : ''} style={{ ['--kr-iva-mas' as string]: String(filasIva - 2) } as CSSProperties}>
              <fieldset className="kf-solo-lectura kr-campos" disabled={soloLeer} data-solo-lectura={soloLeer ? 'si' : undefined}>
                {/* ── Datos factura: tres filas, como ERP10 ── */}
                <h2 className="kr-hd" data-k="datos" data-pieza="bloque"><span>Datos factura</span></h2>
                <Caja sitio="f1-1" rotulo="Tipo de introducción" para="ke-tipo" rotuloGris gris><input id="ke-tipo" readOnly tabIndex={-1} value="Factura expedida" /></Caja>
                <Caja sitio="f1-2" rotulo="Periodo contable" para="ke-ejercicio" gris>
                  <input id="ke-ejercicio" readOnly tabIndex={-1} value={ejercicio} />
                  <LupaSola etiqueta="Los periodos" puede={false} hacer={() => undefined} />
                </Caja>
                <Caja sitio="f1-3" gris><input id="kf-declara" aria-label="Se declara en" readOnly tabIndex={-1} value={`Ejercicio ${ejercicio}`} title={`Se declara en el ${trimestreDe(b.fecha)}`} /></Caja>
                <Caja sitio="f1-s1" rotulo="Serie" para="ke-serie" gris>
                  <input id="ke-serie" readOnly tabIndex={-1} value={String(SERIE_EXPEDIDAS)} />
                  <LupaSola etiqueta="Las series" puede={false} hacer={() => undefined} />
                </Caja>
                <Caja sitio="f1-s2" gris><input aria-label="Nombre de la serie" readOnly tabIndex={-1} value="FACTURAS EXPEDIDAS" /></Caja>
                <Caja sitio="f1-4" rotulo="Documento" para="kf-serie" gris>
                  <input id="kf-serie" readOnly tabIndex={-1} data-prueba="documento" value={docVisto.valor}
                    title={enSerie ? ayudaDelDocumento({ serie: SERIE_EXPEDIDAS, numero: enSerie.numero, erp10Serie: enSerie.erp10Serie, erp10Documento: enSerie.erp10Documento }) : docVisto.titulo} />
                  {/* E2 · La lupa del Documento: «Localización de registros» de la serie 1, como ERP10. */}
                  <LupaSola etiqueta="Localización de registros" puede={!!empresa} hacer={() => setLocalizar(true)} />
                </Caja>
                <Caja sitio="f1-5" rotulo="Fecha introducción" para="ke-contable" gris>
                  <input id="ke-contable" readOnly tabIndex={-1} value={fechaCorta(asiento?.fecha ?? b.fecha)} />
                  <Calendario para="ke-contable" />
                </Caja>
                <Caja sitio="f1-6" rotulo="Fecha factura" para="kf-fecha" ambar={!!comprobacion('periodo')} {...marcaComprobacion('periodo')}>
                  {soloLeer ? <input id="kf-fecha" readOnly tabIndex={-1} value={fechaCorta(b.fecha)} />
                    : <CasillaFecha id="kf-fecha" ayuda="" etiqueta="Fecha factura" iso={b.fecha} hoy={hoy} poner={(x) => ed.poner('fecha', x)} />}
                  <Calendario para="kf-fecha" />
                </Caja>

                <Caja sitio="f2-1" rotulo="Cliente" para="kf-cliente">
                  {soloLeer ? <input id="kf-cliente" readOnly tabIndex={-1} value={sub?.codigo ?? cliente?.nombre ?? ''} data-cuenta={sub?.codigo} />
                    : <Buscador id="kf-cliente" lupa etiqueta="Cliente" cargando={!emp} valor={textoCliente ?? (b.clienteId ? sub?.codigo || cliente?.nombre || '' : '')} cuenta={sub?.codigo ?? null}
                        placeholder="Código o NIF"
                        ponerTexto={setTextoCliente} lista={(t) => { const q = t.toLowerCase(); return (emp?.clientes ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q) || (c.nif ?? '').toLowerCase().includes(q) || (c.subcuenta?.codigo ?? '').startsWith(q)) }}
                        texto={(c) => `${c.subcuenta ? `${c.subcuenta.codigo} · ` : ''}${c.nombre}${c.nif ? ` · ${c.nif}` : ''}`} elegir={(c) => elegirCliente(c.id)} />}
                </Caja>
                <Caja sitio="f2-2" rotulo="Saldo a la fecha" para="ke-saldo" gris num lupa="grande">
                  <input id="ke-saldo" readOnly tabIndex={-1} data-prueba="saldo-cliente" value={mayor ? cifra(mayor.saldo) : ''}
                    title={conEstaFactura !== null ? `Con esta factura: ${cifra(conEstaFactura)}` : undefined} />
                  <LupaSola etiqueta="El mayor del cliente" puede={!!sub} hacer={() => { setVerHist(false); setVerMayor((x) => !x) }} />
                </Caja>
                <Caja sitio="f2-3" rotulo="N.I.F." para="kf-nif" ambar={!!comprobacion('nif')} {...marcaComprobacion('nif')}>
                  <input id="kf-nif" readOnly tabIndex={-1} value={cliente?.nif ?? ''} />
                  <LupaSola etiqueta="Buscar el cliente por su NIF" puede={!soloLeer} hacer={() => { setTextoCliente(cliente?.nif ?? ''); document.getElementById('kf-cliente')?.focus() }} />
                </Caja>
                <Caja sitio="f2-4" rotulo="Nombre" para="kf-nombre"><input id="kf-nombre" readOnly tabIndex={-1} value={cliente?.nombre ?? ''} title={cliente?.nombre} /></Caja>

                <Caja sitio="f3-1" rotulo="Nº Factura" para="kf-numero" ambar={!!comprobacion('repetida')} {...marcaComprobacion('repetida')}>
                  <input id="kf-numero" data-casilla={soloLeer ? undefined : ''} readOnly={soloLeer} value={b.numero} onChange={(e) => ed.poner('numero', e.target.value)} />
                </Caja>
                <Caja sitio="f3-2" rotulo="Concepto asiento" para="kf-concepto">
                  <input id="kf-concepto" readOnly tabIndex={-1} value={conceptoVisto} title={conceptoVisto} />
                </Caja>
                <Caja sitio="f3-3" rotulo="Tipo de operación" para="kf-operacion" lupa="antes" gris
                  mas={<BotonMas17 etiqueta="Otros datos" lleno abierto={otrosAbierto} hacer={() => setOtrosAbierto((x) => !x)} />}>
                  <input id="kf-operacion" readOnly tabIndex={-1} value={operacion ?? ''} title={operacion ? `${operacion} · de su ficha` : undefined} />
                </Caja>
                <div className="kr-sep" aria-hidden="true" />

                {/* ── I.V.A. · Retención · Total factura ── */}
                <h2 className="kr-hd3" data-k="iva" data-pieza="bloque"><span>I.V.A.</span></h2>
                <h2 className="kr-hd3" data-k="ret"><span>Retención</span></h2>
                <h2 className="kr-hd3" data-k="total"><span>Total factura</span></h2>
                {Array.from({ length: filasIva * 2 }, (_, idx) => {
                  const l = b.iva[idx] ?? null
                  const fila = Math.floor(idx / 2)
                  const g = idx % 2
                  const libre = !l && idx === b.iva.length && !soloLeer
                  const estilo = { ['--kr-iva-fila' as string]: String(fila) } as CSSProperties
                  const rot = (t: string) => (fila === 0 ? t : undefined)
                  const tocar = (c: Partial<LineaIva>) => {
                    if (l) ponerIva(idx, c)
                    else if (libre) ed.poner('iva', [...b.iva, rehacerCuota({ base: '', tipo: tipoLibre(), cuota: '', ...c })])
                  }
                  return (
                    <div key={`iva-${idx}`} style={{ display: 'contents' }}>
                      <Caja sitio={`iva-${g * 3 + 1}`} rotulo={rot('Base')} para={`ke-base-${idx}`} centro num estilo={estilo}>
                        <input id={`ke-base-${idx}`} data-casilla={l && !soloLeer ? '' : undefined} aria-label={l ? `Base ${idx + 1}` : libre ? 'Otro tipo de IVA: base' : 'Hueco del IVA'} value={l?.base ?? ''} readOnly={soloLeer || (!l && !libre)} tabIndex={l || libre ? undefined : -1}
                          onChange={(e) => tocar({ base: e.target.value })}
                          onBlur={() => { if (!l || soloLeer) return; const n = num(l.base); if (n !== null) ponerIva(idx, { base: importeEs(n) }) }} />
                      </Caja>
                      <Caja sitio={`iva-${g * 3 + 2}`} rotulo={rot('%')} para={`ke-tipo-${idx}`} centro estilo={estilo}>
                        <select id={`ke-tipo-${idx}`} data-casilla={l && !soloLeer ? '' : undefined} aria-label={l ? `Tipo de IVA ${idx + 1}` : libre ? 'Otro tipo de IVA: %' : 'Hueco del IVA: %'} value={l?.tipo ?? ''} disabled={soloLeer || (!l && !libre)} tabIndex={l || libre ? undefined : -1}
                          onChange={(e) => { if (e.target.value) tocar({ tipo: e.target.value }) }}>
                          {!l && <option value="" />}
                          {[...new Set([...tiposIva.map(String), ...(l ? [l.tipo] : [])])].filter(Boolean).map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </Caja>
                      <Caja sitio={`iva-${g * 3 + 3}`} rotulo={rot('Cuota')} para={`ke-cuota-${idx}`} centro num estilo={estilo}>
                        <input id={`ke-cuota-${idx}`} aria-label={l ? `Cuota ${idx + 1}` : libre ? 'Otro tipo de IVA: cuota' : 'Hueco del IVA: cuota'} value={l?.cuota ?? ''} tabIndex={-1} readOnly={!l || soloLeer} onChange={(e) => l && ponerIva(idx, { cuota: e.target.value }, false)} />
                        {l && b.iva.length > 1 && !soloLeer && <button type="button" className="kr-quitar" aria-label={`Quitar el tipo ${l.tipo} %`} tabIndex={-1} onClick={() => ed.poner('iva', b.iva.filter((_, j) => j !== idx))}>×</button>}
                      </Caja>
                    </div>
                  )
                })}
                <Caja sitio="iva-7" rotulo="Tipo de retención" para="ke-retencion">
                  <CasillaLupa id="ke-retencion" etiqueta="Retención" registros={registrosRetencion} gris={soloLeer}
                    valor={b.retencion?.tipo ?? null} vista={(r) => r.descripcion} datos={soloLeer ? undefined : { 'data-casilla': '' }}
                    titulo={b.retencion ? `Retención del ${b.retencion.tipo} %` : 'Sin retención (F4 abre los tipos)'}
                    poner={(r) => ed.poner('retencion', r ? rehacerRetencion({ tipo: r.id, importe: '' }, previa?.base ?? 0) : null)} />
                </Caja>
                <Caja sitio="iva-8" rotulo="Base" para="ke-ret-base" centro num gris><input id="ke-ret-base" readOnly tabIndex={-1} value={b.retencion ? cifra(previa?.base ?? 0) : ''} /></Caja>
                <Caja sitio="iva-9" rotulo="%" para="ke-ret-tipo" centro gris><input id="ke-ret-tipo" readOnly tabIndex={-1} value={b.retencion?.tipo ?? ''} /></Caja>
                <Caja sitio="iva-10" rotulo="Cuota" para="ke-ret-cuota" centro num gris><input id="ke-ret-cuota" readOnly tabIndex={-1} value={b.retencion?.importe ?? ''} /></Caja>
                <Caja sitio="iva-11" num total ambar={!!comprobacion('suma')} {...marcaComprobacion('suma')}>
                  <input id="ke-total" readOnly tabIndex={-1} aria-label="Total factura" value={cifra(total)} />
                  <span className="kr-oculto" data-prueba="total">{cifra(total)}</span>
                </Caja>
              </fieldset>

              {/* ── Contrapartida/s: la subcuenta de ingresos y su nombre, el concepto y el importe; con locales, la fila 2 ── */}
              <h2 className="kr-hd" data-k="contra" data-pieza="bloque">
                <span>Contrapartida/s</span>
                <span className="kr-oculto"><span data-prueba="n-lineas">{be.ventas.length} {be.ventas.length === 1 ? 'línea' : 'líneas'}</span></span>
              </h2>
              <fieldset className="kf-solo-lectura kr-campos" disabled={modo === 'hecha_sola'} data-solo-lectura={modo === 'hecha_sola' ? 'si' : undefined}>
              <div className="kr-lineas" role="table" aria-label="Las contrapartidas" data-analitica={ejeLocal ? 'si' : undefined}>
                {be.ventas.map((v, i) => {
                  const primera = i === 0
                  const ultima = i === be.ventas.length - 1
                  const otraLinea = ultima && modo !== 'hecha_sola'
                    ? <BotonMas17 etiqueta="Otra línea" titulo="Otra contrapartida: su subcuenta y su importe"
                        hacer={() => ed.poner('ventas', [...be.ventas, { cuenta: be.ventas[i]?.cuenta ?? '', local: '', importe: '' }])} />
                    : undefined
                  return (
                    <div className="kr-linea" role="row" key={i} data-linea={i}>
                      <Caja sitio="c1-1" rotulo={primera ? 'Subcuenta ingresos' : undefined} para={`kf-venta-${i}`} ambar={!!duda && primera} title={primera ? duda?.texto : undefined}>
                        {modo === 'hecha_sola' ? <input id={`kf-venta-${i}`} readOnly tabIndex={-1} aria-label={`Cuenta de venta ${i + 1}`} value={v.cuenta} data-cuenta={v.cuenta || undefined} />
                          : <Buscador id={`kf-venta-${i}`} lupa etiqueta={`Cuenta de venta ${i + 1}`} cargando={!emp} valor={textoCuenta[i] ?? v.cuenta} cuenta={v.cuenta || null} duda={!!duda && primera}
                              ponerTexto={(t) => setTextoCuenta((x) => ({ ...x, [i]: t }))} lista={(t) => cuentasQueEncajan(t, cuentasVenta, 8)}
                              texto={(c) => `${c.codigo} · ${c.nombre}`} elegir={(c) => { ponerVenta(i, { cuenta: c.codigo }); setTextoCuenta((x) => { const y = { ...x }; delete y[i]; return y }) }}
                              crear={crearCuenta((c) => { ponerVenta(i, { cuenta: c.codigo }); setTextoCuenta((x) => { const y = { ...x }; delete y[i]; return y }) }, 'solo van cuentas de venta (las del 70)')} />}
                      </Caja>
                      <Caja sitio="c1-2" gris><NombreDeCuenta etiqueta={`Nombre de la cuenta de venta ${i + 1}`} valor={v.cuenta ? nombreVenta(v.cuenta).toUpperCase() : ''} /></Caja>
                      <Caja sitio="c1-3" rotulo={primera ? 'Concepto de ingresos' : undefined} para={`ke-concepto-${i}`} gris>
                        <input id={`ke-concepto-${i}`} aria-label={`Concepto de ingresos ${i + 1}`} readOnly tabIndex={-1} value={conceptoVisto} title={conceptoVisto || undefined} />
                      </Caja>
                      <Caja sitio="c1-4" rotulo={primera ? 'Importe' : undefined} para={`ke-importe-${i}`} num mas={ejeLocal ? undefined : otraLinea}>
                        <input id={`ke-importe-${i}`} className="kf-cifra" data-casilla={!unaVenta && !soloLeer ? '' : undefined} aria-label={`Importe de la venta ${i + 1}`}
                          value={unaVenta ? importeEs(previa?.base ?? 0) : v.importe} readOnly={unaVenta || soloLeer}
                          tabIndex={unaVenta ? -1 : 0} onChange={(e) => ponerVenta(i, { importe: e.target.value })} />
                        {!unaVenta && !soloLeer && <button type="button" className="kr-quitar" aria-label={`Quitar la cuenta ${i + 1}`} tabIndex={-1} onClick={() => ed.poner('ventas', be.ventas.filter((_, j) => j !== i))}>×</button>}
                      </Caja>
                      {ejeLocal && <>
                        <Caja sitio="c2-1" rotulo={primera ? ejeLocal.nombre : undefined} para={`ke-local-${i}`}>
                          <CasillaLupa id={`ke-local-${i}`} etiqueta={`${ejeLocal.nombre}${primera ? '' : ` ${i + 1}`}`} registros={registrosLocal} valor={v.local ?? ''}
                            gris={soloLeer || !primera} datos={!soloLeer && primera ? { 'data-casilla': '' } : undefined}
                            titulo={primera ? undefined : 'El local va en la primera línea'} poner={(r) => ponerVenta(i, { local: r ? r.id : '' })} />
                        </Caja>
                        <Caja sitio="c2-2" gris><input aria-label={`Nombre del ${ejeLocal.nombre.toLowerCase()}${primera ? '' : ` ${i + 1}`}`} readOnly tabIndex={-1} value={registrosLocal.find((r) => r.id === (v.local ?? ''))?.descripcion ?? ''} title={registrosLocal.find((r) => r.id === (v.local ?? ''))?.descripcion || undefined} /></Caja>
                        <Caja sitio="c2-7" rotulo={primera ? 'Importe' : undefined} para={`ke-reparto-${i}`} num mas={otraLinea}>
                          <input id={`ke-reparto-${i}`} aria-label={`Importe del reparto ${i + 1}`} readOnly tabIndex={-1} value={unaVenta ? importeEs(previa?.base ?? 0) : v.importe} />
                        </Caja>
                      </>}
                    </div>
                  )
                })}
              </div>
              </fieldset>

              {/* ── Cobro factura: el apuntado, o el que se apunta al guardar ── */}
              <h2 className="kr-hd" data-k="pago" data-pieza="bloque">
                <span>Cobro factura</span>
                {modo !== 'hecha_sola' && origenCobro && <span className="kr-oculto" data-prueba="origen-cobro">{origenCobro}</span>}
              </h2>
              <div className="kr-pagos" role="table" aria-label="El cobro de la factura">
                <div className="kr-pago-fila" role="row" data-propuesta={modo === 'hecha_sola' ? undefined : 'si'}>
                  <Caja sitio="p1-1" rotulo="Periodo" para="ke-cobro-periodo" gris><input id="ke-cobro-periodo" aria-label="Periodo del cobro" readOnly tabIndex={-1} value={cuentaCobroVista ? (fechaCobroVista || b.fecha).slice(0, 4) : ''} /></Caja>
                  <Caja sitio="p1-s1" rotulo="Serie" gris><input aria-label="Serie del cobro" readOnly tabIndex={-1} value={serieCobro.serie ? String(serieCobro.serie) : ''} /><LupaSola etiqueta="Las series" puede={false} hacer={() => undefined} /></Caja>
                  <Caja sitio="p1-s2" gris><input aria-label="Nombre de la serie del cobro" readOnly tabIndex={-1} value={serieCobro.nombre} /></Caja>
                  <Caja sitio="p1-3" rotulo="Docum." para="ke-cobro-doc" gris><input id="ke-cobro-doc" aria-label="Documento del cobro" readOnly tabIndex={-1} value={modo === 'hecha_sola' && cobroApuntado?.numero ? String(cobroApuntado.numero) : ''} title="Lo pone el programa al apuntarlo" /></Caja>
                  <Caja sitio="p1-4" rotulo="Subcuenta cobro" para="kf-cobro" datos={{ 'data-prueba': 'cobro-cuenta' }} title={[nombreDelCobro, origenCobro].filter(Boolean).join(' · ') || 'Pendiente de cobrar'}>
                    {modo === 'hecha_sola' ? <input readOnly tabIndex={-1} id="kf-cobro" aria-label="La cuenta del cobro" value={cobroApuntado?.cuenta ?? ''} data-cuenta={cobroApuntado?.cuenta} />
                      : <Buscador id="kf-cobro" lupa etiqueta="La cuenta del cobro" cargando={!emp} valor={textoCobro ?? be.cobroCuenta ?? ''} cuenta={be.cobroCuenta || null}
                          ponerTexto={(t) => { setTextoCobro(t); if (!t.trim()) ed.poner('cobroCuenta', '') }} lista={(t) => cuentasQueEncajan(t, cuentasCobro, 8)}
                          texto={(c) => `${c.codigo} · ${c.nombre}`} elegir={(c) => { ed.poner('cobroCuenta', c.codigo); setTextoCobro(null) }}
                          crear={crearCuenta((c) => { ed.poner('cobroCuenta', c.codigo); setTextoCobro(null) })} />}
                  </Caja>
                  <Caja sitio="p1-5" rotulo="Fecha" para="kf-cobro-fecha">
                    {modo === 'hecha_sola' ? <input id="kf-cobro-fecha" readOnly tabIndex={-1} aria-label="La fecha del cobro" value={fechaCorta(cobroApuntado?.fecha)} />
                      : <CasillaFecha id="kf-cobro-fecha" ayuda="" etiqueta="La fecha del cobro" iso={be.cobroCuenta ? be.cobroFecha ?? '' : ''} hoy={hoy} poner={(x) => ed.poner('cobroFecha', x)} />}
                  </Caja>
                  <Caja sitio="p1-6" rotulo="Concepto" para="ke-cobro-concepto" gris>
                    <input id="ke-cobro-concepto" aria-label="Concepto del cobro" readOnly tabIndex={-1} value={conceptoCobro} title={[conceptoCobro, asientoDelCobro].filter(Boolean).join(' · ') || undefined} />
                    {/* El nombre de la cuenta y el asiento que hará al guardar: ERP10 no los enseña aquí; para el lector de pantalla y el `title`. */}
                    <span className="kr-oculto"><NombreDeCuenta etiqueta="Nombre de la cuenta del cobro" valor={nombreDelCobro} placeholder="Pendiente de cobrar" /></span>

                  </Caja>
                  <Caja sitio="p1-7" rotulo="Importe" para="ke-cobro-importe" num gris
                    mas={<BotonMas17 etiqueta="Otro cobro" puede={false} titulo="Otro cobro: se apunta desde Cobros, una vez guardada la factura" hacer={() => undefined} />}>
                    <input id="ke-cobro-importe" readOnly tabIndex={-1} aria-label="Importe del cobro" value={importeCobroVisto !== null && cuentaCobroVista ? cifra(importeCobroVisto) : ''} />
                  </Caja>
                </div>
              </div>

              {/* ── Observaciones: como ERP10 (la expedida de Sumied aún no las guarda) ── */}
              <h2 className="kr-hd" data-k="obs" data-pieza="bloque"><span>Observaciones</span></h2>
              <Caja sitio="obs-1" campo="obs-1" gris>
                <input id="ke-observaciones" aria-label="Observaciones" readOnly tabIndex={-1} value="" title="Las observaciones de la expedida aún no se guardan en Sumied" />
              </Caja>

              {otrosAbierto && (
                <OtrosDatos alCerrar={() => setOtrosAbierto(false)}>
                  <KCasilla rotulo="Fecha contable" htmlFor="ke-fecha-contable"><input id="ke-fecha-contable" readOnly tabIndex={-1} value={fechaCorta(otros.fechaContable)} /></KCasilla>
                  <KCasilla rotulo="Fecha fiscal" htmlFor="ke-fecha-fiscal"><input id="ke-fecha-fiscal" readOnly tabIndex={-1} value={fechaCorta(otros.fechaFiscal)} /></KCasilla>
                  <KCasilla rotulo="Tipo de factura" htmlFor="ke-tipo-factura" className="kp-ancha"><input id="ke-tipo-factura" readOnly tabIndex={-1} value={`${otros.tipoFactura.codigo} · ${otros.tipoFactura.texto}`} /></KCasilla>
                  <KCasilla rotulo="Clave régimen especial" htmlFor="ke-clave" className="kp-ancha"><input id="ke-clave" readOnly tabIndex={-1} value={`${otros.clave.codigo} · ${otros.clave.texto}`} /></KCasilla>
                  <KCasilla rotulo="Desglose de I.V.A." htmlFor="ke-desglose" className="kp-ancha"><input id="ke-desglose" readOnly tabIndex={-1} value={`${otros.desglose.codigo} · ${otros.desglose.texto}`} /></KCasilla>
                  <label className="kr-marca"><input type="checkbox" checked={false} disabled readOnly /> No incluir en declaración de I.V.A.</label>
                  <label className="kr-marca"><input type="checkbox" checked={false} disabled readOnly /> Modificación de bases y cuotas</label>
                  <label className="kr-marca"><input type="checkbox" checked={false} disabled readOnly /> Factura emitida por terceros</label>
                  <h3 className="kp-ancha kr-otros-titulo">Datos modelo 347</h3>
                  <label className="kr-marca kp-ancha"><input type="checkbox" checked={false} disabled readOnly /> No incluir en modelo 347</label>
                  <label className="kr-marca kp-ancha"><input type="checkbox" checked={false} disabled readOnly /> Transmisión de inmuebles</label>
                </OtrosDatos>
              )}

              {/* ── Abajo: la duda (si la hay) y la visualización del asiento: la factura y su cobro ── */}
              <div className="kr-abajo">
                <div className="kr-dudas">
                  {/* X23 · Si el cobro no va a un banco ni a la caja, qué asiento hará al guardar, sin bloquear: a la vista, encima del asiento. */}
                  {asientoDelCobro && <p className="kf-pago-asiento kr-nota-cobro" data-prueba="cobro-asiento">{asientoDelCobro}</p>}
                  {duda && (
                    <Duda texto={duda.texto}
                      principal={{ texto: `Dejar ${duda.dejar.cuenta}`, hacer: () => { ponerVenta(0, { cuenta: duda.dejar.cuenta }); setDecidida(`${claveFicha}:${b.clienteId}`) } }}
                      secundario={{ texto: `Cambiar a ${duda.cambiar.cuenta}`, hacer: () => { ponerVenta(0, { cuenta: duda.cambiar.cuenta }); setDecidida(`${claveFicha}:${b.clienteId}`) } }} />
                  )}
                </div>
                <h2 className="kr-hd" data-pieza="bloque" data-prueba="titulo-visual"><span>Visualización del asiento</span></h2>
                <div className="kf-asiento kr-visual-marco" aria-label="El asiento que sale">
                  <div className="kr-visual-cabeza">
                    <span>Factura{modo === 'hecha_sola' && asiento?.numero ? ` · asiento 1 / ${asiento.numero}` : ''}</span>
                    <span className="kf-etiqueta kr-oculto" data-tono={modo === 'hecha_sola' ? 'bien' : etiqueta.tono} data-prueba="cuadra">{etiqueta.texto}</span>
                    <span className="kr-visual-fecha">{fechaCorta(asiento?.fecha ?? b.fecha)}</span>
                    {entryId
                      ? <button type="button" className="kr-visual-ed" title="Ver y retocar el asiento" aria-label="Abrir el asiento" onClick={() => abrir(rutaAsiento(entryId))}><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 1h7l3 3v11H3z" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M6 12l5-5 1.5 1.5-5 5H6z" fill="currentColor" /></svg></button>
                      : <span className="kr-visual-ed" aria-hidden="true"><svg viewBox="0 0 16 16" width="15" height="15"><path d="M3 1h7l3 3v11H3z" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M6 12l5-5 1.5 1.5-5 5H6z" fill="currentColor" /></svg></span>}
                  </div>
                  <div className="kr-visual-cuerpo">
                    <AsientoVisto lineas={visualFactura} cifra={cifra} />
                    {visualCobro.length > 0 && (
                      <div className="kr-visual-asiento" data-asiento-cobro={modo === 'hecha_sola' ? 'apuntado' : 'por-hacer'}>
                        <div className="kr-visual-cabeza"><span title={modo === 'hecha_sola' ? undefined : 'Se apunta al guardar la factura'}>Cobro{modo === 'hecha_sola' && cobroApuntado?.numero ? ` · asiento ${cobroApuntado.serie ?? ''} / ${cobroApuntado.numero}` : ''}</span><span className="kr-visual-fecha" style={{ marginLeft: 'auto' }}>{fechaCorta(fechaCobroVista)}</span></div>
                        <AsientoVisto lineas={visualCobro} cifra={cifra} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
              </div>
              )}
            </div>
            </div>
            <PanelDocumento documento={documento} acepta={ACEPTA_PAPEL} barraErp10 otraPrimero={false} raya={{ usuario: userId }} verOtra={verMayor || verHist} alVolverDeOtra={() => { setVerMayor(false); setVerHist(false) }}
              alElegir={modo === 'hecha_sola' && doc.datos?.r ? undefined : (file) => setFichero({ file, url: URL.createObjectURL(file) })}
              otra={otraDelPanel(
                <MayorEnElPanel nombre={cliente?.nombre ?? null} subcuenta={sub?.codigo ?? ''} ejercicio={ejercicio} apuntes={mayor?.apuntes ?? (sub ? null : [])} hay={!!cliente}
                  estaFactura={modo === 'hecha_sola' || !total ? null : { fecha: b.fecha, numero: b.numero, importe: total }} signo={1} queDebe="nos debe" sinElegir="Elige el cliente y sale su mayor." />
              )} />
            </div>
          </Ventana>
        </div>
      </div>
      {localizar && empresa && (
        <LocalizacionRegistros companyId={empresa} serie={SERIE_EXPEDIDAS} anio={anioSerie}
          alCerrar={() => setLocalizar(false)} alElegir={(d) => { setLocalizar(false); abrirDeLaSerie(d) }} />
      )}
      {verBorrado && empresa && accountId && asiento && (
        <BorradoDocumentos accountId={accountId} companyId={empresa} quien={userName ?? null}
          asiento={{ id: asiento.id, serie: SERIE_EXPEDIDAS, numero: asiento.numero ?? null, fecha: asiento.fecha ?? b.fecha, concepto: asiento.concepto ?? '', estado: asiento.estado }}
          alCerrar={() => setVerBorrado(false)} alHecho={(texto) => { setVerBorrado(false); setAviso({ tono: 'ok', texto }); setVuelta((x) => x + 1) }} />
      )}
    </div>
    </FaltaEn.Provider>
  )
}

function Mas({ de, entryId, abrirCompleta, borrar }: { de: 'nueva' | 'factura' | 'asiento'; entryId: string; abrirCompleta: () => void; borrar?: () => void }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="kf-mas">
      <button type="button" className="kf-boton-hueco" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>Más</button>
      {abierto && (
        <ul className="kf-mas-menu" onMouseLeave={() => setAbierto(false)}>
          {de === 'factura' && <li><button type="button" onClick={() => { setAbierto(false); abrirCompleta() }}>La ficha completa (cobros, PDF, corregir…)</button></li>}
          {entryId && <li><Link to={rutaAsiento(entryId)}>Su asiento</Link></li>}
          {/* E2 · El Borrado, con sus precauciones (motivo, «borrar», ni cerrado ni declarado ni en ERP10; se deshace). */}
          {borrar && <li><button type="button" data-mas="borrar" onClick={() => { setAbierto(false); borrar() }}>Borrar su asiento</button></li>}
          {de !== 'nueva' && <li><Link to={rutaNuevaFacturaVenta()}>Una nueva, a mano</Link></li>}
          <li><Link to={rutaFacturasVenta()}>Volver a la lista de emitidas</Link></li>
        </ul>
      )}
    </div>
  )
}
