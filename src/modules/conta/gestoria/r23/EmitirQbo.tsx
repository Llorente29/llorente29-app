// src/modules/conta/gestoria/r23/EmitirQbo.tsx
//
// R23 · PR 3 · «Emitir las facturas» de «Facturar el mes», con «Facturar con Sumied» encendido (respuesta 2, 29/11):
//   · arriba, en una línea, lo que no tiene vuelta atrás: «Al emitir, las facturas de <mes> las hace Sumied y ya no se
//     pueden volver a mandar a Cegid»;
//   · «Volver a mandar a Cegid», discreto, solo mientras Sumied no haya emitido nada del mes;
//   · lo que queda fuera, con su porqué, y lo emitido, con su número, su fecha y su PDF;
//   · R23d · los suplidos, en «Lo que se emite» con su 521: la del cliente, una nueva «Suplidos <cliente>» o, si no se
//     sabe cuál, un desplegable con sus saldos; sin elegir, no se emite y se dice al lado del botón.
// R23u (01/12): no se emite con alguna factura del mes sin revisar (de cualquier serie: la 1, Contasimple y las simplificadas).
// R23g (Julio, 30/11): no hay «Emitir solo esta para probar»: el mes se emite de una vez, nunca una factura suelta.
// A20a (03/12): las facturas llevan la fecha del último día del mes (la pone la base); aquí se dice, y en la confirmación.
// A32 (Julio, 06/12): desde diciembre de 2026, el botón es «Emitir lo nuevo: N facturas, X €» y se puede pulsar tantas veces como
// haga falta en el mes (lo cobrado o resuelto después): sin retirar de Cegid, sin visto bueno del mes entero y sin volver a
// revisar lo ya emitido. Lo de diciembre se emite también en enero (hasta el 15), con la numeración de 2026.
// A32 (Julio, 06/12, 11:13, decisión 2): desde diciembre de 2026, cada factura lleva la fecha de su cobro (la del último, si junta
// varios). Antes de confirmar, la base dice de qué fecha a qué fecha salen y cuántas llevan la de la última factura de su serie
// porque su cobro es anterior (conta_qbo_fechas_del_lote): la confirmación lo dice en palabras llanas.
// Respuesta 6 · Antes de retirar de Cegid, el lote ENTERO se comprueba en seco
// en la base: si algo falla, no se retira nada y se dice qué falla y de qué clientes.
// R23g · Emitir el mes de una vez, con las series de Cegid y en segundo plano (Julio, 30/11):
//   · el lote son dos series: la 1 (lo de la revisión) y Contasimple, la 3 (la arma la base, de GoCardless), cada una con su
//     número de facturas, su total y su primera y última numeración;
//   · un botón grande, «Emitir N facturas»: Sumied vuelve a leer de Cegid la última factura de cada serie, comprueba el lote
//     en seco y PREGUNTA, en una frase: «Vas a emitir N facturas, de la 2026/1/2750 a la … y de la 2026/3/135 a la …, por
//     Z €. ¿Emitir?»;
//   · con el sí, retira de Cegid y lo PIDE a la base, que emite por tandas en segundo plano: una barra dice por dónde va
//     (aunque se cierre la pantalla, sigue; al volver, se ve). Si se para, dice por qué y «Seguir emitiendo» lo retoma;
//   · al acabar, los PDF, hechos con lo guardado en cada factura (nunca con la revisión del navegador), con su barra.
// Cada botón confirma o falla en pantalla, con su contenido (regla 8). La base lo comprueba todo otra vez al emitir.
// F27 (Julio, 10/12) · Antes de emitir, Sumied vuelve a leer ERP10: trae lo hecho fuera («Traer lo nuevo de ERP10», con su
// asiento) y lee la numeración de cada serie y de la 2 (la de las rectificativas). Debajo del título, una línea gris: «ERP10
// leído hoy a las HH:MM · 1 factura hecha fuera traída (2026/2/37)»; si la facturación de ERP10 numeró algo que aún no está en
// su contabilidad, se dice en ámbar (no se inventa). Si ERP10 no contesta, el aviso rojo arriba, en una línea, y no se emite.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Revision } from '@/modules/conta/gestoria/r22/borradores'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { cuentaDeSuplido, loteAEmitir, type CuentaDeSuplido } from './emitir'
import { puedeEmitir, type NumeracionSumied } from './numeracion'
import { anioDeNumeracion, datosDeEmitida, fechaDeEmision, fechaEnPalabras, fraseConfirmar, fueraParaPedir, lineaDeAvance, mesSinCegid, nombreSerie, paraPedir, porcentaje, TEXTO_FECHA_DEL_COBRO, textoEmitirLoNuevo, tramo, type AvanceEmision } from './lote'
import { leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import { leerVistoBueno } from '@/modules/conta/gestoria/r21/datos'
import type { VistoBueno } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { retirarDeCegid, volverAMandarCegid } from '@/modules/conta/services/cegidService'
import { leerErp10AntesDeEmitir } from '@/modules/conta/services/antesDeEmitirService'
import { avisoSinContabilizar, fraseNoLeido, lineaErp10Leido, type LeidoAntesDeEmitir } from '@/modules/conta/erp10/antesDeEmitir'
import { AlertTriangle } from 'lucide-react'
import { comprobarQbo, guardarPdfQbo, leerAvanceEmision, leerContasimple, leerFechasDelLote, leerCuentasSuplido, leerEmitidasGuardadas, leerEmitidasQbo, leerMesQbo, pedirEmision, seguirEmision,
  type ContasimpleMes, type CuentasSuplido, type EmitidaQbo, type MesQbo } from '@/modules/conta/services/emitirQboService'
import { leerRelacion } from '@/modules/conta/services/relacionService'
import { tabla } from '@/modules/conta/services/bd'
import { rutaClienteGestoria } from '@/config/navegacion'
import { lineaCuadre, type Relacion } from './relacion'
import { SimplificadasQbo } from '../r23n/SimplificadasQbo'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const mayuscula = (t: string) => `${t[0].toUpperCase()}${t.slice(1)}`
const CADA_MS = 2000

export interface PropsEmitirQbo {
  empresa: { id: string; nombre: string }
  accountId: string
  mes: string
  serie: string
  revision: Revision
  emisor: DatosFacturaQbo['emisor']
  direcciones: ReadonlyMap<number, string[]>
  quien: string | null
  /** R23u · Las facturas del mes que faltan por revisar (las de todas las series) y cuántas son: con alguna, no se emite. */
  sinRevisar?: { faltan: number; de: number } | null
  alVolver: () => void
}

export function EmitirQbo(p: PropsEmitirQbo) {
  // A32 (Julio, 06/12) · Desde diciembre de 2026, «Emitir lo nuevo»: sin retirar de Cegid ni visto bueno del mes entero, tantas
  // veces como haga falta (la revisión ya llega sin lo facturado), y lo de diciembre también en enero, con la numeración de 2026.
  const sinCegid = mesSinCegid(p.mes)
  const anioNum = anioDeNumeracion(p.mes, hoyEnMadrid())
  const nadaHecho = sinCegid ? 'No se ha emitido nada' : 'No se ha retirado nada de Cegid ni se ha emitido nada'
  const [n, setN] = useState<NumeracionSumied | null>(null)
  const [m, setM] = useState<MesQbo | null>(null)
  const [emitidas, setEmitidas] = useState<EmitidaQbo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [avance, setAvance] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [vb, setVb] = useState<VistoBueno | null | undefined>(undefined)
  const [cs, setCs] = useState<CuentasSuplido | null>(null)
  const [csMes, setCsMes] = useState<ContasimpleMes | null>(null)
  const [elegidas, setElegidas] = useState<ReadonlyMap<number, string>>(new Map())
  const [confirmar, setConfirmar] = useState<{ frase: string } | null>(null)
  // F27 · Lo leído de ERP10 justo antes de emitir, o por qué no se ha podido leer.
  const [erp10, setErp10] = useState<LeidoAntesDeEmitir | null>(null)
  const [erp10Fallo, setErp10Fallo] = useState<string | null>(null)
  // R23g · Lo que la comprobación en seco encuentra antes de emitir: cada factura con qué falla y dónde se arregla.
  const [comprobado, setComprobado] = useState<{ de: unknown[]; lista: { cliente: number | null; nombre: string; porque: string; ficha: string | null }[] } | null>(null)
  const [trabajo, setTrabajo] = useState<AvanceEmision | null>(null)
  const [pdfs, setPdfs] = useState<{ hechos: number; de: number } | null>(null)
  const vivo = useRef(true)
  // Los PDF de un trabajo acabado se hacen una sola vez, aunque dos lecturas lleguen a la vez.
  const acabando = useRef(false)
  // R23f · La relación de cobros y facturas del mes: si no cuadra al céntimo, no se emite.
  const [rel, setRel] = useState<Relacion | null>(null)
  const conSuplidos = useMemo(() => loteAEmitir(p.revision.facturas).facturas.filter((f) => f.suplidos.length).map((f) => f.cliente), [p.revision])

  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])
  useEffect(() => {
    let sigue = true
    // El visto bueno se lee aquí, cada vez que se abre: el que leyó «Facturar el mes» al entrar puede ser de antes de darlo.
    Promise.all([leerNumeracionSumied(p.empresa.id, anioNum), leerMesQbo(p.empresa.id, p.mes), leerEmitidasQbo(p.empresa.id, p.mes), leerVistoBueno(p.empresa.id, p.mes, p.serie),
      leerCuentasSuplido(p.empresa.id, conSuplidos), leerContasimple(p.empresa.id, p.mes), leerAvanceEmision(p.empresa.id, p.mes), leerRelacion(p.empresa.id, p.mes)])
      .then(([a, b, c, d, e, f, g, h]) => { if (sigue) { setN(a); setM(b); setEmitidas(c); setVb(d); setCs(e); setCsMes(f); setTrabajo(g); setRel(h); setError(null) } }, (e: unknown) => { if (sigue) setError(msg(e)) })
    return () => { sigue = false }
  }, [p.empresa.id, p.mes, p.serie, vuelta, conSuplidos, anioNum])

  /** Los PDF de las emitidas que aún no lo tienen, con lo guardado en cada una (nunca con la revisión del navegador). */
  const hacerPdfs = useCallback(async (): Promise<{ hechos: number; de: number }> => {
    const faltan = (await leerEmitidasGuardadas(p.empresa.id, p.mes)).filter((e) => !e.conPdf)
    let hechos = 0
    setPdfs({ hechos: 0, de: faltan.length })
    for (const e of faltan) {
      setAvance(`Haciendo el PDF de la ${e.numero} (${hechos + 1} de ${faltan.length})…`)
      await guardarPdfQbo(p.accountId, e.invoiceId, datosDeEmitida(e, p.emisor))
      hechos++
      if (vivo.current) setPdfs({ hechos, de: faltan.length })
    }
    return { hechos, de: faltan.length }
  }, [p.empresa.id, p.mes, p.accountId, p.emisor])
  const alAcabar = useCallback(async (a: AvanceEmision) => {
    setOcupado(true)
    try {
      const h = await hacerPdfs()
      if (vivo.current) setHecho(`${lineaDeAvance(a)} PDF hecho de ${h.hechos} de ${h.de}.`)
    } catch (e) { if (vivo.current) setFallo(`Emitidas, pero un PDF ha fallado: ${msg(e)}. Pulsa «Hacer los PDF que faltan».`) }
    finally { if (vivo.current) { setOcupado(false); setAvance(null); setVuelta((v) => v + 1) } }
  }, [hacerPdfs])

  // Mientras la base emite (o comprueba), se mira cada 2 segundos por dónde va; al acabar, se hacen los PDF.
  const enMarcha = trabajo?.estado === 'comprobando' || trabajo?.estado === 'emitiendo'
  useEffect(() => {
    if (!enMarcha) return
    const t = setInterval(() => {
      leerAvanceEmision(p.empresa.id, p.mes).then((a) => {
        if (!vivo.current) return
        setTrabajo(a)
        if (a.estado === 'hecho' && !acabando.current) { acabando.current = true; void alAcabar(a) }
        if (a.estado === 'fallo') { setFallo(a.texto ?? 'Se ha parado.'); setVuelta((v) => v + 1) }
      }, (e: unknown) => { if (vivo.current) setFallo(`No he podido leer por dónde va: ${msg(e)}. Sigue emitiendo en la base; vuelve a abrir esta pantalla.`) })
    }, CADA_MS)
    return () => clearInterval(t)
  }, [enMarcha, p.empresa.id, p.mes, alAcabar])

  // Hasta noviembre, una factura por cliente: el que ya la tiene no sale. A32 · Desde diciembre, la revisión y Contasimple ya
  // llegan sin lo facturado, y un cliente ya facturado que paga algo más lleva otra factura.
  const ya = useMemo(() => new Set(sinCegid ? [] : (emitidas ?? []).filter((e) => e.serie === p.serie).map((e) => e.cliente)), [emitidas, p.serie, sinCegid])
  const ya3 = useMemo(() => new Set(sinCegid ? [] : (emitidas ?? []).filter((e) => e.serie === '3').map((e) => e.cliente)), [emitidas, sinCegid])
  const lote = useMemo(() => {
    const l = loteAEmitir(p.revision.facturas)
    const facturas = l.facturas.filter((f) => !ya.has(f.cliente))
    return { ...l, facturas, totalCent: facturas.reduce((s, f) => s + f.total_cent, 0) }
  }, [p.revision, ya])
  const contasimple = useMemo(() => (csMes?.facturas ?? []).filter((f) => !ya3.has(f.cliente)), [csMes, ya3])
  const cent3 = contasimple.reduce((t, f) => t + f.total_cent, 0)
  // R23g · La comprobación en seco del lote, al abrir (y cada vez que cambia algo): lo que falla sale en una lista, cada factura
  // con qué le pasa en palabras y un enlace a donde se arregla. Mientras haya algo, «Emitir» no se puede pulsar (Julio, 30/11).
  // La facturación del mes sale de una vez: no hay «emitir solo las que están bien» (Julio, 27/11).
  const listo = !!n && !!m && (sinCegid || !!vb) && !!cs && lote.facturas.length > 0 && trabajo?.estado !== 'comprobando' && trabajo?.estado !== 'emitiendo'
  useEffect(() => {
    if (!listo) return
    let sigue = true
    const facturas = paraPedir(lote.facturas, p.revision.facturas, elegidas).map((x, i) => ({ ...lote.facturas[i], pdf: x.pdf }))
    comprobarQbo(p.empresa.id, p.mes, p.serie, facturas, lote.fuera, p.quien, elegidas).then(async (c) => {
      const codigos = c.fallos.map((f) => f.cliente)
      const fichas = new Map<number, string>()
      if (codigos.length) {
        const { data } = await tabla('conta_cobro_cliente').select('party_id, codigo_cliente').eq('company_id', p.empresa.id).in('codigo_cliente', codigos)
        for (const x of (data ?? []) as { party_id: string; codigo_cliente: number }[]) fichas.set(Number(x.codigo_cliente), String(x.party_id))
      }
      const deFicha = (t: string) => /ficha|NIF|dirección/i.test(t)
      const lista = c.fallos.map((f) => ({ cliente: f.cliente, nombre: lote.facturas.find((x) => x.cliente === f.cliente)?.nombre ?? `Cliente ${f.cliente}`, porque: f.porque,
        ficha: deFicha(f.porque) && fichas.has(f.cliente) ? `${rutaClienteGestoria(fichas.get(f.cliente)!, p.empresa.id)}&pestana=contacto` : null }))
      if (!c.ok && !c.fallos.length) lista.push({ cliente: null as unknown as number, nombre: 'El lote entero', porque: c.lote ?? c.frase, ficha: null })
      if (sigue) setComprobado({ de: [lote, elegidas], lista })
    }, (e: unknown) => { if (sigue) setComprobado({ de: [lote, elegidas], lista: [{ cliente: null, nombre: 'La comprobación', porque: `No se ha podido comprobar: ${msg(e)}`, ficha: null }] }) })
    return () => { sigue = false }
  }, [listo, lote, p.revision.facturas, elegidas, p.empresa.id, p.mes, p.serie, p.quien])
  // Lo comprobado vale solo para este lote y estas 521: si cambian, se vuelve a comprobar (y mientras, «Comprobando…»).
  const incidencias = listo && comprobado && comprobado.de[0] === lote && comprobado.de[1] === elegidas ? comprobado.lista : null

  if (error) return <section className="r23-emitir" style={{ maxWidth: 900, margin: '24px auto', padding: '0 20px' }}>
    <p className="cxt-ambar" role="alert">No se puede emitir: {error}</p>
    <button type="button" className="cx-boton-sec" onClick={p.alVolver}>Volver a «Facturar el mes»</button></section>
  if (!n || !m || !emitidas || vb === undefined || !cs || !csMes || !trabajo || !rel) return <p style={{ padding: 24 }} role="status">Leyendo cómo está el mes…</p>

  const numeracion = lote.facturas.length ? puedeEmitir(n, p.serie) : { puede: true, porque: null }
  const numeracion3 = contasimple.length ? puedeEmitir(n, '3') : { puede: true, porque: null }
  const rango = tramo(n, p.serie, lote.facturas.length)
  const rango3 = tramo(n, '3', contasimple.length)
  const total = lote.facturas.length + contasimple.length
  // A20a · La fecha de las facturas del mes: el último día del mes (o hoy, si aún no ha acabado), como la pone la base.
  const fecha = fechaDeEmision(p.mes, hoyEnMadrid())
  // R23d · La 521 de los suplidos de cada factura: la que se sabe, la que se elija o una nueva.
  const cuenta521 = new Map<number, CuentaDeSuplido>(lote.facturas.filter((f) => f.suplidos.length)
    .map((f) => [f.cliente, cuentaDeSuplido(cs.porCliente.get(f.cliente) ?? [], f.suplidos.reduce((t, x) => t + x.cent, 0))]))
  const sinElegir = lote.facturas.find((f) => cuenta521.get(f.cliente)?.tipo === 'elegir' && !elegidas.has(f.cliente))
  const faltanRevisar = p.sinRevisar?.faltan ?? 0
  const bloqueo = faltanRevisar > 0 ? `${faltanRevisar === 1 ? 'Falta 1 factura' : `Faltan ${faltanRevisar} facturas`} por revisar de las ${p.sinRevisar!.de}: revísalas en «Revisar las facturas» («Sin revisar»). Hasta que estén todas, no se emite.`
    : !numeracion.puede ? numeracion.porque : !numeracion3.puede ? numeracion3.porque
    : !rel.cuadra ? `Los cobros y las facturas del mes no cuadran (${lineaCuadre(rel)}): míralo en «Cobros y facturas del mes». Hasta que la diferencia sea 0,00 €, no se emite.`
    : !sinCegid && lote.facturas.length > 0 && !vb ? 'Falta el visto bueno de QBO: dalo en «Revisar las facturas» («Todo correcto: QBO da el visto bueno»).'
    : sinElegir ? `${sinElegir.nombre} tiene más de una cuenta de suplidos (521) y ninguna cuadra con su saldo: elige a cuál va su suplido, abajo en «Lo que se emite».`
    : lote.facturas.length > 0 && incidencias === null ? 'Comprobando las facturas antes de emitir…'
    : incidencias && incidencias.length > 0 ? `${incidencias.length === 1 ? 'Hay 1 factura' : `Hay ${incidencias.length} facturas`} con algo que arreglar (arriba, cada una con dónde se arregla). La facturación del mes sale de una vez: hasta que no quede ninguna, no se emite.` : null
  const series = [{ serie: p.serie, nombre: nombreSerie(p.serie), facturas: lote.facturas.length, cent: lote.totalCent }, { serie: '3', nombre: nombreSerie('3'), facturas: contasimple.length, cent: cent3 }]
  const nombre = (cli: number) => lote.facturas.find((f) => f.cliente === cli)?.nombre ?? String(cli)
  // Cada factura de la serie 1 con lo que pinta su PDF: la base lo comprueba contra sus líneas y lo guarda con ella.
  const conPdf = () => paraPedir(lote.facturas, p.revision.facturas, elegidas).map((x, i) => ({ ...lote.facturas[i], pdf: x.pdf }))

  async function retirarSiFalta(): Promise<string | null> {
    if (sinCegid || (m!.retiradaAt && m!.quedanEnCegid === 0)) return null
    setAvance(`Retirando de Cegid lo mandado de ${nombreMes(p.mes)} y comprobando que no queda nada…`)
    return await retirarDeCegid(p.empresa.id, p.mes)
  }
  /** El lote de la serie 1 entero, en seco: null si se puede emitir; si no, qué falla y de quién. (Contasimple lo comprueba la base al empezar.) */
  async function comprobarTodo(): Promise<string | null> {
    if (!lote.facturas.length) return null
    const c = await comprobarQbo(p.empresa.id, p.mes, p.serie, conPdf(), lote.fuera, p.quien, elegidas)
    return c.ok ? null : c.fallos.length ? c.fallos.map((x) => `${nombre(x.cliente)}: ${x.porque}`).join(' · ') : c.lote ?? c.frase
  }

  /** «Emitir N facturas»: lee Cegid ahora, comprueba en seco y pregunta. */
  /** F27 · Lee ERP10 antes de emitir: true si se ha podido; si no, el aviso rojo y no se emite. */
  async function leerErp10(deSeries: string[]): Promise<boolean> {
    setErp10Fallo(null)
    try {
      setErp10(await leerErp10AntesDeEmitir({ accountId: p.accountId, companyId: p.empresa.id, series: deSeries, ejercicio: anioNum, quien: p.quien }, setAvance))
      return true
    } catch (e) { setErp10(null); setErp10Fallo(fraseNoLeido(msg(e))); return false }
  }
  async function preparar() {
    setOcupado(true); setHecho(null); setFallo(null); setConfirmar(null)
    try {
      if (!(await leerErp10(series.filter((s) => s.facturas > 0).map((s) => s.serie)))) return
      const n2 = await leerNumeracionSumied(p.empresa.id, anioNum)
      setN(n2)
      for (const s of series.filter((x) => x.facturas > 0)) {
        const k = puedeEmitir(n2, s.serie)
        if (!k.puede) { setFallo(`${nadaHecho}: ${k.porque}`); return }
      }
      setAvance(sinCegid ? 'Comprobando todas las facturas antes de emitir…' : 'Comprobando todas las facturas antes de tocar Cegid…')
      const mal = await comprobarTodo()
      if (mal) { setFallo(`${nadaHecho}: ${mal}`); return }
      // A32 · Desde diciembre de 2026, con la fecha de su cobro: la base dice cuáles no pueden llevarla y por qué.
      if (sinCegid) {
        setAvance('Mirando la fecha de cada factura…')
        const fechas = await leerFechasDelLote(p.empresa.id, p.mes, lote.facturas, contasimple.length > 0)
        setConfirmar({ frase: fraseConfirmar(n2, series, undefined, fechas) })
      } else setConfirmar({ frase: fraseConfirmar(n2, series, fecha) })
    } catch (e) { setFallo(msg(e)) } finally { setOcupado(false); setAvance(null) }
  }
  /** Con el sí: retira de Cegid si falta y pide a la base que emita, en segundo plano. */
  async function emitirTodo() {
    setOcupado(true); setHecho(null); setFallo(null); setConfirmar(null)
    try {
      const retirado = await retirarSiFalta()
      if (retirado) setHecho(retirado)
      setAvance('Pidiendo que se emitan…')
      acabando.current = false
      setTrabajo(await pedirEmision(p.empresa.id, p.mes, { facturas: paraPedir(lote.facturas, p.revision.facturas, elegidas), fuera: fueraParaPedir(lote.fuera) },
        contasimple.length > 0, p.quien))
    } catch (e) { setFallo(msg(e)); setVuelta((v) => v + 1) } finally { setOcupado(false); setAvance(null) }
  }
  async function seguir() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      if (!(await leerErp10(trabajo!.series.filter((s) => s.hechas < s.n).map((s) => s.serie)))) return
      acabando.current = false
      setTrabajo(await seguirEmision(p.empresa.id, p.mes))
    } catch (e) { setFallo(msg(e)) } finally { setOcupado(false); setAvance(null) }
  }
  async function volver() {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho(await volverAMandarCegid(p.empresa.id, p.mes)) } catch (e) { setFallo(msg(e)) }
    finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  async function pdfsQueFaltan() {
    setOcupado(true); setHecho(null); setFallo(null)
    try { const h = await hacerPdfs(); setHecho(`PDF hecho de ${h.hechos} de ${h.de} facturas que no lo tenían.`) }
    catch (e) { setFallo(msg(e)) } finally { setOcupado(false); setAvance(null); setVuelta((v) => v + 1) }
  }

  const deEsta = emitidas.filter((e) => e.serie === p.serie || e.serie === '3')
    .sort((a, b) => a.serie.localeCompare(b.serie) || String(a.numero).localeCompare(String(b.numero), 'es', { numeric: true }))
  const sinPdf = deEsta.filter((e) => !e.conPdf).length
  const pct = trabajo.estado !== 'nada' ? porcentaje(trabajo) : 0
  const seVe = enMarcha || (trabajo.estado === 'fallo' && trabajo.hechas < trabajo.n)
  return (
    <section className="r23-emitir" aria-label="Emitir las facturas" style={{ maxWidth: 980, margin: '24px auto', padding: '0 20px' }} data-prueba="emitir-qbo">
      <button type="button" className="cx-boton-sec" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button>
      <h1 style={{ margin: '12px 0 4px', fontSize: 28 }}>Emitir las facturas de {nombreMes(p.mes)}</h1>
      <p style={{ margin: 0, color: '#475569' }}>{p.empresa.nombre} · las emite Sumied, con la numeración que lleva QBO en Cegid.</p>
      {/* F27 · De dónde sale la numeración: ERP10, leído justo antes de emitir (lo hecho fuera, traído). */}
      {erp10 && <p style={{ margin: '2px 0 0', color: '#475569' }} data-prueba="erp10-leido">{lineaErp10Leido(erp10)}</p>}
      {erp10 && erp10.sinContabilizar && <p className="cxt-ambar" role="note" style={{ margin: '4px 0 0' }} data-prueba="erp10-sin-contabilizar">{avisoSinContabilizar(erp10.sinContabilizar)}</p>}
      {erp10 && erp10.noSe.length > 0 && <p className="cxt-ambar" role="note" style={{ margin: '4px 0 0' }} data-prueba="erp10-no-se-trae">No se ha podido traer de ERP10: {erp10.noSe.join(' ')}</p>}
      {erp10Fallo && (
        <p role="alert" data-prueba="erp10-fallo" title={erp10Fallo}
          style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 0', padding: '8px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <AlertTriangle aria-hidden="true" size={16} style={{ flex: 'none' }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{erp10Fallo}</span>
        </p>
      )}

      {(total > 0 || seVe) && (
        <div className="cx-tarjeta" style={{ marginTop: 16, padding: 18 }}>
          <p className="cxt-ambar" style={{ margin: '0 0 10px', fontWeight: 600 }} data-prueba="aviso-sin-vuelta">
            {sinCegid
              ? `Aquí sale solo lo nuevo de ${nombreMes(p.mes)}: lo ya emitido no se vuelve a revisar ni a emitir. Lo que se cobre o se resuelva después, se emite otra vez desde aquí.`
              : `Al emitir, las facturas de ${nombreMes(p.mes)} las hace Sumied y ya no se pueden volver a mandar a Cegid.`}
          </p>
          {lote.facturas.length > 0 && (
            <p style={{ margin: '0 0 4px', fontSize: 17 }} data-prueba="resumen-emitir">
              <strong>{lote.facturas.length} {lote.facturas.length === 1 ? 'factura' : 'facturas'} · {euros(lote.totalCent)}</strong>{rango ? ` · ${mayuscula(rango)}` : ''}
            </p>
          )}
          {contasimple.length > 0 && (
            <p style={{ margin: '0 0 4px', fontSize: 17 }} data-prueba="resumen-contasimple">
              <strong>Contasimple: {contasimple.length} {contasimple.length === 1 ? 'factura' : 'facturas'} · {euros(cent3)}</strong>{rango3 ? ` · ${mayuscula(rango3)}` : ''}
            </p>
          )}
          {/* A20a · La fecha que llevan: la del último día del mes, la misma en la factura, su asiento y su PDF. A32 · Desde diciembre de
              2026, la de su cobro. */}
          {total > 0 && !seVe && (
            <p style={{ margin: '4px 0 0', color: '#475569' }} data-prueba="fecha-emitir">
              {sinCegid ? TEXTO_FECHA_DEL_COBRO : `Se emiten con fecha ${fechaEnPalabras(fecha)}${fecha !== hoyEnMadrid() ? `, el último día de ${nombreMes(p.mes)}` : ''}.`}
            </p>
          )}
          {incidencias && incidencias.length > 0 && !seVe && (
            <div role="region" aria-label="Antes de emitir, arregla esto" data-prueba="incidencias" style={{ margin: '10px 0 0', padding: 14, borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa' }}>
              <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Antes de emitir, arregla esto · {incidencias.length}</p>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {incidencias.map((x, i) => (
                  <li key={`${x.cliente ?? 'lote'}-${i}`} data-prueba="incidencia" style={{ marginBottom: 6 }}>
                    <strong>{x.nombre}</strong>: {x.porque}
                    {x.ficha ? <> · <a href={x.ficha}>Abrir su ficha</a></> : x.cliente != null ? <> · {/ficha|NIF|dirección/i.test(x.porque) ? 'se arregla en su ficha de cliente' : 'se arregla en «Revisar las facturas»'}</> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {total > 0 && !seVe && !confirmar && (
            <button type="button" className="cx-boton cx-boton-grande" style={{ fontSize: 18, padding: '12px 22px', marginTop: 10 }} disabled={ocupado || !!bloqueo}
              onClick={() => { void preparar() }} data-prueba="emitir-todo">
              {textoEmitirLoNuevo(total, lote.totalCent + cent3)}
            </button>
          )}
          {confirmar && (
            <div role="alertdialog" aria-label="Confirmar la emisión" data-prueba="confirmar-emitir"
              style={{ marginTop: 12, padding: 16, borderRadius: 10, background: '#f2f7f6', border: '1px solid #dce6e5' }}>
              <p style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 600 }} data-prueba="frase-confirmar">{confirmar.frase}</p>
              <p style={{ margin: '0 0 12px', color: '#475569', fontSize: 14 }}>
                {sinCegid || (m.retiradaAt && m.quedanEnCegid === 0) ? '' : `Primero se retira de Cegid lo mandado de ${nombreMes(p.mes)}. `}
                Se emiten en segundo plano: puedes cerrar esta pantalla y, al volver, verás por dónde van.
                Emitir no manda nada al cliente: el correo con el PDF es otro paso.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void emitirTodo() }}>Sí, emitir</button>
                <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setConfirmar(null)}>No, todavía no</button>
              </div>
            </div>
          )}
          {seVe && (
            <div style={{ marginTop: 12 }} data-prueba="avance-emitir">
              <div role="progressbar" aria-label="Emitiendo las facturas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                style={{ height: 12, borderRadius: 6, background: '#dce6e5', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: trabajo.estado === 'fallo' ? '#b45309' : '#0e6f6b', transition: 'width .4s' }} />
              </div>
              <p style={{ margin: '8px 0 0' }} role="status" data-prueba="linea-avance">{lineaDeAvance(trabajo)}</p>
              {trabajo.estado === 'fallo' && (
                <button type="button" className="cx-boton" style={{ marginTop: 10 }} disabled={ocupado} onClick={() => { void seguir() }} data-prueba="seguir-emitiendo">
                  Seguir emitiendo ({trabajo.n - trabajo.hechas} que faltan)
                </button>
              )}
            </div>
          )}
          {bloqueo && <p className="cxt-ambar" role="note" style={{ margin: '10px 0 0' }} data-prueba="bloqueo-emitir">{bloqueo}</p>}
        </div>
      )}
      {pdfs && pdfs.de > 0 && pdfs.hechos < pdfs.de && (
        <div style={{ marginTop: 10 }} data-prueba="avance-pdf">
          <div role="progressbar" aria-label="Haciendo los PDF" aria-valuemin={0} aria-valuemax={pdfs.de} aria-valuenow={pdfs.hechos}
            style={{ height: 8, borderRadius: 4, background: '#dce6e5', overflow: 'hidden' }}>
            <div style={{ width: `${Math.round((pdfs.hechos / pdfs.de) * 100)}%`, height: '100%', background: '#0e6f6b' }} />
          </div>
        </div>
      )}
      {avance && <p role="status" style={{ marginTop: 10 }}>{avance}</p>}
      {hecho && <p role="status" className="cxt-verde" style={{ marginTop: 10 }} data-prueba="emitir-hecho">{hecho}</p>}
      {fallo && <p role="alert" className="cxt-ambar" style={{ marginTop: 10 }} data-prueba="emitir-fallo">{fallo}</p>}

      {lote.facturas.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Lo que se emite · serie {p.serie} · {lote.facturas.length}</h2>
          <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 13 }}>Cada línea, como sale en la factura y en su PDF: las mismas que en la revisión de QBO.</p>
          <table className="cxl-tabla" aria-label="Lo que se emite">
            <thead><tr><th>Cliente</th><th>Línea</th><th className="cxl-der">Base</th><th className="cxl-der">IVA</th></tr></thead>
            <tbody>{lote.facturas.flatMap((f) => [
              ...f.lineas.map((l, i) => (
                <tr key={`${f.cliente}-${i}`}><td>{i === 0 ? f.nombre : ''}</td><td>{l.concepto}</td><td className="cxl-der">{euros(l.base_cent)}</td><td className="cxl-der">{euros(l.iva_cent)}</td></tr>)),
              ...f.suplidos.map((x, i) => (
                <tr key={`${f.cliente}-s${i}`} data-prueba="linea-suplido"><td></td>
                  <td><strong>Suplidos</strong> · {x.frase}<br /><span style={{ color: '#64748b', fontSize: 13 }}>{euros(x.cent)} sin IVA y fuera de la base · <CuentaSuplido
                    c={cuenta521.get(f.cliente)!} siguiente={cs.siguiente} nombre={f.nombre} elegida={elegidas.get(f.cliente) ?? ''}
                    alElegir={(id) => setElegidas((mm) => { const nn = new Map(mm); if (id) nn.set(f.cliente, id); else nn.delete(f.cliente); return nn })} /></span></td>
                  <td className="cxl-der">—</td><td className="cxl-der">sin IVA</td></tr>)),
            ])}</tbody>
          </table>
        </div>
      )}
      {contasimple.length > 0 && (
        <div style={{ marginTop: 20 }} data-prueba="tabla-contasimple">
          <h2 style={{ fontSize: 18 }}>Contasimple · serie 3 · {contasimple.length}</h2>
          <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 13 }}>
            Los cobros de Contasimple de GoCardless de {nombreMes(p.mes)}, en la serie 3, como los facturaba Cegid. Míralos antes de emitir{sinCegid ? '.' : ': al pulsar «Sí, emitir», QBO les da su visto bueno.'}
          </p>
          <table className="cxl-tabla" aria-label="Contasimple que se emite">
            <thead><tr><th>Cliente</th><th>Línea</th><th className="cxl-der">Base</th><th className="cxl-der">IVA</th></tr></thead>
            <tbody>{contasimple.flatMap((f) => f.lineas.map((l, i) => (
              <tr key={`cs-${f.cliente}-${i}`}><td>{i === 0 ? f.nombre : ''}</td><td>{l.concepto}</td><td className="cxl-der">{euros(l.base_cent)}</td><td className="cxl-der">{euros(l.iva_cent)}</td></tr>)))}</tbody>
          </table>
        </div>
      )}
      {/* R23n · Las simplificadas (serie S, sin destinatario): aparte, con su número previsto, su cobro y su nota interna. */}
      <SimplificadasQbo empresaId={p.empresa.id} accountId={p.accountId} mes={p.mes} emisor={p.emisor} quien={p.quien} encendido={n.encendido} />
      {total === 0 && !seVe && <p style={{ marginTop: 16 }} data-prueba="nada-que-emitir">No queda nada por emitir de {nombreMes(p.mes)}.</p>}

      {m.puedeVolver && !seVe && (
        <p style={{ marginTop: 12 }}>
          <button type="button" className="cx-enlace" disabled={ocupado} onClick={() => { void volver() }} data-prueba="volver-a-cegid">Volver a mandar a Cegid</button>
          <span style={{ color: '#64748b', fontSize: 13 }}> · manda a Cegid exactamente las {m.retiradas} líneas que se retiraron, mientras Sumied no haya emitido nada del mes.</span>
        </p>
      )}

      {(lote.fuera.length > 0 || csMes.fuera.length > 0) && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Fuera de esta emisión · {lote.fuera.length + csMes.fuera.length}</h2>
          <table className="cxl-tabla" aria-label="Facturas que quedan fuera">
            <thead><tr><th>Cliente</th><th className="cxl-der">Importe</th><th>Por qué</th></tr></thead>
            <tbody>
              {lote.fuera.map((f) => <tr key={f.cliente}><td>{f.nombre}</td><td className="cxl-der">{euros(f.total_cent)}</td><td>{f.porque}</td></tr>)}
              {csMes.fuera.map((f) => <tr key={f.gc_id}><td>{f.nombre} · Contasimple</td><td className="cxl-der">{euros(f.total_cent)}</td><td>{f.porque}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
      {deEsta.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Emitidas · {deEsta.length}</h2>
          {sinPdf > 0 && !enMarcha && <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void pdfsQueFaltan() }}>Hacer los {sinPdf} PDF que faltan</button>}
          <table className="cxl-tabla" aria-label="Facturas emitidas">
            <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th className="cxl-der">Total</th><th>PDF</th></tr></thead>
            <tbody>{deEsta.map((e) => {
              const f = p.revision.facturas.find((x) => x.cliente.codigo === e.cliente)
              const c = csMes.facturas.find((x) => x.cliente === e.cliente)
              return <tr key={e.invoiceId}><td>{e.numero}{e.prueba ? ' (prueba)' : ''}</td><td>{e.fecha ? `${e.fecha.slice(8, 10)}/${e.fecha.slice(5, 7)}/${e.fecha.slice(0, 4)}` : '—'}</td>
                <td>{(e.serie === '3' ? c?.nombre : f?.cliente.nombre) ?? e.cliente}</td><td className="cxl-der">{euros(e.totalCent)}</td><td>{e.conPdf ? 'Sí' : 'Falta'}</td></tr>
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** R23d · A qué 521 va el suplido: la que se sabe (y por qué), una nueva, o un desplegable con los saldos. */
function CuentaSuplido(p: { c: CuentaDeSuplido; siguiente: string | null; nombre: string; elegida: string; alElegir: (id: string) => void }) {
  if (p.c.tipo === 'esta') return <span data-prueba="cuenta-suplido">a la {p.c.cuenta.code} «{p.c.cuenta.name}» ({p.c.porque})</span>
  if (p.c.tipo === 'abrir') return <span data-prueba="cuenta-suplido">a una cuenta nueva{p.siguiente ? `, la ${p.siguiente}` : ''} «Suplidos {p.nombre}» (no tiene ninguna 521)</span>
  return (
    <label data-prueba="cuenta-suplido">a la cuenta{' '}
      <select value={p.elegida} onChange={(e) => p.alElegir(e.target.value)} aria-label={`Cuenta de los suplidos de ${p.nombre}`}>
        <option value="">Elige la 521…</option>
        {p.c.cuentas.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} · saldo {euros(x.saldo_cent)}</option>)}
      </select>
    </label>
  )
}
