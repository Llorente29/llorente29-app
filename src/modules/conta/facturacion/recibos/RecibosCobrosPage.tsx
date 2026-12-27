// src/modules/conta/facturacion/recibos/RecibosCobrosPage.tsx
//
// E9b · Facturación › «Recibos y cobros» (maqueta E9 aprobada por Julio el 10/12, estados 1 y 2). Calca «Gestión de
// cobros» de ERP10: arriba la barra y las cinco cifras, los filtros, la lista en medio y, abajo, el recibo elegido con
// «Operaciones» a la izquierda, sus datos y su cobro y seguimiento. Lo que se controla es el RECIBO, no la factura: la
// factura se emite cuando entra el cobro.
//   · Cinco cifras: se tenía que cobrar, cobrado y facturado, en curso, devuelto (te deben) y recuperado este mes. Pulsar
//     una filtra la lista.
//   · Con «Solo devueltos», la lista cambia de columnas: debe, por qué se devolvió, antigüedad, dónde va y qué pasa después.
//   · Arriba, si toca, «Reclamar solo está apagado…» y «Falta el TPV de Redsys…»; y la hora real de la última lectura de
//     GoCardless y hasta dónde llega el banco.
// Las operaciones sin envío (paso 2): «Dice que ha pagado», «Pausar los avisos» (o «Seguir con los avisos» si ya está
// parado) e «Incobrable o baja», con las funciones del R24r. Cada una abre su diálogo con «Al guardar, Sumied» (como el
// del estado 4 de la maqueta) y, al guardar, dice arriba lo que ha pasado con la frase de la base, o el fallo dentro del
// diálogo (regla 8). «Dice que ha pagado» sin dinero a los 5 días sale arriba como aviso a la gestoría.
// Paso 3 · «Cobrado por otra vía» (estado 4, con lo que decidió Julio el 10/12, 15:10): Sumied propone el movimiento del
// banco que casa (las propuestas del E9e) o se elige otro; al guardar, el movimiento es de este cliente
// (conta_banco_cobro_decidir) y el cruce K14 de la empresa se hace en ese momento, con el mismo motor que el de cada noche:
// el recibo sale ya pagado y los avisos se paran solos (solo se avisa lo que se debe). No emite: la factura sale en el
// siguiente «Emitir lo nuevo». El recargo no se toca: es lo pagado menos las cuotas (K14), y se enseña como dato. Sin
// Bizum, tarjeta ni efectivo sin movimiento del banco (van aparte) y sin Bitrix24.
// Paso 4 · «Reclamar ahora» (estado 3): cómo se le pide el pago (datos de transferencia con el IBAN de la empresa y el
// concepto «REC <recibo>»; el enlace de tarjeta en gris mientras no haya TPV de Redsys), por dónde (el correo o el móvil de
// su ficha) y la vista previa del mensaje. Con «Reclamar solo» apagado (de serie; solo lo enciende Julio) «Enviar el
// aviso» no llama a nada y dice que no ha salido. FP2e (14/12) · Encendido, sale de verdad por el Gmail de la empresa
// (conta-recobro-enviar, si Julio ha abierto la empresa) y queda apuntado en el recibo; «Mandarme una prueba» lo manda solo
// al correo de quien pulsa. La vista previa es el correo que sale (vistaDelAviso). Y arriba, «Hoy toca»: los avisos y
// suspensiones que el calendario prepara hoy, que salen solo cuando una persona los confirma («Revisar y enviar»).
// E9c · «Situación de cobros (PDF)» en la barra (maqueta e9_pdf_v2 aprobada el 11/12): genera el informe de la empresa
// elegida a fecha de hoy con lo que ha leído la pantalla y lo descarga (situacionDescarga.ts, cargado al pulsar). No se
// envía a nadie. Arriba dice qué se ha descargado y con qué cifra, o por qué no (regla 8).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarClock, AlertTriangle, Ban, History, Landmark, CheckCircle2, CircleCheck, CircleDollarSign, Download, Euro, FileText, Info, Pause, Phone, Play, Printer, ReceiptText, RotateCcw, Search, Send, X } from 'lucide-react'
import { rutaClienteGestoria, rutaFacturarMes } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { FRASE_DE_CAMINO } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { diaYHora } from '@/lib/fechas'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { cobradoEnOtraEmpresa, cobradoPorOtraVia, darIncobrable, enviarAviso, leerExtrasDeCarta, leerEnvios, leerMovimientos, type Envio, leerRecibos, pararRecobro, type ResultadoAviso } from './datos'
import { leerCaminoMotivo, leerFormasPago, leerPlazos, leerSemaforo, leerSemaforoEncendido, leerSinRecorrido, saltarSemaforo } from '@/modules/conta/services/cobrosService'
import { SemaforoSuspension } from './SemaforoSuspension'
import PlazosDialogo from './PlazosDialogo'
import { marcaDelPlan } from './plazos'
import { fraseSinRecorrido, frenoDelSemaforo, type EstadoSemaforo } from './semaforo'
import { formasDelAviso, viasDelAviso } from '@/modules/conta/lib/formasPago'
import { desgloseDeLaBase, desgloseEnTexto, SIN_EXTRAS, type ExtrasDesglose } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'
import { TablaSituacion } from './TablaSituacion'
import { colorDe, PLANTILLA_VACIA } from '../../../../../supabase/functions/_shared/cobros/plantillaAviso.ts'
import { FILTROS_RECOBRO_VACIOS, hayFiltroRecobro, filtrarRecobro, losMarcados, marcarGrupo, esReclamado, noSeMarca, resumenMarca, totalMarcado, type FiltrosRecobro } from './seleccionRecobro'
import { cabeceraVista, chipReclamar, conceptoPago, cualAviso, desgloseNoCuadra, mensajeReclamar, pieReclamar, clasificarHoy, preguntaDeHoy, puedeReclamar, resultadoEnviar, totalAPagar, viasDeFormas, vistaDelAviso, type Canal, type PreparadoHoy } from './reclamar'
import { buscarMovimientos, deLaPropuesta, fraseCobrado, loQueHaraOtraVia, loQuePaga, porQueCasa, puedeOtraVia, type Movimiento } from './otraVia'
import {
  DIAS_DICE_QUE_HA_PAGADO, FILTROS_DEVUELTOS, loQueHara, operacionesDe, type Operacion,
  FILTROS_DE_SERIE, cifraMarcada, mesesDelSelector, cifras as calcularCifras, construirFilas, teDebenNoCuadra, reparto, frasesReparto, cuotasDobles, fechaLarga, filtrar, filtrosDeCifra, importe, mesEnPalabras, nombreDelMes, textoLeido, euros, ddmm,
  type Cifra, type FilaRecibo, type Filtros,
} from './modelo'
import CobradoSinFacturaDialogo from './CobradoSinFacturaDialogo'
import { fraseSinFactura, leerSinFactura, noEsParaTi } from './cobradoSinFactura'
import DeudaAnteriorDialogo from './DeudaAnteriorDialogo'
import PerdonarRecargo, { type ModoPerdon } from './PerdonarRecargo'
import './recibos.css'

const TITULO_OP: Readonly<Record<Operacion, string>> = { dice: 'Dice que ha pagado', pausar: 'Pausar los avisos', seguir: 'Seguir con los avisos', incobrable: 'Incobrable o baja' }
const BOTON_OP: Readonly<Record<Operacion, string>> = { dice: 'Guardar: dice que ha pagado', pausar: 'Pausar los avisos', seguir: 'Seguir con los avisos', incobrable: 'Dar por incobrable' }
const RECLAMAR_APAGADO = 'Envío a clientes apagado: no sale ningún aviso a clientes; Sumied enseña lo que saldría. Se enciende en Ajustes › Pagos y TPV › «Enviar los avisos a clientes».'
const FALTA_TPV = 'Falta el TPV de Redsys: los avisos van con los datos de transferencia, sin enlace de pago'

function Interruptor({ on, cambiar, children }: { on: boolean; cambiar: (v: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="sw" onClick={() => cambiar(!on)}>
      <span className={`k${on ? ' on' : ''}`} aria-hidden="true" />{children}
    </button>
  )
}

function Estado({ f }: { f: FilaRecibo }) {
  return <span className={`es ${f.tono}`} title={f.anulado ? f.anuladoMotivo ?? undefined : undefined}>{f.tono === 'ok' && <CheckCircle2 aria-hidden="true" />}{f.estadoTexto}</span>
}

function Cliente({ f }: { f: FilaRecibo }) {
  return (
    <td className="cli" title={f.nombre}>
      <b>{f.nombre}</b>
      {f.sinFicha ? <small className="sinficha">Sin ficha · atar a su cliente</small> : <small className="mono">{f.nif ?? 'Sin NIF en su ficha'}</small>}
    </td>
  )
}

function Factura({ f }: { f: FilaRecibo }) {
  if (f.facturas.length) return <td><span className="mono fac">{f.facturaTexto}</span>{f.facturaDetalle && <span className="parc">{f.facturaDetalle}</span>}</td>
  return <td><span className="sinf">{f.facturaTexto}</span></td>
}

/**
 * Una fecha de los filtros: vacía, limpia como en la maqueta (sin el «dd/mm/aaaa» del navegador); al entrar en ella o con
 * una fecha puesta, el selector de fecha del navegador.
 */
function Fecha({ etiqueta, valor, cambiar }: { etiqueta: string; valor: string; cambiar: (v: string) => void }) {
  const [foco, setFoco] = useState(false)
  return (
    <input className="mono" type={foco || valor ? 'date' : 'text'} aria-label={etiqueta} value={valor} placeholder=""
      onFocus={() => setFoco(true)} onBlur={() => setFoco(false)} onChange={(e) => cambiar(e.target.value)} />
  )
}

const cent = (n: number, rojo = false) => (n === 0 ? <span className="cero">0,00</span> : <span className={rojo ? 'deb' : undefined}>{importe(n)}</span>)

export default function RecibosCobrosPage() {
  const { activa, empresas } = useEmpresas()
  const empresa = activa?.id ?? null
  const navigate = useNavigate()
  const ventana = useVentanaDeTrabajo()
  const conTituloPropio = ventana?.conTituloPropio
  useLayoutEffect(() => conTituloPropio?.(), [conTituloPropio])

  const hoy = hoyEnMadrid()
  // PROM1 · La dirección abre un cliente o un recibo concreto (el CRM enlaza directo): ?cliente=<id>, ?recibo=<id> y, si no es de este mes, &mes=AAAA-MM.
  const [params, setParams] = useSearchParams()
  const pedidoCliente = params.get('cliente')
  const pedidoRecibo = params.get('recibo')
  const pedidoMes = params.get('mes')
  const [mes, setMes] = useState(pedidoMes && /^\d{4}-\d{2}$/.test(pedidoMes) ? pedidoMes : hoy.slice(0, 7))
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_DE_SERIE)
  const poner = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros((f) => ({ ...f, [k]: v }))
  const leer = useMemo(() => (empresa ? () => leerRecibos(empresa, mes) : null), [empresa, mes])
  const { datos, error, recargar } = useLeer(leer, `${empresa}:${mes}`)
  // FP2b · Las formas de pago que la empresa tiene en el aviso (Ajustes › Pagos y TPV). Si no se leen, el aviso va como de serie.
  const leerFormas = useMemo(() => (empresa ? () => leerFormasPago(empresa) : null), [empresa])
  const { datos: formas } = useLeer(leerFormas, `formas:${empresa}`)
  const vias = formas ? viasDelAviso(formas) : undefined
  // RS1 · Con el camino según el motivo encendido, el recibo que lo reclamó el cliente lleva la marca «riesgo de baja».
  const leerCamino = useMemo(() => (empresa ? () => leerCaminoMotivo(empresa) : null), [empresa])
  const { datos: caminoEncendido } = useLeer(leerCamino, `camino:${empresa}`)
  // RS3 · El semáforo antes de suspender y los devueltos que nadie ha cogido (apagado de serie).
  const leerSemEnc = useMemo(() => (empresa ? () => leerSemaforoEncendido(empresa) : null), [empresa])
  const { datos: semaforoEncendido } = useLeer(leerSemEnc, `semaforo:${empresa}`)
  const leerSin = useMemo(() => (empresa && semaforoEncendido ? () => leerSinRecorrido(empresa) : null), [empresa, semaforoEncendido])
  const [vueltaSin, setVueltaSin] = useState(0)
  const { datos: sinRecorridoTodos } = useLeer(leerSin, `sin-recorrido:${empresa}:${!!semaforoEncendido}:${vueltaSin}`)

  // RS4 · Los planes de pago a plazos (apagado de serie). Con freno (al día, o incumplido con parte pagada) no sale nada solo ni a mano.
  const leerPla = useMemo(() => (empresa ? () => leerPlazos(empresa) : null), [empresa])
  const [vueltaPlazos, setVueltaPlazos] = useState(0)
  const { datos: plazos, error: falloPlazos } = useLeer(leerPla, `plazos:${empresa}:${vueltaPlazos}`)
  const planDe = useMemo(() => new Map((plazos?.planes ?? []).map((p) => [p.party_id, p])), [plazos])
  const [plazosDe, setPlazosDe] = useState<FilaRecibo | null>(null)

  const sinRecorrido = useMemo(() => {
    const conPlan = new Set((plazos?.planes ?? []).filter((p) => p.freno).map((p) => p.recibo_id))
    return sinRecorridoTodos?.filter((x) => !conPlan.has(x.recibo_id))
  }, [sinRecorridoTodos, plazos])

  // FP2e · Sin correo en la ficha, el de GoCardless o el de Bitrix24 (Julio, 14/12); la pantalla dice de dónde sale.
  const filas = useMemo(() => (datos ? construirFilas(datos.recibos, datos.impagados, datos.despacho, datos.sinFichaAntes).map((f) => {
    const o = !f.correo && f.partyId ? datos.correosOtros?.get(f.partyId) : undefined
    return o?.correo ? { ...f, correo: o.correo, correoDe: o.de } : f
  }) : []), [datos])
  const cif = useMemo(() => calcularCifras(filas), [filas])
  // E9d · En el mes de hoy, «Devuelto: te deben» tiene que ser «Te deben hoy» del informe; si no, se dice.
  const noCuadra = useMemo(() => (datos ? teDebenNoCuadra(cif, datos.impagados, datos.recibos.mes) : null), [cif, datos])
  // Regla 9 · El reparto que suma las cifras de arriba, y las cuotas contadas dos veces.
  const rep = useMemo(() => frasesReparto(reparto(filas), mes), [filas, mes])
  const dobles = useMemo(() => cuotasDobles(filas), [filas])
  // SEL3 · Los filtros del recobro (camino, aviso, deuda, antigüedad, promesa) y la marca de «Hoy toca».
  const [filtrosR, setFiltrosR] = useState<FiltrosRecobro>(FILTROS_RECOBRO_VACIOS)
  const ponerR = <K extends keyof FiltrosRecobro>(k: K, v: FiltrosRecobro[K]) => setFiltrosR((f) => ({ ...f, [k]: v }))
  const [desmarcados, setDesmarcados] = useState<ReadonlySet<string>>(new Set())
  const lista = useMemo(() => (filtros.soloDevueltos ? filtrarRecobro(filtrar(filas, filtros), filtrosR, hoy) : filtrar(filas, filtros)), [filas, filtros, filtrosR, hoy])
  const [elegida, setElegida] = useState<string | null>(null)
  // Elige la fila pedida una sola vez, cuando ya hay datos; si no está en la lista, se avisa abajo (no se esconde nada).
  const [pedidoNoEsta, setPedidoNoEsta] = useState<string | null>(null)
  useEffect(() => {
    if (!datos || (!pedidoCliente && !pedidoRecibo)) return
    const f = filas.find((x) => (pedidoRecibo ? x.reciboId === pedidoRecibo : x.partyId === pedidoCliente))
    if (f) { setElegida(f.clave); setPedidoNoEsta(null) } else setPedidoNoEsta(pedidoRecibo ? 'Ese recibo no está en el mes que se ve.' : 'Ese cliente no tiene recibos en el mes que se ve.')
    setParams((p) => { const n = new URLSearchParams(p); n.delete('cliente'); n.delete('recibo'); n.delete('mes'); return n }, { replace: true })
  }, [datos, filas, pedidoCliente, pedidoRecibo, setParams])
  const i = Math.max(0, lista.findIndex((f) => f.clave === elegida))
  const fila = lista[i] ?? null
  const tabla = useRef<HTMLDivElement>(null)

  // Las operaciones sin envío: el diálogo abierto, si está guardando, su fallo y lo último hecho (arriba, con contenido).
  const [dialogo, setDialogo] = useState<{ op: Operacion; f: FilaRecibo } | null>(null)
  // REC2 · Perdonar el recargo (o volver a cobrarlo) del recibo elegido.
  const [perdon, setPerdon] = useState<{ f: FilaRecibo; modo: ModoPerdon; gcId: string | null } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const ops = operacionesDe(fila)
  const abrir = (op: Operacion) => { if (fila) { setFallo(null); setDialogo({ op, f: fila }) } }
  const guardar = async () => {
    if (!dialogo || guardando) return
    const { op, f } = dialogo
    setGuardando(true)
    setFallo(null)
    try {
      let frase: string
      if (op === 'incobrable') frase = await darIncobrable(f.recibosQueDebe, null)
      else frase = await pararRecobro(f.reciboRecobro!, op === 'dice' ? 'dice_que_ha_pagado' : op === 'pausar' ? 'pausado' : null, null)
      const extra = op === 'dice' ? ` Si el ${ddmm(sumarDiasA(hoy, DIAS_DICE_QUE_HA_PAGADO))} no ha aparecido, te lo avisa aquí.` : ''
      setHecho(`${f.numero} · ${f.nombre}: ${frase}${extra}`)
      setDialogo(null)
      recargar()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }

  // Paso 3 · «Cobrado por otra vía»: el recibo, los movimientos leídos (null mientras se leen), el elegido y si se está
  // eligiendo otro (con lo buscado).
  const [otra, setOtra] = useState<{ f: FilaRecibo; movs: Movimiento[] | null; elegido: Movimiento | null; eligiendo: boolean; buscar: string } | null>(null)
  const puedeOtra = puedeOtraVia(fila)
  const abrirOtra = () => {
    if (!fila || !empresa || !puedeOtra.puede) return
    const f = fila
    const props = f.propuestas.map(deLaPropuesta)
    setFallo(null)
    setOtra({ f, movs: null, elegido: props[0] ?? null, eligiendo: !props.length, buscar: '' })
    const desde = f.cuotasDebe.map((c) => c.fecha).sort()[0] ?? f.mes + '-01'
    // 5hctz5 · También los del banco de las otras empresas de la cuenta (un cliente de una que paga al banco de otra).
    leerMovimientos(empresa, desde, empresas.map((e) => ({ id: e.id, nombre: e.nombre }))).then((ms) => {
      // Las propuestas, con su concepto y su banco; y los demás detrás (una propuesta que no estuviera, se añade).
      const porId = new Map(ms.map((m) => [m.id, m]))
      const ricas = props.map((p) => ({ ...p, concepto: porId.get(p.id)?.concepto ?? null, banco: porId.get(p.id)?.banco ?? null }))
      const todas = [...ricas, ...ms.filter((m) => !props.some((p) => p.id === m.id))]
      setOtra((o) => (o && o.f.clave === f.clave ? { ...o, movs: todas, elegido: o.elegido ? todas.find((m) => m.id === o.elegido!.id) ?? o.elegido : null } : o))
    }).catch((e) => setFallo(e instanceof Error ? e.message : String(e)))
  }
  const previsto = otra?.elegido ? loQuePaga(otra.elegido, otra.f, datos?.impagados.ajustes.recargo_cent ?? undefined) : null
  // Con el movimiento elegido, el foco al diálogo: F2 y Escape le llegan aunque lo pulsado (la lista) ya no esté.
  const dlgOtra = useRef<HTMLDivElement>(null)
  const eligiendo = otra?.eligiendo
  const elegidoId = otra?.elegido?.id
  useEffect(() => { if (eligiendo === false) dlgOtra.current?.focus() }, [eligiendo, elegidoId])
  const guardarOtra = async () => {
    if (!otra?.elegido || !previsto || previsto.cuotas === 0 || guardando || !empresa) return
    const { f, elegido } = otra
    setGuardando(true)
    setFallo(null)
    try {
      if (elegido.otraEmpresa) {
        // 5hctz5 · Del banco de otra empresa: el cobro es suyo (lo factura ella) y aquí las cuotas dejan de deberse.
        const frase = await cobradoEnOtraEmpresa(empresa, elegido.otraEmpresa.id, elegido.id, f.partyId!, previsto.ids)
        recargar()
        setHecho(`${f.numero} · ${frase}`)
        setOtra(null)
        return
      }
      const r = fraseCobrado(f, await cobradoPorOtraVia(empresa, elegido.id, f.partyId!))
      recargar()
      if (!r.bien) { setFallo(r.frase); return }
      setHecho(r.frase)
      setOtra(null)
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }

  // Paso 4 · «Reclamar ahora»: el recibo, por dónde va y, después de pulsar «Enviar», lo que ha pasado (no ha salido).
  // CS1 · situacion: carta de situación (corrige el aviso anterior). extras: lo que la tabla de la situación lee además.
  const [recl, setRecl] = useState<{ f: FilaRecibo; canales: Set<Canal>; resultado: string | null; ok?: boolean; enviando?: boolean
    situacion?: boolean; extras?: ExtrasDesglose | null; falloExtras?: string | null } | null>(null)
  const puedeRecl = puedeReclamar(fila)
  const abrirReclamar = () => {
    if (!fila || !puedeRecl.puede) return
    setRecl({ f: fila, canales: new Set<Canal>(fila.correo ? ['correo'] : ['whatsapp']), resultado: null, extras: null })
    const party = fila.partyId
    if (!party || !empresa || !datos) return
    const pagadas = datos.impagados.cuotas.filter((c) => c.party_id === party && c.pagado_por === 'otra_via').map((c) => String(c.gc_id))
    leerExtrasDeCarta(empresa, party, pagadas).then(
      (extras) => setRecl((r) => (r && r.f.clave === fila.clave ? { ...r, extras } : r)),
      (e) => setRecl((r) => (r && r.f.clave === fila.clave ? { ...r, extras: SIN_EXTRAS, falloExtras: e instanceof Error ? e.message : String(e) } : r)),
    )
  }
  const cambiarCanal = (c: Canal) => setRecl((r) => {
    if (!r) return r
    const canales = new Set(r.canales)
    if (canales.has(c)) canales.delete(c)
    else canales.add(c)
    return { ...r, canales, resultado: null }
  })
  // FP2e · Apagado, no se llama a nada (lo de siempre). Encendido, por el correo de la empresa; el WhatsApp aún no.
  const referencia = (f: FilaRecibo) => (/^\d{4}-\d{2}\/\d{4}$/.test(f.numero) ? conceptoPago(f) : null)
  const mandar = async (prueba: boolean) => {
    const recibo = recl?.f.reciboRecobro
    if (!recl || recl.enviando || !recibo) return
    const f = recl.f
    if (!prueba && !reclamarSolo) { setRecl({ ...recl, resultado: resultadoEnviar(f, false, recl.canales), ok: false }); return }
    if (!prueba && !recl.canales.has('correo')) { setRecl({ ...recl, resultado: `No ha salido: el WhatsApp de los avisos aún no está. Marca «Correo». No le ha llegado nada a ${f.nombre}.`, ok: false }); return }
    setRecl({ ...recl, enviando: true, resultado: null })
    const r = await enviarAviso({ recibo, tipo: 'aviso', prueba, aMano: true, importeCent: totalAPagar(f), referencia: referencia(f), quien: null, situacion: !!recl.situacion })
    setRecl((x) => (x && x.f.clave === f.clave ? { ...x, enviando: false, resultado: r.texto, ok: r.enviado } : x))
    if (r.enviado && !prueba) recargar()
  }
  const enviar = () => { if (recl && recl.canales.size) void mandar(false) }
  const aviso = recl && datos ? cualAviso({
    devueltoEl: recl.f.devueltoEl ?? datos.impagados.hoy, hoy: datos.impagados.hoy,
    ajustes: { cadaDias: datos.impagados.ajustes.cada_dias ?? 3, avisos: datos.impagados.ajustes.avisos ?? 3, suspensionDia: datos.impagados.ajustes.suspension_dia ?? null, recargoCent: datos.impagados.ajustes.recargo_cent ?? undefined }, parada: recl.f.parada,
    enviados: datos.impagados.avisos.filter((a) => a.recibo_id === recl.f.reciboRecobro).sort((a, b) => a.n - b.n).map((a) => a.el),
    despacho: datos.despacho,
  }) : null
  const msj = recl && datos ? mensajeReclamar(recl.f, datos.impagados.empresa, datos.impagados.iban, vias) : null
  // CS1 · La situación de la cuenta del cliente, la misma que pone el servidor (conta_impagados, el motor y sus extras).
  const partyRecl = recl?.f.partyId ?? null
  const extrasRecl = recl?.extras ?? null
  const desgloseVista = useMemo(() => (partyRecl && datos && extrasRecl ? desgloseDeLaBase(datos.impagados, partyRecl, extrasRecl) : null), [partyRecl, extrasRecl, datos])
  const desgloseMal = recl ? desgloseNoCuadra(recl.f, desgloseVista) : null
  // CS1 · La carta de situación solo tiene sentido si ya salió algún aviso de este recobro.
  const yaAvisado = !!(recl && datos && datos.impagados.avisos.some((a) => a.recibo_id === recl.f.reciboRecobro))
  // FP2e · El correo que sale de verdad (el texto de la empresa o el de serie), para la vista previa.
  const correoVista = recl && datos && aviso ? vistaDelAviso(recl.f, {
    empresa: datos.impagados.empresa, iban: datos.impagados.iban, textos: datos.textos, tipo: 'aviso', n: Math.min(aviso.n, aviso.de), de: aviso.de,
    suspensionDia: datos.impagados.ajustes.suspension_dia ?? null, vias: viasDeFormas(formas), plantilla: datos.plantilla, colorEmpresa: datos.colorEmpresa,
    desglose: desgloseVista, situacion: !!recl.situacion && yaAvisado,
  }) : null
  const textoDesglose = desgloseVista && desgloseVista.lineas.length ? desgloseEnTexto(desgloseVista) : null

  // FP2e · «Hoy toca»: lo que el calendario prepara hoy (solo en el mes de hoy). Sale solo con «Revisar y enviar».
  const hoyToca = useMemo(() => (datos && mes === datos.impagados.hoy.slice(0, 7) ? clasificarHoy(filas, new Set(datos.suspendidos ?? [])) : { listos: [], sinCorreo: [] }), [datos, filas, mes])
  const preparados = useMemo(() => hoyToca.listos.filter((p) => !esReclamado(p.f, !!caminoEncendido) && !planDe.get(p.f.partyId ?? '')?.freno), [hoyToca, caminoEncendido, planDe])
  const clavesPreparadas = useMemo(() => new Set(preparados.map((p) => p.f.clave)), [preparados])
  // Lo que sale hoy: lo preparado menos lo desmarcado (el desmarcado vuelve mañana; el calendario no se reinicia).
  const aEnviar = useMemo(() => losMarcados(preparados, desmarcados), [preparados, desmarcados])
  // Regla 7: los que hoy tocan y no tienen correo no se esconden: se dicen, para que alguien lo ponga en su ficha.
  const sinCorreoHoy = hoyToca.sinCorreo
  const textoHoyToca = [
    preparados.length ? `${preparados.length === 1 ? '1 aviso preparado' : `${preparados.length} avisos preparados`}${preparados.some((p) => p.tipo === 'suspension') ? ' (con suspensión del servicio)' : ''}. No sale ninguno hasta que lo confirméis.` : null,
    sinCorreoHoy.length ? `${sinCorreoHoy.length === 1 ? `${sinCorreoHoy[0].f.nombre} no tiene` : `${sinCorreoHoy.length} clientes no tienen`} correo en su ficha: no se le${sinCorreoHoy.length === 1 ? '' : 's'} puede avisar hasta ponerlo.` : null,
  ].filter(Boolean).join(' ')
  // FP2e · «Avisos enviados»: lo que ha salido (y las pruebas), a quién, cuándo y cómo acabó.
  // DA1 · «Deuda anterior»: lo de antes de noviembre, a mano por cliente. Al cerrar con algo cambiado, se vuelve a leer.
  const [deuda, setDeuda] = useState(false)
  // CSF2 · «Cobrado sin factura»: en las empresas vigiladas, lo cobrado que no está en ninguna factura.
  const [sinFacturaVer, setSinFacturaVer] = useState(false)
  const leerSinFac = useMemo(() => (empresa ? () => leerSinFactura(empresa) : null), [empresa])
  const { datos: sinFactura, error: falloSinFactura, recargar: recargarSinFactura } = useLeer(leerSinFac, `sin-factura:${empresa}`)
  const avisoSinFactura = falloSinFactura && !noEsParaTi(falloSinFactura) ? `No se pudo mirar lo cobrado sin factura: ${falloSinFactura}`
    : sinFactura?.aplica && sinFactura.filas.length ? fraseSinFactura(sinFactura.filas) : null
  const [envios, setEnvios] = useState<{ lista: Envio[] | null; fallo: string | null } | null>(null)
  const abrirEnvios = () => {
    if (!empresa) return
    setEnvios({ lista: null, fallo: null })
    leerEnvios(empresa).then((lista) => setEnvios({ lista, fallo: null }), (e) => setEnvios({ lista: [], fallo: e instanceof Error ? e.message : String(e) }))
  }
  const [hoyDlg, setHoyDlg] = useState<{ resultados: { p: PreparadoHoy; r: ResultadoAviso }[]; enviando: boolean } | null>(null)
  // RS3 · Con el semáforo encendido, cada suspensión marcada se revisa al abrir «Los avisos de hoy».
  const [semaforos, setSemaforos] = useState<Record<string, EstadoSemaforo>>({})
  const [motivos, setMotivos] = useState<Record<string, string>>({})
  const porRevisar = hoyDlg && semaforoEncendido ? aEnviar.filter((p) => p.tipo === 'suspension').map((p) => p.f.reciboRecobro!).join(',') : ''
  useEffect(() => {
    if (!porRevisar) return
    let vivo = true
    for (const id of porRevisar.split(',')) {
      leerSemaforo(id).then((s) => { if (vivo) setSemaforos((m) => ({ ...m, [id]: s })) })
        .catch((e: unknown) => { if (vivo) setSemaforos((m) => ({ ...m, [id]: { fallo: e instanceof Error ? e.message : String(e) } })) })
    }
    return () => { vivo = false }
  }, [porRevisar])
  const frenados = porRevisar ? porRevisar.split(',').filter((id) => frenoDelSemaforo(semaforos[id], motivos[id] ?? '')) : []
  const salen = aEnviar.filter((p) => !(p.tipo === 'suspension' && frenados.includes(p.f.reciboRecobro!)))
  const mandarHoy = async (prueba: boolean) => {
    if (!hoyDlg || hoyDlg.enviando) return
    // RS3 · La suspensión frenada por el semáforo se queda para después; lo demás sale.
    const lista = prueba ? aEnviar.slice(0, 1) : aEnviar.filter((p) => !(p.tipo === 'suspension' && frenados.includes(p.f.reciboRecobro!)))
    setHoyDlg({ resultados: [], enviando: true })
    const hechos: { p: PreparadoHoy; r: ResultadoAviso }[] = []
    for (const p of lista) {
      const id = p.f.reciboRecobro!
      const s = semaforos[id]
      let r: ResultadoAviso
      try {
        // RS3 · El motivo se apunta justo antes de mandar; la base lo exige.
        if (!prueba && p.tipo === 'suspension' && s && !('fallo' in s) && s.rojos > 0) await saltarSemaforo(id, motivos[id] ?? '')
        r = await enviarAviso({ recibo: id, tipo: p.tipo, prueba, aMano: false, importeCent: totalAPagar(p.f), referencia: referencia(p.f), quien: null })
      } catch (e) { r = { enviado: false, texto: `No ha salido: ${e instanceof Error ? e.message : String(e)}` } }
      hechos.push({ p, r })
      setHoyDlg({ resultados: [...hechos], enviando: true })
      // Un límite de Gmail o un permiso caído: se para y se sigue después.
      if (r.limite || r.reconectar) break
    }
    setHoyDlg({ resultados: hechos, enviando: false })
    if (!prueba && hechos.some((h) => h.r.enviado)) { recargar(); setVueltaSin((v) => v + 1) }
  }

  // Lo que tardó en abrir, para la regla de velocidad (menos de 1 s con los datos reales).
  // Lo hecho se va solo a los 6 segundos (Julio, 10/12); la × lo quita antes.
  useEffect(() => { if (!hecho) return; const t = window.setTimeout(() => setHecho(null), 6000); return () => window.clearTimeout(t) }, [hecho])
  useEffect(() => { if (datos) document.documentElement.dataset.e9Ms = String(datos.ms) }, [datos])
  useEffect(() => { tabla.current?.querySelector('tr.sel')?.scrollIntoView({ block: 'nearest' }) }, [i, lista])

  const solo = filtros.soloDevueltos
  const marcada = cifraMarcada(filtros)
  const leido = datos ? textoLeido(datos.recibos.gocardless_leido_at, datos.recibos.bancos, datos.impagados.hoy, datos.recibos.banco_cruzado_at ?? null) : null
  const reclamarSolo = !!datos?.impagados.ajustes.reclamar_solo
  const tpv = !!datos?.impagados.tpv

  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (dialogo) { if (e.key === 'Escape' && !guardando) { e.preventDefault(); setDialogo(null) } return }
    if (recl) { if (e.key === 'Escape' && !recl.enviando) { e.preventDefault(); setRecl(null) } return }
    if (hoyDlg) { if (e.key === 'Escape' && !hoyDlg.enviando) { e.preventDefault(); setHoyDlg(null) } return }
    if (envios) { if (e.key === 'Escape') { e.preventDefault(); setEnvios(null) } return }
    if (otra) {
      if (e.key === 'Escape' && !guardando) { e.preventDefault(); setOtra(null) }
      else if (e.key === 'F2') { e.preventDefault(); void guardarOtra() }
      return
    }
    if (e.key === 'F7') { e.preventDefault(); abrirOtra(); return }
    if (e.key === 'F8') { e.preventDefault(); abrirReclamar(); return }
    if ((e.target as HTMLElement).closest('input, select')) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const j = Math.min(lista.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))
      if (lista[j]) setElegida(lista[j].clave)
    } else if (e.key === 'Enter' && fila?.partyId) {
      e.preventDefault()
      navigate(rutaClienteGestoria(fila.partyId, empresa))
    }
  }

  // E9c · El informe «Situación de cobros» en PDF: se descarga, no se envía.
  const [haciendoPdf, setHaciendoPdf] = useState(false)
  const [falloPdf, setFalloPdf] = useState<string | null>(null)
  const pdfSituacion = async () => {
    if (!datos || !empresa || haciendoPdf) return
    setHaciendoPdf(true)
    setFalloPdf(null)
    setHecho(null)
    try {
      const { descargarSituacion } = await import('./situacionDescarga')
      const r = await descargarSituacion(empresa, { gocardlessLeidoAt: datos.recibos.gocardless_leido_at, bancos: datos.recibos.bancos })
      setHecho(r.frase)
    } catch (e) {
      setFalloPdf(`No se ha podido hacer la situación de cobros: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setHaciendoPdf(false)
    }
  }

  const excel = () => {
    const cab = solo ? ['Recibo', 'Cliente', 'NIF', 'Debe', 'Por qué se devolvió', 'Antigüedad', 'Dónde va', 'Qué pasa después']
      : ['Recibo', 'Cliente', 'NIF', 'Cómo paga', 'Cargo', 'Importe', 'Cobrado', 'Debe', 'Estado', 'Factura']
    const filasX = lista.map((f) => solo
      ? [f.numero, f.nombre, f.sinFicha ? 'Sin ficha' : f.nif, f.debeCent / 100, f.motivo, [f.antiguedad.texto, f.antiguedad.extra].filter(Boolean).join(' '), f.dondeVa, f.quePasa]
      : [f.numero, f.nombre, f.sinFicha ? 'Sin ficha' : f.nif, f.comoPaga, f.cargo ? fechaLarga(f.cargo) : null, f.importeCent / 100, f.cobradoCent / 100, f.debeCent / 100, f.estadoTexto, f.facturaTexto])
    excelTabla(`recibos_${mes}.xlsx`, solo ? 'Devueltos' : 'Recibos', cab, filasX)
  }

  const cifra = (c: Cifra | 'recuperado', titulo: string, valor: number, detalle: string, tono: string) => {
    if (c === 'recuperado') return <div className="cif rec"><span className="t">{titulo}</span><b className="mono">{euros(valor)}</b><small>{detalle}</small></div>
    return (
      <button type="button" className={`cif ${tono}${marcada === c ? ' on' : ''}`} aria-pressed={marcada === c} onClick={() => setFiltros((f) => filtrosDeCifra(c, f))}>
        <span className="t">{titulo}</span><b className="mono">{euros(valor)}</b><small>{detalle}</small>
      </button>
    )
  }

  const opViva = (icono: ReactNode, texto: string, d: { puede: boolean; porque: string | null }, cual: Operacion) => (
    <button type="button" className="op" aria-disabled={!d.puede} title={d.porque ?? undefined} data-op={cual} onClick={() => d.puede && abrir(cual)}>{icono}{texto}</button>
  )
  const sinDinero = filas.filter((f) => f.sinDineroA5Dias)
  const textoSinDinero = `${sinDinero.length === 1 ? 'Un cliente dice que ha' : `${sinDinero.length} clientes dicen que han`} pagado y a los ${DIAS_DICE_QUE_HA_PAGADO} días el dinero no ha aparecido: ${sinDinero.map((f) => `${f.numero} ${f.nombre} (desde el ${ddmm(f.diceDesde!)})`).join(' · ')}`

  const explicado = `${rep.delMes}${rep.teDeben ? ` ${rep.teDeben}` : ''} «Cobrado y facturado» es lo que ha entrado con estos recibos: suma atrasos y recargos y no cuenta lo pagado por otra vía.`
  return (
    <section className="e9" data-llena="si" aria-label="Recibos y cobros" onKeyDown={teclas} tabIndex={-1} data-pantalla="recibos-y-cobros" data-cargada={datos ? 'si' : 'no'}>
      <header className="wt" onPointerDown={ventana?.arrastrar}>
        <span className="ico" aria-hidden="true">S</span>
        <h1>{solo ? 'Recibos y cobros · Impagados' : 'Recibos y cobros'}</h1>
        <span className="chip">{mesEnPalabras(mes)}</span>
        <span className="wbtns">{ventana?.botones}</span>
      </header>

      <div className="tb" role="toolbar" aria-label="La barra">
        <button type="button" className="tbtn g" title="Volver a leer los recibos" onClick={() => { recargar(); recargarSinFactura() }}><RotateCcw aria-hidden="true" />Actualizar</button>
        <span className="tsep" />
        <button type="button" className="tbtn g" onClick={() => window.print()}><Printer aria-hidden="true" />Imprimir</button>
        <button type="button" className="tbtn g" onClick={excel} disabled={!lista.length}><Download aria-hidden="true" />Excel</button>
        <button type="button" className="tbtn g" onClick={() => void pdfSituacion()} disabled={!datos || haciendoPdf} data-situacion-pdf=""
          title="Descarga el informe de la empresa a fecha de hoy: lo que te deben, el impago y qué hacer. No se envía a nadie.">
          <FileText aria-hidden="true" />{haciendoPdf ? 'Haciendo el PDF…' : 'Situación de cobros (PDF)'}
        </button>
        <button type="button" className="tbtn g" onClick={abrirEnvios} disabled={!empresa} title="Los avisos de impagado que han salido, a quién y cómo acabaron (y las pruebas)."><Send aria-hidden="true" />Avisos enviados</button>
        <button type="button" className="tbtn g" onClick={() => setDeuda(true)} disabled={!empresa} data-deuda-abrir=""
          title="Lo que un cliente debe de antes de noviembre: se apunta a mano y se suma a lo devuelto y a sus avisos."><History aria-hidden="true" />Deuda anterior</button>
        {sinFactura?.aplica && <button type="button" className="tbtn g" onClick={() => setSinFacturaVer(true)} data-sin-factura-abrir=""
          title="Lo cobrado por GoCardless, por el banco o con tarjeta que no está en ninguna factura, y por qué."><ReceiptText aria-hidden="true" />Cobrado sin factura</button>}
        <span className="tsep" />
        {leido && <span className={`leido${leido.bien ? '' : ' viejo'}`} data-leido="" title={leido.texto}><CircleDollarSign aria-hidden="true" /><span className="lt">{leido.texto}</span></span>}
        <div className="der">
          <button type="button" className="btn" onClick={() => navigate(rutaFacturarMes(empresa, mes))}><Euro aria-hidden="true" />Facturar lo cobrado</button>
        </div>
      </div>

      {/* Lo hecho: flota encima del contenido, debajo de la barra de herramientas (no empuja la lista) y se va solo a los 6 s. */}
      <div className="flota">
        {falloPdf && (
          <div className="hecho mal" role="alert" data-fallo-pdf="">
            <AlertTriangle aria-hidden="true" /><span className="t" title={falloPdf}>{falloPdf}</span>
            <button type="button" className="cerrar" aria-label="Quitar el aviso" onClick={() => setFalloPdf(null)}><X aria-hidden="true" /></button>
          </div>
        )}
        {!falloPdf && !hecho && pedidoNoEsta && (
          <div className="hecho" role="status">
            <CircleCheck aria-hidden="true" /><span className="t" title={pedidoNoEsta}>{pedidoNoEsta}</span>
            <button type="button" className="cerrar" aria-label="Quitar el aviso" onClick={() => setPedidoNoEsta(null)}><X aria-hidden="true" /></button>
          </div>
        )}
        {!falloPdf && hecho && (
          <div className="hecho" role="status" data-hecho="">
            <CircleCheck aria-hidden="true" /><span className="t" title={hecho}>{hecho}</span>
            <button type="button" className="cerrar" aria-label="Quitar el aviso" onClick={() => setHecho(null)}><X aria-hidden="true" /></button>
          </div>
        )}
      </div>

      {/* Los avisos que se quedan, en UNA línea: primero el rojo (5 días sin dinero), luego «Reclamar solo» y el TPV. */}
      {(noCuadra || avisoSinFactura || sinDinero.length > 0 || (solo && datos && (!reclamarSolo || !tpv))) && (
        <div className="apag" role="status">
          {noCuadra && <span className="a5" role="alert" data-no-cuadra="" title={noCuadra}><AlertTriangle aria-hidden="true" /><span className="t">{noCuadra}</span></span>}
          {sinDinero.length > 0 && (
            <span className="a5" role="alert" data-sin-dinero="" title={textoSinDinero}>
              <AlertTriangle aria-hidden="true" />
              <span className="t"><b>{textoSinDinero.slice(0, textoSinDinero.indexOf(':') + 1)}</b>{textoSinDinero.slice(textoSinDinero.indexOf(':') + 1)}</span>
              <button type="button" className="btn" onClick={() => { setFiltros(FILTROS_DEVUELTOS); setElegida(sinDinero[0].clave) }}>Verlos</button>
            </span>
          )}
          {avisoSinFactura && (
            <span className="a5" role="alert" data-sin-factura-aviso="" title={avisoSinFactura}>
              <AlertTriangle aria-hidden="true" /><span className="t"><b>{avisoSinFactura}</b></span>
              {sinFactura?.aplica && !falloSinFactura && <button type="button" className="btn" onClick={() => setSinFacturaVer(true)}>Verlos</button>}
            </span>
          )}
          {solo && !reclamarSolo && <span className="rs" title={RECLAMAR_APAGADO}><Pause aria-hidden="true" /><span className="t"><b>Envío a clientes apagado:</b> {RECLAMAR_APAGADO.replace('Envío a clientes apagado: ', '')}</span></span>}
          {solo && !tpv && <span className="tpv" title={FALTA_TPV}><AlertTriangle aria-hidden="true" /><span className="t">{FALTA_TPV}</span></span>}
        </div>
      )}

      {(preparados.length > 0 || sinCorreoHoy.length > 0 || !!sinRecorrido?.length) && (
        <div className="apag hoytoca" role="region" aria-label="Hoy toca" data-hoy-toca="">
          {(preparados.length > 0 || sinCorreoHoy.length > 0) && <span className="rs" title={textoHoyToca}><Send aria-hidden="true" /><span className="t"><b>Hoy toca:</b> {textoHoyToca}</span></span>}
          {!!sinRecorrido?.length && <span className="rs sinrec" data-sin-recorrido={sinRecorrido.length} title={sinRecorrido.map((x) => `${x.cliente} · ${euros(x.debe_cent)} · devuelto el ${x.devuelto_el.slice(8, 10)}/${x.devuelto_el.slice(5, 7)}`).join('\n')}><AlertTriangle aria-hidden="true" /><span className="t"><b>{fraseSinRecorrido(sinRecorrido.length)}</b> ({sinRecorrido.slice(0, 3).map((x) => x.cliente).join(', ')}{sinRecorrido.length > 3 ? '…' : ''})</span></span>}
          {sinCorreoHoy.length > 0 && <button type="button" className="btn" onClick={() => { setFiltros(FILTROS_DEVUELTOS); setElegida(sinCorreoHoy[0].f.clave) }}>Ver sin correo</button>}
          {preparados.length > 0 && <button type="button" className="btn" onClick={() => { setSemaforos({}); setMotivos({}); setHoyDlg({ resultados: [], enviando: false }) }}>Revisar y enviar</button>}
        </div>
      )}

      <div className="cifras">
        {cifra('seTenia', 'Se tenía que cobrar', cif.seTenia.cent, `${cif.seTenia.recibos} recibos · ${cif.seTenia.clientes} clientes`, '')}
        {cifra('cobrado', 'Cobrado y facturado', cif.cobrado.cent,
          `${cif.cobrado.recibos} recibos · ${cif.cobrado.conFactura === cif.cobrado.recibos ? 'su factura, emitida' : `${cif.cobrado.conFactura} con su factura`}`, 'ok')}
        {cifra('enCurso', 'En curso', cif.enCurso.cent, `${cif.enCurso.recibos} recibos · GoCardless aún no ha cobrado`, 'cur')}
        {cifra('devuelto', 'Devuelto: te deben', cif.devuelto.cent, `${cif.devuelto.recibos} recibos · sin pagar por ninguna vía`, 'dev')}
        {cifra('recuperado', 'Recuperado este mes', cif.recuperado.cent, 'de devueltos de antes', '')}
      </div>
      {datos && filas.length > 0 && (
        <div className="reparto" data-reparto="">
          <p title={explicado}>{explicado}</p>
          {dobles.cuotas > 0 && (
            <p className="dobles" role="alert" data-dobles={dobles.cuotas} title={dobles.nombres.join('\n')}>
              <AlertTriangle aria-hidden="true" />{dobles.cuotas === 1 ? '1 cuota sale' : `${dobles.cuotas} cuotas salen`} en dos recibos (un cliente con dos fichas): las cifras de arriba cuentan {euros(dobles.sobraCent)} de más.
            </p>
          )}
        </div>
      )}

      <div className="filtros">
        <fieldset>
          <legend>Cliente</legend>
          <div className="in w90"><input className="mono" placeholder="Cuenta" aria-label="Cuenta" value={filtros.cuenta} onChange={(e) => poner('cuenta', e.target.value)} /><span className="lupa"><Search aria-hidden="true" /></span></div>
          <div className="in w200"><input placeholder="Nombre o NIF" aria-label="Nombre o NIF" value={filtros.nombre} onChange={(e) => poner('nombre', e.target.value)} /></div>
        </fieldset>
        <fieldset>
          <legend>Mes del recibo</legend>
          <div className="in w110"><select aria-label="Mes del recibo" value={mes} onChange={(e) => { setMes(e.target.value); setElegida(null) }}>
            {mesesDelSelector(hoy).map((m) => <option key={m} value={m}>{mesEnPalabras(m)}</option>)}
          </select></div>
        </fieldset>
        <fieldset>
          <legend>Fecha de cargo</legend>
          <span className="l">Desde</span><div className="in w90"><Fecha etiqueta="Cargo desde" valor={filtros.desde} cambiar={(v) => poner('desde', v)} /></div>
          <span className="l">Hasta</span><div className="in w90"><Fecha etiqueta="Cargo hasta" valor={filtros.hasta} cambiar={(v) => poner('hasta', v)} /></div>
        </fieldset>
        <fieldset>
          <legend>Cómo paga</legend>
          <div className="in w120"><select aria-label="Cómo paga" value={filtros.comoPaga} onChange={(e) => poner('comoPaga', e.target.value)}>
            <option value="">Todas</option><option value="gocardless">GoCardless</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="bizum">Bizum</option>
          </select></div>
        </fieldset>
        <fieldset className="incluir">
          <legend>Incluir</legend>
          <Interruptor on={filtros.previstos} cambiar={(v) => poner('previstos', v)}>Previstos</Interruptor>
          <Interruptor on={filtros.cobrados} cambiar={(v) => poner('cobrados', v)}>Cobrados</Interruptor>
          <Interruptor on={filtros.soloDevueltos} cambiar={(v) => poner('soloDevueltos', v)}>Solo devueltos</Interruptor>
          <Interruptor on={filtros.deMesesAnteriores} cambiar={(v) => poner('deMesesAnteriores', v)}>De meses anteriores</Interruptor>
        </fieldset>
        {solo && (
          <fieldset data-filtros-recobro="">
            <legend>Recobro</legend>
            <div className="in w120"><select aria-label="Camino" value={filtrosR.camino} onChange={(e) => ponerR('camino', e.target.value as FiltrosRecobro['camino'])}>
              <option value="">Todos los caminos</option><option value="despiste">Despiste</option><option value="cuenta">Cuenta que no vale</option><option value="reclamado">Reclamado</option>
            </select></div>
            <div className="in w90"><select aria-label="Aviso" value={filtrosR.aviso} onChange={(e) => ponerR('aviso', e.target.value)}>
              <option value="">Todo aviso</option><option value="1">Aviso 1</option><option value="2">Aviso 2</option><option value="3">Aviso 3</option><option value="0">Suspensión</option>
            </select></div>
            <span className="l">Deuda</span><div className="in w90"><input className="mono" inputMode="decimal" placeholder="desde €" aria-label="Deuda desde" value={filtrosR.deudaDesde} onChange={(e) => ponerR('deudaDesde', e.target.value)} /></div>
            <div className="in w90"><input className="mono" inputMode="decimal" placeholder="hasta €" aria-label="Deuda hasta" value={filtrosR.deudaHasta} onChange={(e) => ponerR('deudaHasta', e.target.value)} /></div>
            <span className="l">Días</span><div className="in w90"><input className="mono" inputMode="numeric" placeholder="desde" aria-label="Antigüedad desde (días)" value={filtrosR.diasDesde} onChange={(e) => ponerR('diasDesde', e.target.value)} /></div>
            <div className="in w120"><select aria-label="Promesa" value={filtrosR.promesa} onChange={(e) => ponerR('promesa', e.target.value as FiltrosRecobro['promesa'])}>
              <option value="">Con o sin promesa</option><option value="con">Con promesa</option><option value="sin">Sin promesa</option>
            </select></div>
            {hayFiltroRecobro(filtrosR) && <button type="button" className="btn" onClick={() => setFiltrosR(FILTROS_RECOBRO_VACIOS)}>Quitar filtros</button>}
          </fieldset>
        )}
        {solo && preparados.length > 0 && (
          <div className="marcas" role="group" aria-label="Lo que sale hoy" data-marca-total={totalMarcado(aEnviar)}>
            <b>Sale hoy: {resumenMarca(preparados, desmarcados)}</b>
            <button type="button" className="btn" onClick={() => setDesmarcados((d) => marcarGrupo(lista.filter((f) => clavesPreparadas.has(f.clave)).map((f) => f.clave), true, d))}>Marcar los que se ven</button>
            <button type="button" className="btn" onClick={() => setDesmarcados((d) => marcarGrupo(lista.filter((f) => clavesPreparadas.has(f.clave)).map((f) => f.clave), false, d))}>Desmarcar los que se ven</button>
          </div>
        )}
      </div>

      <div className="rej-wrap" ref={tabla}>
        {error ? <div className="vacio" role="alert">No se han podido leer los recibos: {error} <button type="button" className="btn" onClick={recargar}>Reintentar</button></div>
          : !datos ? <div className="vacio">Leyendo los recibos de {mesEnPalabras(mes).toLowerCase()}…</div>
          : (
            <table className="rl" aria-label={solo ? 'Recibos devueltos' : 'Recibos del mes'}>
              <thead>
                {solo
                  ? <tr><th aria-label="Sale hoy" /><th>Recibo</th><th>Cliente</th><th className="r">Debe</th><th>Por qué se devolvió</th><th>Antigüedad</th><th>Dónde va</th><th>Qué pasa después</th></tr>
                  : <tr><th>Recibo</th><th>Cliente</th><th>Cómo paga</th><th>Cargo</th><th className="r">Importe</th><th className="r">Cobrado</th><th className="r">Debe</th><th>Estado</th><th>Factura</th></tr>}
              </thead>
              <tbody>
                {lista.map((f, j) => (
                  <tr key={f.clave} className={`${j === i ? 'sel' : ''}${f.anulado ? ' anul' : ''}`} aria-selected={j === i} onClick={() => setElegida(f.clave)} data-recibo={f.numero}>
                    {solo && (() => {
                      const porque = noSeMarca(f, clavesPreparadas, !!caminoEncendido)
                      return (
                        <td onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`Sale hoy: ${f.nombre}`} data-marca={f.numero} checked={!porque && !desmarcados.has(f.clave)} disabled={!!porque}
                            title={porque ?? 'Marcado: sale hoy. Desmarcado: no sale hoy y vuelve mañana'} onChange={(e) => setDesmarcados((d) => marcarGrupo([f.clave], e.target.checked, d))} />
                        </td>
                      )
                    })()}
                    <td className="mono">{f.numero}</td>
                    <Cliente f={f} />
                    {solo ? (
                      <>
                        <td className="r mono deb">{importe(f.debeCent)}</td>
                        <td className="mot" title={f.motivo ?? undefined}>{f.motivo}{caminoEncendido && f.camino === 'reclamado' && <small className="riesgo" data-camino="reclamado" title={FRASE_DE_CAMINO.reclamado}> · riesgo de baja</small>}{caminoEncendido && f.camino === 'cuenta' && <small data-camino="cuenta" title={FRASE_DE_CAMINO.cuenta}> · cuenta nueva</small>}{marcaDelPlan(planDe.get(f.partyId ?? '')) && <small data-plan={f.numero}> · {marcaDelPlan(planDe.get(f.partyId ?? ''))}</small>}</td>
                        <td className="ant">{f.antiguedad.texto}{f.antiguedad.extra && <small>{f.antiguedad.extra}</small>}</td>
                        <td>{f.dondeVa && <span className={`fase ${f.fase ?? ''}`}>{f.dondeVa}</span>}</td>
                        <td className="sig" title={f.quePasa ?? undefined}>{f.quePasa}</td>
                      </>
                    ) : (
                      <>
                        <td>{f.comoPaga}</td>
                        <td className="mono">{f.cargo ? fechaLarga(f.cargo) : '—'}</td>
                        <td className="r mono">{importe(f.importeCent)}</td>
                        <td className="r mono">{f.cobradoCent ? importe(f.cobradoCent) : '—'}</td>
                        <td className="r mono">{cent(f.debeCent, true)}</td>
                        <td><Estado f={f} /></td>
                        <Factura f={f} />
                      </>
                    )}
                  </tr>
                ))}
                {!lista.length && <tr className="mas"><td colSpan={solo ? 8 : 9}>{filas.length ? 'Ningún recibo encaja con los filtros.' : `No hay recibos de ${mesEnPalabras(mes).toLowerCase()}.`}</td></tr>}
              </tbody>
            </table>
          )}
      </div>

      <div className="panelR" aria-label="El recibo elegido">
        <div className="ops">
          <div className="h">Operaciones</div>
          <button type="button" className="op prim2" aria-disabled={!puedeOtra.puede} title={puedeOtra.porque ?? undefined} data-op="otra" onClick={abrirOtra}><Euro aria-hidden="true" />Cobrado por otra vía</button>
          <button type="button" className="op" aria-disabled={!puedeRecl.puede} title={puedeRecl.porque ?? undefined} data-op="reclamar" onClick={abrirReclamar}><Send aria-hidden="true" />Reclamar ahora</button>
          {opViva(<Phone aria-hidden="true" />, 'Dice que ha pagado', ops.dice, 'dice')}
          {ops.pausar.op === 'seguir'
            ? opViva(<Play aria-hidden="true" />, 'Seguir con los avisos', ops.pausar, 'seguir')
            : opViva(<Pause aria-hidden="true" />, 'Pausar los avisos', ops.pausar, 'pausar')}
          {opViva(<Ban aria-hidden="true" />, 'Incobrable o baja', ops.incobrable, 'incobrable')}
          {(plazos?.encendido || planDe.has(fila?.partyId ?? '')) && fila?.reciboRecobro && fila.partyId && (
            <button type="button" className="op" data-op="plazos" onClick={() => setPlazosDe(fila)}><CalendarClock aria-hidden="true" />Pago a plazos{marcaDelPlan(planDe.get(fila.partyId)) ? ` · ${marcaDelPlan(planDe.get(fila.partyId))}` : ''}</button>
          )}
          {falloPlazos && <p className="nota2" role="alert">No se han podido leer los planes de pago: {falloPlazos}</p>}
        </div>
        <DatosRecibo f={fila} perdonar={(modo, gcId = null) => fila && setPerdon({ f: fila, modo, gcId })} />
        <Seguimiento f={fila} />
      </div>

      {dialogo && (
        <>
          <div className="velo" onClick={() => !guardando && setDialogo(null)} />
          <div className="dlg dlg-op" role="dialog" aria-modal="true" aria-label={TITULO_OP[dialogo.op]}>
            <header>
              {dialogo.op === 'dice' ? <Phone aria-hidden="true" /> : dialogo.op === 'pausar' ? <Pause aria-hidden="true" /> : dialogo.op === 'seguir' ? <Play aria-hidden="true" /> : <Ban aria-hidden="true" />}
              <h2>{TITULO_OP[dialogo.op]} · {dialogo.f.nombre}</h2>
              <span className="nchip">Debe {euros(dialogo.f.debeCent + dialogo.f.recargoCent)}</span>
            </header>
            <div className="dlg-c">
              <p className="otro">Recibo <span className="mono">{dialogo.f.numero}</span> · {dialogo.f.dondeVa ?? 'Sin avisos'}{dialogo.f.quePasa ? ` · ${dialogo.f.quePasa}` : ''}</p>
              <h3>Al guardar, Sumied</h3>
              <ul className="hara">
                {loQueHara(dialogo.op, dialogo.f, hoy).map((t) => <li key={t}><CircleCheck aria-hidden="true" /><span>{t}</span></li>)}
              </ul>
              {fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />No se ha guardado: {fallo}</p>}
            </div>
            <footer>
              <span className="izq"><Info aria-hidden="true" />No se manda nada al cliente.</span>
              <button type="button" className="btn" onClick={() => setDialogo(null)} disabled={guardando}>Cancelar</button>
              <button type="button" className="prim" onClick={guardar} disabled={guardando} autoFocus>{guardando ? 'Guardando…' : BOTON_OP[dialogo.op]}</button>
            </footer>
          </div>
        </>
      )}

      {plazosDe && plazos && (
        <PlazosDialogo reciboId={plazosDe.reciboRecobro!} nombre={plazosDe.nombre} hoy={hoy} ajuste={plazos} plan={planDe.get(plazosDe.partyId ?? '')}
          cerrar={(frase) => { setPlazosDe(null); if (frase) { setHecho(`${plazosDe.numero} · ${plazosDe.nombre}: ${frase}`); setVueltaPlazos((v) => v + 1); setVueltaSin((v) => v + 1) } }} />
      )}

      {perdon && empresa && (
        <PerdonarRecargo empresa={empresa} f={perdon.f} modo={perdon.modo} gcId={perdon.gcId} recargoCent={datos?.impagados.ajustes.recargo_cent ?? 200}
          cerrar={(frase) => { setPerdon(null); if (frase) { setHecho(`${perdon.f.numero} · ${perdon.f.nombre}: ${frase}`); recargar() } }} />
      )}

      {sinFacturaVer && empresa && sinFactura?.aplica && <CobradoSinFacturaDialogo empresa={empresa} lista={sinFactura} cerrar={() => setSinFacturaVer(false)} />}
      {deuda && empresa && <DeudaAnteriorDialogo empresa={empresa} cerrar={(cambio) => { setDeuda(false); if (cambio) recargar() }} />}

      {otra && (
        <>
          <div className="velo" onClick={() => !guardando && setOtra(null)} />
          <div className="dlg dlg-otra" role="dialog" aria-modal="true" aria-label="Cobrado por otra vía" tabIndex={-1} ref={dlgOtra}>
            <header>
              <Euro aria-hidden="true" />
              <h2>Cobrado por otra vía · {otra.f.nombre}</h2>
              <span className="nchip">Debe {euros(otra.f.debeCent + otra.f.recargoCent)}</span>
            </header>
            <div className="dlg-c">
              {!otra.eligiendo && otra.elegido && (
                <>
                  <h3>{otra.elegido.por ? 'Sumied lo ha encontrado en el banco' : 'El movimiento del banco que has elegido'}</h3>
                  <Mov m={otra.elegido} on gastos={otra.elegido.otraEmpresa ? 0 : previsto?.recargoCent ?? 0} />
                  <p className="otro"><button type="button" className="lk" onClick={() => setOtra({ ...otra, eligiendo: true })}>No es este: elegir otro movimiento</button></p>
                </>
              )}
              {otra.eligiendo && (
                <>
                  <h3>{otra.f.propuestas.length ? 'Elige el movimiento del banco' : 'Sumied no ha encontrado en el banco un movimiento que case: elige el movimiento'}</h3>
                  <div className="in buscar"><input placeholder="Importe o nombre" aria-label="Buscar un movimiento" value={otra.buscar} autoFocus onChange={(e) => setOtra({ ...otra, buscar: e.target.value })} /><span className="lupa"><Search aria-hidden="true" /></span></div>
                  <div className="movs" role="listbox" aria-label="Movimientos del banco sin casar">
                    {otra.movs === null ? <p className="otro">Leyendo los movimientos del banco…</p>
                      : buscarMovimientos(otra.movs, otra.buscar).map((m) => (
                        <button type="button" key={m.id} role="option" aria-selected={otra.elegido?.id === m.id} className="movb" onClick={() => setOtra({ ...otra, elegido: m, eligiendo: false })}>
                          <Mov m={m} on={false} gastos={0} />
                        </button>
                      ))}
                    {otra.movs !== null && !buscarMovimientos(otra.movs, otra.buscar).length && <p className="otro">Ningún movimiento del banco sin casar, de esta ni de las otras empresas de la cuenta, desde el {ddmm(otra.f.cuotasDebe.map((c) => c.fecha).sort()[0] ?? '')}{otra.buscar ? ' con eso' : ''}.</p>}
                  </div>
                  {otra.elegido && <p className="otro"><button type="button" className="lk" onClick={() => setOtra({ ...otra, eligiendo: false })}>Volver al movimiento elegido</button></p>}
                </>
              )}
              {!otra.eligiendo && otra.elegido && previsto && (
                previsto.cuotas === 0
                  ? <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />Este movimiento ({euros(otra.elegido.cent)}) no alcanza para ninguna cuota del recibo: debe {euros(otra.f.debeCent)}. Elige otro.</p>
                  : (
                    <>
                      <h3>Al guardar, Sumied</h3>
                      <ul className="hara">
                        {loQueHaraOtraVia(otra.f, otra.elegido, previsto).map((l) => <li key={l.fuerte}><CircleCheck aria-hidden="true" /><span>{l.antes}<b>{l.fuerte}</b>{l.despues}</span></li>)}
                      </ul>
                    </>
                  )
              )}
              {fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />{fallo}</p>}
            </div>
            <footer>
              <span className="izq"><Info aria-hidden="true" />No se manda nada al cliente.</span>
              <button type="button" className="btn" onClick={() => setOtra(null)} disabled={guardando}>Cancelar</button>
              <button type="button" className="prim" onClick={guardarOtra} disabled={guardando || otra.eligiendo || !previsto || previsto.cuotas === 0}>{guardando ? 'Guardando…' : 'Guardar'} <kbd>F2</kbd></button>
            </footer>
          </div>
        </>
      )}

      {recl && msj && (
        <>
          <div className="velo" onClick={() => setRecl(null)} />
          <div className="dlg dlg-recl" role="dialog" aria-modal="true" aria-label="Reclamar ahora">
            <header>
              <Send aria-hidden="true" />
              <h2>Reclamar ahora a {recl.f.nombre}</h2>
              <span className="nchip">{chipReclamar(recl.f)}</span>
            </header>
            <div className="dlg-c dos">
              <div>
                <h3>Cómo se le pide el pago</h3>
                {formas ? (
                  formasDelAviso(formas).length === 0
                    ? <p className="nota2"><Info aria-hidden="true" />Ninguna forma de pago sale en el aviso. Enciéndelas en Ajustes › Pagos y TPV.</p>
                    : formasDelAviso(formas).map((fp) => (
                      <div key={fp.forma} className="rad on" role="radio" aria-checked="true" aria-label={fp.nombre}>
                        <span className="o" aria-hidden="true" /><span><b>{fp.nombre}</b>
                          <small>{fp.forma === 'transferencia'
                            ? (datos?.impagados.iban ? `IBAN de ${datos.impagados.empresa} y la referencia «${msj.concepto}»` : `Falta la cuenta del banco de ${datos?.impagados.empresa ?? 'la empresa'} en Tesorería`)
                            : 'Con el enlace de pago de este recibo'}</small></span>
                      </div>
                    ))
                ) : (
                  <div className="rad on" role="radio" aria-checked="true" aria-label="Datos de transferencia">
                    <span className="o" aria-hidden="true" /><span><b>Datos de transferencia</b>
                      <small>{datos?.impagados.iban ? `IBAN de ${datos.impagados.empresa} y el concepto para reconocer el pago` : `Falta la cuenta del banco de ${datos?.impagados.empresa ?? 'la empresa'} en Tesorería`}</small></span>
                  </div>
                )}
                <h3>Por dónde</h3>
                <button type="button" role="checkbox" aria-checked={recl.canales.has('correo')} aria-disabled={!recl.f.correo} className={`chk${recl.canales.has('correo') ? ' on' : ''}${recl.f.correo ? '' : ' off'}`}
                  onClick={() => recl.f.correo && cambiarCanal('correo')} title={recl.f.correo ?? 'Su ficha no tiene correo'}>
                  <span className="o" aria-hidden="true" />{recl.f.correo ? (recl.f.correoDe ? `Correo · el de ${recl.f.correoDe === 'gocardless' ? 'GoCardless' : 'Bitrix24'} (su ficha no tiene)` : 'Correo · el de su ficha') : 'Correo · no tiene en ningún sitio'}
                </button>
                <button type="button" role="checkbox" aria-checked={recl.canales.has('whatsapp')} aria-disabled={!recl.f.movil} className={`chk${recl.canales.has('whatsapp') ? ' on' : ''}${recl.f.movil ? '' : ' off'}`}
                  onClick={() => recl.f.movil && cambiarCanal('whatsapp')} title={recl.f.movil ?? 'Su ficha no tiene móvil'}>
                  <span className="o" aria-hidden="true" />{recl.f.movil ? 'WhatsApp · el móvil de su ficha' : 'WhatsApp · su ficha no tiene móvil'}
                </button>
                {aviso && <p className="nota2"><Info aria-hidden="true" />{aviso.nota}</p>}
                {yaAvisado && (
                  <>
                    <h3>Qué carta</h3>
                    <button type="button" role="checkbox" aria-checked={!!recl.situacion} className={`chk${recl.situacion ? ' on' : ''}`}
                      onClick={() => setRecl((r) => (r ? { ...r, situacion: !r.situacion, resultado: null } : r))}
                      title="Para cuando lo que le dijimos en el aviso anterior ha cambiado: el asunto y el primer párrafo dicen que esta carta lo sustituye.">
                      <span className="o" aria-hidden="true" />Carta de situación · corrige lo que le dijimos en el aviso anterior
                    </button>
                  </>
                )}
                {recl.falloExtras && <p className="nota2" role="alert"><AlertTriangle aria-hidden="true" />No se han podido leer los conceptos de sus recibos ({recl.falloExtras}): la vista previa sale sin ellos.</p>}
                {desgloseMal && <p className="fallo noenv" role="alert" data-desglose-no-cuadra=""><AlertTriangle aria-hidden="true" />{desgloseMal}</p>}
              </div>
              <div className="prev" aria-label="Vista previa del mensaje">
                <div className="ph">{cabeceraVista(recl.canales)}</div>
                {correoVista ? (
                  <div className="mail">
                    {recl.canales.has('correo') && <p><b>Asunto:</b> {correoVista.asunto}</p>}
                    {correoVista.texto.split(/\n{2,}/).map((par, k) => (par === textoDesglose && desgloseVista
                      ? <TablaSituacion key={k} d={desgloseVista} color={colorDe(datos?.plantilla ?? PLANTILLA_VACIA, datos?.colorEmpresa ?? null)} />
                      : <p key={k} style={{ whiteSpace: 'pre-line' }}>{par}</p>))}
                  </div>
                ) : (
                  <div className="mail">
                    {recl.canales.has('correo') && <p><b>Asunto:</b> {msj.asunto}</p>}
                    <p>{msj.saludo}</p>
                    <p>{msj.antes}<b>{msj.cliente}</b>{msj.despues}</p>
                  </div>
                )}
              </div>
            </div>
            {recl.resultado && (recl.ok
              ? <p className="ok-env" role="status" data-ha-salido=""><CircleCheck aria-hidden="true" />{recl.resultado}</p>
              : <p className="fallo noenv" role="alert" data-no-ha-salido=""><AlertTriangle aria-hidden="true" />{recl.resultado}</p>)}
            <footer>
              <span className="izq"><Pause aria-hidden="true" />{pieReclamar(reclamarSolo)}</span>
              <button type="button" className="btn" onClick={() => setRecl(null)} disabled={recl.enviando}>{recl.resultado ? 'Cerrar' : 'Cancelar'}</button>
              <button type="button" className="btn" onClick={() => void mandar(true)} disabled={recl.enviando}
                title="Te manda este mismo correo solo a ti (al correo de tu usuario). Al cliente no le llega nada y no cuenta en el calendario.">Mandarme una prueba</button>
              <button type="button" className="prim" onClick={enviar} disabled={!recl.canales.size || recl.enviando} autoFocus>{recl.enviando ? 'Enviando…' : 'Enviar el aviso'}</button>
            </footer>
          </div>
        </>
      )}

      {envios && (
        <>
          <div className="velo" onClick={() => setEnvios(null)} />
          <div className="dlg" role="dialog" aria-modal="true" aria-label="Avisos enviados">
            <header>
              <Send aria-hidden="true" />
              <h2>Avisos enviados</h2>
              {envios.lista && <span className="nchip">{envios.lista.filter((x) => !x.prueba && x.estado === 'enviado').length} enviados · {envios.lista.filter((x) => x.prueba).length} pruebas</span>}
            </header>
            <div className="dlg-c">
              {envios.fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />No se ha podido leer lo enviado: {envios.fallo}</p>}
              {!envios.lista ? <p>Leyendo…</p> : envios.lista.length === 0 ? <p>Aún no ha salido ningún aviso de esta empresa.</p> : (
                <ul className="hara">
                  {envios.lista.map((x, k) => (
                    <li key={k} data-envio={x.estado}>
                      {x.estado === 'enviado' ? <CircleCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
                      <span><b>{x.cliente ?? '—'}</b> · {x.que}{x.prueba ? ' (solo a quien la pidió)' : ''} · recibo de {nombreDelMes(x.mes)}<br />
                        <small>{x.estado === 'enviado' ? 'Enviado' : x.estado === 'fallo' ? 'No ha salido' : 'Enviándose'} a {x.para} · {diaYHora(x.at)}{x.quien ? ` · confirmó ${x.quien}` : ''}{x.motivo ? ` · ${x.motivo}` : ''}</small></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <footer>
              <span className="izq"><Info aria-hidden="true" />Cada envío también queda en el recibo, en «Cobro y seguimiento».</span>
              <button type="button" className="btn" onClick={() => setEnvios(null)}>Cerrar</button>
            </footer>
          </div>
        </>
      )}

      {hoyDlg && (
        <>
          <div className="velo" onClick={() => !hoyDlg.enviando && setHoyDlg(null)} />
          <div className="dlg" role="dialog" aria-modal="true" aria-label="Los avisos de hoy">
            <header>
              <Send aria-hidden="true" />
              <h2>Los avisos de hoy</h2>
              <span className="nchip">{aEnviar.length === 1 ? '1 marcado' : `${aEnviar.length} marcados`}{aEnviar.length < preparados.length ? ` de ${preparados.length}` : ''}</span>
            </header>
            <div className="dlg-c">
              <p>{preguntaDeHoy(aEnviar)}</p>
              {aEnviar.length < preparados.length && <p className="nota2" data-desmarcados={preparados.length - aEnviar.length}><Info aria-hidden="true" />{preparados.length - aEnviar.length === 1 ? '1 aviso desmarcado: no sale hoy' : `${preparados.length - aEnviar.length} avisos desmarcados: no salen hoy`} y vuelve{preparados.length - aEnviar.length === 1 ? '' : 'n'} mañana, con su calendario como estaba.</p>}
              <ul className="hara">
                {aEnviar.map((p) => {
                  const r = hoyDlg.resultados.find((h) => h.p.f.clave === p.f.clave)?.r
                  return (
                    <li key={p.f.clave} data-preparado={p.f.numero}>
                      {r ? (r.enviado ? <CircleCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />) : <Send aria-hidden="true" />}
                      <div><b>{p.f.nombre}</b> · {p.tipo === 'suspension' ? 'Suspensión del servicio' : `Aviso ${p.n}`} · {euros(totalAPagar(p.f))} · {p.f.correo}
                        {r && <><br /><small>{r.texto}</small></>}
                        {!r && semaforoEncendido && p.tipo === 'suspension' && <SemaforoSuspension cliente={p.f.nombre} estado={semaforos[p.f.reciboRecobro!]} motivo={motivos[p.f.reciboRecobro!] ?? ''} onMotivo={(t) => setMotivos((m) => ({ ...m, [p.f.reciboRecobro!]: t }))} bloqueado={hoyDlg.enviando} />}</div>
                    </li>
                  )
                })}
              </ul>
              {sinCorreoHoy.length > 0 && <p className="nota2" role="alert"><AlertTriangle aria-hidden="true" />Sin correo en su ficha, no se les puede avisar: {sinCorreoHoy.map((p) => p.f.nombre).join(', ')}.</p>}
              {!reclamarSolo && <p className="nota2"><Info aria-hidden="true" />{RECLAMAR_APAGADO} Puedes mandarte una prueba del primero.</p>}
            </div>
            <footer>
              <span className="izq"><Info aria-hidden="true" />Salen uno a uno por el correo de la empresa; cada uno queda apuntado en su recibo.</span>
              <button type="button" className="btn" onClick={() => setHoyDlg(null)} disabled={hoyDlg.enviando}>{hoyDlg.resultados.length ? 'Cerrar' : 'Cancelar'}</button>
              <button type="button" className="btn" onClick={() => void mandarHoy(true)} disabled={hoyDlg.enviando || !aEnviar.length}
                title="Te manda el primero solo a ti (al correo de tu usuario). Al cliente no le llega nada.">Mandarme una prueba</button>
              <button type="button" className="prim" onClick={() => void mandarHoy(false)} disabled={hoyDlg.enviando || !reclamarSolo || !aEnviar.length || hoyDlg.resultados.length > 0 || aEnviar.length === frenados.length}>
                {hoyDlg.enviando ? 'Enviando…' : salen.length === 1 ? 'Enviar el aviso' : `Enviar los ${salen.length} (${euros(totalMarcado(salen))})`}
              </button>
            </footer>
          </div>
        </>
      )}

      <div className="st">
        <span><kbd>↑</kbd><kbd>↓</kbd> recibo</span><span><kbd>Intro</kbd> abrir el cliente</span><span><kbd>F7</kbd> cobrado por otra vía</span><span><kbd>F8</kbd> reclamar</span>
        <span className="der">Facturación › Recibos y cobros · los recibos no son facturas</span>
      </div>
    </section>
  )
}

/** Un movimiento del banco, como en la maqueta: el día y el importe, el banco y su concepto, y por qué casa. */
function Mov({ m, on, gastos }: { m: Movimiento; on: boolean; gastos: number }) {
  // 5hctz5 · Si es del banco de otra empresa de la cuenta, se dice delante.
  const linea = [m.otraEmpresa ? `Banco de ${m.otraEmpresa.nombre}` : null, m.banco, m.concepto ?? (m.ordenante ? `De ${m.ordenante}` : null)].filter(Boolean).join(' · ')
  const tag = porQueCasa(m)
  return (
    <div className={`mov${on ? ' on' : ''}`} data-mov={m.id}>
      <Landmark aria-hidden="true" />
      <div className="t"><b className="mono">{fechaLarga(m.fecha)} · {euros(m.cent)}</b>{linea && <small title={linea}>{linea}</small>}
        {gastos > 0 && <small className="gastos">Gastos de devolución: {euros(gastos)}</small>}</div>
      {m.otraEmpresa && <span className="tag otra" title={`El cobro es de ${m.otraEmpresa.nombre}: lo factura ella; aquí deja de deberse.`}>{m.otraEmpresa.nombre}</span>}
      {tag && <span className="tag" title={m.porque ?? undefined}>{tag}</span>}
    </div>
  )
}

const sumarDiasA = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

function Campo({ rotulo, valor, ancho, mono = false }: { rotulo: string; valor: string; ancho?: boolean; mono?: boolean }) {
  return <div className={`f${ancho ? ' s2' : ''}`}><label>{rotulo}</label><div className="in"><input className={mono ? 'mono' : undefined} value={valor} readOnly aria-label={rotulo} title={valor} /></div></div>
}

function DatosRecibo({ f, perdonar }: { f: FilaRecibo | null; perdonar: (modo: ModoPerdon, gcId?: string | null) => void }) {
  return (
    <div className="dat">
      <div className="h">Datos del recibo <span className="nofac" title="Es un recibo, no una factura: la factura se emite sola cuando entra el cobro"><Info aria-hidden="true" /><span className="t">Es un recibo, no una factura: la factura se emite sola cuando entra el cobro</span></span></div>
      {!f ? <div className="vacio">Elige un recibo de la lista.</div> : (
        <>
          <div className="dg">
            <Campo rotulo="Recibo" valor={f.numero} mono />
            <Campo rotulo="Mes" valor={mesEnPalabras(f.mes)} />
            <Campo rotulo="Cliente" valor={f.sinFicha ? `${f.nombre} (sin ficha)` : f.nombre} ancho />
            <Campo rotulo="NIF" valor={f.nif ?? '—'} mono />
            <Campo rotulo="Cómo paga" valor={f.formaPago === 'gocardless' ? 'GoCardless (SEPA)' : f.comoPaga} />
            <Campo rotulo="Pagador en GoCardless" valor={f.pagador ?? '—'} ancho />
          </div>
          <table className="lin" aria-label="Lo que se cobra">
            <thead><tr><th>Lo que se cobra</th><th className="r">Importe</th><th /></tr></thead>
            <tbody>
              {f.lineas.map((l) => (
                <tr key={l.id}><td title={l.concepto}>{l.concepto}{l.deMes && ` (de ${l.deMes})`}</td><td className="r mono">{importe(l.cent)}</td><td><span className={`es ${l.tono}`}>{l.estado}</span></td></tr>
              ))}
              {f.anulado && <tr><td colSpan={3}>{f.anuladoMotivo ?? 'Anulado: ya no tiene nada que cobrar este mes.'}</td></tr>}
            </tbody>
            <tfoot>
              <tr><td>Total del recibo</td><td className="r mono">{importe(f.totalCent)}</td><td /></tr>
              {f.debeCent <= 0 && f.recargoPagadoCent > 0
                ? <tr className="rg"><td>Recargo por devolución</td><td className="r mono">{importe(f.recargoPagadoCent)}</td><td><span className="es ok">Pagado</span></td></tr>
                : <tr className="rg"><td>Recargo por devolución (se cobra al pagar)</td><td className="r mono">{importe(f.recargoCent)}</td>
                    <td>{f.partyId && !f.sinFicha && f.cuotasDebe.some((c) => c.devuelta && !c.sinRecargo)
                      && <button type="button" className="lk" onClick={() => perdonar('perdonar')}>Perdonar…</button>}</td></tr>}
              {f.recargoPerdonado.filter((p, i, a) => p.devuelta && (p.alcance === 'cuota' || a.findIndex((x) => x.alcance === 'cliente') === i)).map((p) => (
                <tr className="rg" key={`p${p.gcId}`}>
                  <td>Recargo perdonado{p.alcance === 'cliente' ? ' a todo el cliente' : ` (cuota del ${ddmm(p.fecha)})`}{p.por ? ` · ${p.por}` : ''}{p.motivo ? `: «${p.motivo}»` : ''}</td>
                  <td className="r mono">{importe(0)}</td>
                  <td><button type="button" className="lk" onClick={() => perdonar('restaurar', p.alcance === 'cliente' ? null : p.gcId)}>Volver a cobrarlo</button></td>
                </tr>
              ))}
            </tfoot>
          </table>
        </>
      )}
    </div>
  )
}

function Seguimiento({ f }: { f: FilaRecibo | null }) {
  const crm = f?.partyId ? f.partyId : null
  return (
    <div className="cob">
      <div className="h">Cobro y seguimiento</div>
      {f && (
        <>
          <div className="resumen">
            <div><span>Debe</span><b className={`mono${f.debeCent > 0 ? ' deb' : ''}`}>{euros(f.debeCent > 0 ? f.debeCent + f.recargoCent : 0)}</b>
              <small>{f.debeCent > 0 ? (f.recargoCent > 0 ? `recibo + ${euros(f.recargoCent)} de recargo` : 'sin recargo: no se llegó a cargar') : 'nada pendiente'}</small></div>
            <div><span>Dónde va</span>{f.dondeVa ? <span className={`fase ${f.fase ?? ''}`}>{f.dondeVa}</span> : <b className="mono">—</b>}<small title={f.quePasa ?? undefined}>{f.quePasa ?? ''}</small></div>
            <div><span>Factura</span>{f.facturas.length ? <b className="mono fac">{f.facturaTexto}</b> : <b className="sinf">{f.facturaTexto}</b>}
              <small>{f.facturas.length ? `emitida el ${f.facturas[0].fecha ? ddmm(f.facturas[0].fecha) : '—'}` : 'se emite sola con la fecha del cobro'}</small></div>
          </div>
          {crm && (f.responsableCrm || f.gestionCrm) && (
            <div className="resumen crm" aria-label="Lo que sabe Nexo de este cliente">
              <div><span>Lo lleva (Nexo)</span><b>{f.responsableCrm?.nombre ?? 'Sin responsable'}</b><small>solo lectura</small></div>
              <div><span>Última gestión de cobro (Nexo)</span><b>{f.gestionCrm ? f.gestionCrm.texto : 'Ninguna'}</b>
                <small title={f.gestionCrm?.nota ?? undefined}>{f.gestionCrm?.nota ?? ''}</small></div>
              <div><span>Ficha</span><b><Link to={`/conta/crm/clientes/${crm}`}>Abrir en Nexo</Link></b><small>&nbsp;</small></div>
            </div>
          )}
          <ul className="seg" aria-label="Lo que le ha pasado al recibo">
            {f.seguimiento.map((p, k) => (
              <li key={k} className={p.tipo}><span className="pt" aria-hidden="true" /><span className="cu mono">{p.el ? ddmm(p.el) : '—'}</span>
                <span className="qu"><b>{p.que}</b>{p.detalle && <small title={p.detalle}>{p.detalle}</small>}</span></li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
