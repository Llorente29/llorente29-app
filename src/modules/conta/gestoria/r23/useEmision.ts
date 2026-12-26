// src/modules/conta/gestoria/r23/useEmision.ts
//
// F3b-2 · Lo que hace «Emitir las facturas», sin pintar nada: leer cómo está el mes, comprobar el lote en seco, leer ERP10 antes de
// emitir, preguntar, pedir la emisión a la base, mirar por dónde va y hacer los PDF. Antes vivía dentro de EmitirQbo.tsx; se saca
// aquí, tal cual, para que lo usen las dos pantallas que emiten: «Emitir las facturas» de siempre (EmitirQbo, hasta noviembre) y el
// paso 3 «Revisar y emitir» de Facturar el mes en 3 pasos (f3/RevisarYEmitir, desde diciembre). Una sola manera de emitir.
// Lo que dice cada regla (R23d, R23g, R23u, A20a, A32, F27, respuesta 6) está explicado en la cabecera de EmitirQbo.tsx.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Revision } from '@/modules/conta/gestoria/r22/borradores'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { cuentaDeSuplido, loteAEmitir, type CuentaDeSuplido } from './emitir'
import { puedeEmitir, type NumeracionSumied } from './numeracion'
import { anioDeNumeracion, datosDeEmitida, fechaDeEmision, fraseConfirmar, fueraParaPedir, lineaDeAvance, mesSinCegid, nombreSerie, paraPedir, porcentaje, type AvanceEmision } from './lote'
import { leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import { leerVistoBueno } from '@/modules/conta/gestoria/r21/datos'
import type { VistoBueno } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { retirarDeCegid, volverAMandarCegid } from '@/modules/conta/services/cegidService'
import { leerErp10AntesDeEmitir } from '@/modules/conta/services/antesDeEmitirService'
import { fraseNoLeido, type LeidoAntesDeEmitir } from '@/modules/conta/erp10/antesDeEmitir'
import { comprobarQbo, guardarPdfQbo, leerAvanceEmision, leerContasimple, leerFechasDelLote, leerCuentasSuplido, leerEmitidasGuardadas, leerEmitidasQbo, leerMesQbo, pedirEmision, seguirEmision,
  type ContasimpleMes, type CuentasSuplido, type EmitidaQbo, type MesQbo } from '@/modules/conta/services/emitirQboService'
import { leerRelacion } from '@/modules/conta/services/relacionService'
import { tabla } from '@/modules/conta/services/bd'
import { rutaClienteGestoria } from '@/config/navegacion'
import { lineaCuadre, type Relacion } from './relacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const CADA_MS = 2000

export interface EntradaEmision {
  empresa: { id: string; nombre: string }
  accountId: string
  mes: string
  serie: string
  revision: Revision
  emisor: DatosFacturaQbo['emisor']
  quien: string | null
  /** R23u · Las facturas del mes que faltan por revisar (las de todas las series) y cuántas son: con alguna, no se emite. */
  sinRevisar?: { faltan: number; de: number } | null
}

/** Una factura que no se puede emitir, con qué le pasa y dónde se arregla. */
export interface IncidenciaEmision { cliente: number | null; nombre: string; porque: string; ficha: string | null }

export function useEmision(p: EntradaEmision) {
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
  const [comprobado, setComprobado] = useState<{ de: unknown[]; lista: IncidenciaEmision[] } | null>(null)
  const [trabajo, setTrabajo] = useState<AvanceEmision | null>(null)
  const [pdfs, setPdfs] = useState<{ hechos: number; de: number } | null>(null)
  const vivo = useRef(true)
  // Los PDF de un trabajo acabado se hacen una sola vez, aunque dos lecturas lleguen a la vez.
  const acabando = useRef(false)
  // NUM4 (Julio, 16/12) · Los cobros que esta pantalla acaba de emitir. La revisión que llega de fuera no se vuelve a leer hasta
  // salir, así que sin esto sus facturas seguían en «Facturas que se van a emitir» y la comprobación en seco las daba en rojo
  // («Algún cobro … ya tiene factura») con todo bien emitido. Lo ya facturado sale de la lista, sin aviso.
  const [cobrosEmitidos, setCobrosEmitidos] = useState<ReadonlySet<string>>(new Set())
  const cobrosDelLote = useRef<readonly string[]>([])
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
    finally {
      if (vivo.current) {
        const emitidos = cobrosDelLote.current
        setCobrosEmitidos((antes) => new Set([...antes, ...emitidos]))
        setOcupado(false); setAvance(null); setVuelta((v) => v + 1)
      }
    }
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
    const l = loteAEmitir(p.revision.facturas, p.revision.noCuadran)
    const yaEmitida = (f: { cobros: readonly string[] }) => f.cobros.length > 0 && f.cobros.every((c) => cobrosEmitidos.has(c))
    const facturas = l.facturas.filter((f) => !ya.has(f.cliente) && !yaEmitida(f))
    return { ...l, facturas, totalCent: facturas.reduce((s, f) => s + f.total_cent, 0) }
  }, [p.revision, ya, cobrosEmitidos])
  useEffect(() => { cobrosDelLote.current = lote.facturas.flatMap((f) => f.cobros) }, [lote])
  const contasimple = useMemo(() => (csMes?.facturas ?? []).filter((f) => !ya3.has(f.cliente)), [csMes, ya3])
  const cent3 = contasimple.reduce((t, f) => t + f.total_cent, 0)
  // R23g · La comprobación en seco del lote, al abrir (y cada vez que cambia algo): lo que falla sale en una lista, cada factura
  // con qué le pasa en palabras y un enlace a donde se arregla. Mientras haya algo, «Emitir» no se puede pulsar (Julio, 30/11).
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
      const lista: IncidenciaEmision[] = c.fallos.map((f) => ({ cliente: f.cliente, nombre: lote.facturas.find((x) => x.cliente === f.cliente)?.nombre ?? `Cliente ${f.cliente}`, porque: f.porque,
        ficha: deFicha(f.porque) && fichas.has(f.cliente) ? `${rutaClienteGestoria(fichas.get(f.cliente)!, p.empresa.id)}&pestana=contacto` : null }))
      if (!c.ok && !c.fallos.length) lista.push({ cliente: null, nombre: 'El lote entero', porque: c.lote ?? c.frase, ficha: null })
      if (sigue) setComprobado({ de: [lote, elegidas], lista })
    }, (e: unknown) => { if (sigue) setComprobado({ de: [lote, elegidas], lista: [{ cliente: null, nombre: 'La comprobación', porque: `No se ha podido comprobar: ${msg(e)}`, ficha: null }] }) })
    return () => { sigue = false }
  }, [listo, lote, p.revision.facturas, elegidas, p.empresa.id, p.mes, p.serie, p.quien])
  // Lo comprobado vale solo para este lote y estas 521: si cambian, se vuelve a comprobar (y mientras, «Comprobando…»).
  const incidencias = listo && comprobado && comprobado.de[0] === lote && comprobado.de[1] === elegidas ? comprobado.lista : null

  const leido = !!n && !!m && !!emitidas && vb !== undefined && !!cs && !!csMes && !!trabajo && !!rel
  const numeracion = n && lote.facturas.length ? puedeEmitir(n, p.serie) : { puede: true, porque: null }
  const numeracion3 = n && contasimple.length ? puedeEmitir(n, '3') : { puede: true, porque: null }
  const total = lote.facturas.length + contasimple.length
  // A20a · La fecha de las facturas del mes: el último día del mes (o hoy, si aún no ha acabado), como la pone la base.
  const fecha = fechaDeEmision(p.mes, hoyEnMadrid())
  // R23d · La 521 de los suplidos de cada factura: la que se sabe, la que se elija o una nueva.
  const cuenta521 = new Map<number, CuentaDeSuplido>(cs ? lote.facturas.filter((f) => f.suplidos.length)
    .map((f) => [f.cliente, cuentaDeSuplido(cs.porCliente.get(f.cliente) ?? [], f.suplidos.reduce((t, x) => t + x.cent, 0))]) : [])
  const sinElegir = lote.facturas.find((f) => cuenta521.get(f.cliente)?.tipo === 'elegir' && !elegidas.has(f.cliente))
  const faltanRevisar = p.sinRevisar?.faltan ?? 0
  const bloqueo = !leido ? null : faltanRevisar > 0 ? `${faltanRevisar === 1 ? 'Falta 1 factura' : `Faltan ${faltanRevisar} facturas`} por revisar de las ${p.sinRevisar!.de}: revísalas en «Revisar las facturas» («Sin revisar»). Hasta que estén todas, no se emite.`
    : !numeracion.puede ? numeracion.porque : !numeracion3.puede ? numeracion3.porque
    : !rel!.cuadra ? `Los cobros y las facturas del mes no cuadran (${lineaCuadre(rel!)}): míralo en «Cobros y facturas del mes». Hasta que la diferencia sea 0,00 €, no se emite.`
    : !sinCegid && lote.facturas.length > 0 && !vb ? 'Falta el visto bueno de QBO: dalo en «Revisar las facturas» («Todo correcto: QBO da el visto bueno»).'
    : sinElegir ? `${sinElegir.nombre} tiene más de una cuenta de suplidos (521) y ninguna cuadra con su saldo: elige a cuál va su suplido, abajo en «Lo que se emite».`
    : lote.facturas.length > 0 && incidencias === null ? 'Comprobando las facturas antes de emitir…'
    : incidencias && incidencias.length > 0 ? `${incidencias.length === 1 ? 'Hay 1 factura' : `Hay ${incidencias.length} facturas`} con algo que arreglar (cada una con dónde se arregla). La facturación del mes sale de una vez: hasta que no quede ninguna, no se emite.` : null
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
  /** F27 · Lee ERP10 antes de emitir: true si se ha podido; si no, el aviso rojo y no se emite. */
  async function leerErp10(deSeries: string[]): Promise<boolean> {
    setErp10Fallo(null)
    try {
      setErp10(await leerErp10AntesDeEmitir({ accountId: p.accountId, companyId: p.empresa.id, series: deSeries, ejercicio: anioNum, quien: p.quien }, setAvance))
      return true
    } catch (e) { setErp10(null); setErp10Fallo(fraseNoLeido(msg(e))); return false }
  }
  /** «Emitir N facturas»: lee ERP10 ahora, comprueba en seco y pregunta. */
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

  const deEsta = (emitidas ?? []).filter((e) => e.serie === p.serie || e.serie === '3')
    .sort((a, b) => a.serie.localeCompare(b.serie) || String(a.numero).localeCompare(String(b.numero), 'es', { numeric: true }))
  const sinPdf = deEsta.filter((e) => !e.conPdf).length
  const pct = trabajo && trabajo.estado !== 'nada' ? porcentaje(trabajo) : 0
  const seVe = !!trabajo && (enMarcha || (trabajo.estado === 'fallo' && trabajo.hechas < trabajo.n))

  return {
    sinCegid, error, leido, n, m, emitidas, vb, cs, csMes, trabajo, rel, erp10, erp10Fallo, ocupado, avance, hecho, fallo, confirmar, pdfs,
    lote, contasimple, cent3, total, fecha, cuenta521, elegidas, incidencias, bloqueo, series, deEsta, sinPdf, pct, seVe, enMarcha,
    setElegidas, setConfirmar, preparar, emitirTodo, seguir, volver, pdfsQueFaltan,
    /** Vuelve a leer cómo está el mes (lo emitido, la numeración, el avance). */
    releer: () => setVuelta((v) => v + 1),
  }
}
export type Emision = ReturnType<typeof useEmision>
