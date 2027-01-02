// src/modules/conta/estimacion/Modelo130Page.tsx
//
// M130 (14/12) · Obligaciones › Modelos › «Modelo 130», fiel a la maqueta aprobada (autónomos, #130/1 a #130/4):
//   · Arriba: el año, la empresa, el trimestre (1T–4T, con ✓ los presentados), el tipo de declaración, la forma de pago y
//     el IBAN.
//   · En el centro, el formulario oficial de la AEAT casilla a casilla (I. estimación directa, II. agrícolas —no tiene—,
//     III. total liquidación) y la banda de abajo: DECLARADA con su fecha, justificante y CSV, o BORRADOR / REVISADA.
//     Cada casilla que sale de algo lleva su «de dónde sale» (panel con el desglose y un botón al libro).
//   · A la derecha: el estado (Borrador → Revisado → Presentado); el aviso del banco (cargos sin gasto y gastos por aprobar,
//     comisiones de GoCardless incluidas: avisa, no bloquea); lo que sale a ingresar con sus botones; si lo presentado ya no
//     cuadra con los libros, la tabla con lo presentado al lado de lo de hoy; la propuesta de bloquear los meses; y las
//     comprobaciones.
// El cálculo es modelo130.ts (un solo sitio); los libros, los mismos apuntes que «Libro de ingresos / gastos». Lo
// presentado se enseña como se guardó al presentarlo. Se presenta de dos maneras: lo manda Sumied (PresentarDirecto, si la
// conexión con Hacienda está abierta) o se baja el fichero oficial y se marca presentado a mano (fecha, justificante y CSV).

import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { BookOpen, ChevronLeft, ChevronRight, Download, FileText, Paperclip, RefreshCw, Save, Send, Trash2 } from 'lucide-react'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { validarIban } from '@/modules/conta/lib/iban'
import { useLeer } from '@/modules/conta/libros/contexto'
import { PresentarDirecto } from '@/modules/conta/impuestos/PresentarDirecto'
import {
  bajarDocumentoModelo, bloquearHasta, declaracionParaEnviar, desbloquearUltimo, deshacerPresentado, guardarPresentadoFuera, leerAjustes130, leerIbanEmpresa, leerRentaReferencia, leerBloqueadoHasta, leerContadorBanco, leerLibros130, leerModelos, marcarEstado, marcarPresentado, presentadosDe, subirDocumentoModelo,
  type ModeloGuardado,
} from '@/modules/conta/services/modelo130Service'
import { leerGrupos } from '@/modules/conta/services/estimacionService'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { amortizacionFichas } from './bienes'
import { eur, fechaEs, limitesTrimestre, type Trimestre } from './libro'
import {
  TEXTO_TIPO, bytesLatin1, calcular130, casillasAEuros, rendimientoAnterior130, diferencias, tipoDeclaracion, type Casilla, type Casillas, type FormaPago,
} from './modelo130'
import { faltaDomiciliar, faltanPresentados, pagoDelEnvio, plazoFraccionado, textoFaltan } from './envioFraccionado'
import { fallos130, generar130 } from './ficheroFraccionado'
import { ejercicioDeReferencia, exoneracion130, porcentaje130, type Porcentaje130 } from './pagoFraccionado130'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import { RegistrarPresentado130 } from './RegistrarPresentado130'
import { Panel } from './PanelesBanco'
import './estimacion.css'
import './banco.css'
import './modelo130.css'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

type Comp = ['ok' | 'av' | 'mal', string]

export default function Modelo130Page() {
  const e = useEstimacion('gastos')
  const navegar = useNavigate()
  const [q, setQ] = useSearchParams()
  const hoy = hoyEnMadrid()
  const ht = hoyTrimestre(hoy)
  const anio = Number(q.get('anio')) || ht.anio
  const t = (Math.min(4, Math.max(1, Number(q.get('t')) || ht.trimestre)) as Trimestre)
  const ir = (x: { anio?: number; t?: Trimestre }) => setQ({ anio: String(x.anio ?? anio), t: String(x.t ?? t) })
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [panel, setPanel] = useState<null | { que: 'casilla'; n: Casilla } | { que: 'presentar' } | { que: 'datos' } | { que: 'fuera' }>(null)
  const [forma, setForma] = useState<FormaPago>('domiciliacion')
  const [ibanTecleado, setIban] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const selector = useRef<HTMLInputElement>(null)
  const [bloqueo, setBloqueo] = useState<{ hasta: string } | null>(null)
  const [desbloqueo, setDesbloqueo] = useState<{ motivo: string } | null>(null)

  const d = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [mods, modsAnterior, ajustes, gi, renta] = await Promise.all([leerModelos(a, c, anio), leerModelos(a, c, anio - 1), leerAjustes130(a, c, anio), leerGrupos('ingresos'),
      leerRentaReferencia(a, c, ejercicioDeReferencia(anio))])
    const { desde, hasta } = limitesTrimestre(anio, t, 'trimestre')
    const [libros, banco, bloqueadoHasta, ibanEmpresa, bienes] = await Promise.all([
      leerLibros130({ accountId: a, companyId: c, ejercicio: anio, trimestre: t, presentados: mods.modelos, presentadosAnterior: modsAnterior.modelos,
        actividades: e.datos!.actividades, reglas: e.datos!.reglas, gruposIngresos: gi, gruposGastos: e.datos!.grupos }),
      leerContadorBanco(c, desde, hasta),
      leerBloqueadoHasta(a, c, anio),
      leerIbanEmpresa(a, c),
      leerBienes(a, c),
    ])
    return { mods, modsAnterior, ajustes, renta, libros, banco, bloqueadoHasta, ibanEmpresa, bienes: bienes.bienes }
  } : null, `${e.companyId}:m130:${anio}:${t}:${vuelta}:${e.datos ? 'si' : 'no'}`)

  const calc = useMemo(() => {
    if (!d.datos || !e.datos) return null
    // BIE1 · Una actividad con fichas de bienes de inversión amortiza por sus fichas (la tecleada no cuenta); sin fichas, la
    // tecleada en su ficha, como hasta ahora. Un bien sin actividad es de la actividad principal.
    const porDefecto = e.datos.reglas.actividadPorDefecto?.id ?? null
    const conFichas = new Set(d.datos.bienes.map((b) => b.actividadId ?? porDefecto))
    const sinFichas = e.datos.actividades.filter((x) => !conFichas.has(x.id))
    const amortizacionAnual = sinFichas.reduce((s, x) => s + (d.datos!.ajustes.amortizaciones.get(x.id) ?? 0), 0)
    const tecleadaIgnorada = e.datos.actividades.filter((x) => conFichas.has(x.id) && (d.datos!.ajustes.amortizaciones.get(x.id) ?? 0) > 0)
    const fichas = amortizacionFichas(d.datos.bienes, anio, t, ht.anio)
    // CIE2 · El rendimiento del año anterior: el tecleado; si no, la 03 del 4T anterior presentado; si no, 0 sin actividad.
    const cuarto = presentadosDe(d.datos.modsAnterior.modelos).find((p) => p.trimestre === 4) ?? null
    const rendimiento = rendimientoAnterior130({ anio, tecleado: d.datos.ajustes.rendimientoAnterior, cuartoAnterior: cuarto, inicios: e.datos.actividades.map((x) => x.inicio ?? null) })
    // P27 · El 19 % y la exoneración desde 2027 (RDL 43/2026), con la Renta de dos años antes. Apagado: 20 % y sin exonerar.
    const pago = porcentaje130(anio, d.datos.renta)
    const exoneracion = exoneracion130(anio, d.datos.renta)
    return {
      rendimiento, pago, exoneracion,
      amortizacionAnual, fichas, nBienes: d.datos.bienes.length, tecleadaIgnorada: tecleadaIgnorada.map((x) => ({ descripcion: x.descripcion, importe: d.datos!.ajustes.amortizaciones.get(x.id) ?? 0 })),
      r: calcular130({
        regimen: e.datos.regimen, ejercicio: anio, trimestre: t, ingresosComputables: d.datos.libros.ingresos.computable, retenciones: d.datos.libros.ingresos.totales.retencion,
        gastosComputables: d.datos.libros.gastos.computable, amortizacionAnual, amortizacionFichas: fichas, anteriores: presentadosDe(d.datos.mods.modelos),
        rendimientoAnterior: rendimiento?.importe ?? null, porcentajePago: pago.porcentaje,
      }),
    }
  }, [d.datos, e.datos, t, anio, ht.anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="El modelo 130" />
  // M131c · En módulos no hay 130: va el 131 (con el mismo año y trimestre).
  if (e.datos && e.datos.regimen === 'objetiva') return <Navigate to={`${rutaConta(CONTA.rutas.estModelo131)}?anio=${anio}&t=${t}`} replace />

  const guardado: ModeloGuardado | undefined = d.datos?.mods.modelos.get(t)
  const estado = guardado?.estado ?? 'borrador'
  // La cuenta: la del presentado; si no, la tecleada; si no, la del banco de la empresa (como la maqueta).
  const iban = (estado === 'presentado' ? guardado?.iban : null) ?? ibanTecleado ?? d.datos?.ibanEmpresa ?? ''
  const presentado = estado === 'presentado'
  const hoyC = calc?.r.casillas ?? null
  const pct = calc?.r.desglose.porcentajePago ?? 20
  // Lo que se enseña: lo presentado (o lo revisado), tal como se guardó; si no, lo de hoy.
  const v: Casillas | null = (estado !== 'borrador' && guardado?.casillas) ? guardado.casillas : hoyC
  // P130b (16/12) · Un 130 presentado FUERA de Sumied (ERP10, la Sede) es un trimestre cerrado: se enseña tal cual su
  // justificante, sin avisos ni rojos. Que los libros de hoy den otra cosa no es algo que arreglar aquí (Sumied nunca lo
  // calculó): se enseña como información, en neutro. Un 130 que presentó Sumied sigue avisando si sus libros cambian.
  const fuera = presentado && guardado?.origen === 'erp10'
  const difs = v && hoyC && estado !== 'borrador' && !fuera ? diferencias(v, hoyC) : []
  const difsLibros = fuera && v && hoyC ? diferencias(v, hoyC) : []
  const nombre = e.empresa?.razonSocial ?? e.empresa?.nombre ?? ''
  const nif = e.empresa?.nif ?? ''
  const negativa = (v?.['19'] ?? 0) <= 0
  const tipo = v ? tipoDeclaracion(v['19'], t, forma) : 'N'
  const proponer = d.datos ? (d.datos.ajustes.proponerBloqueo ?? d.datos.ajustes.proponerDespacho) : true
  const finTrimestre = `${anio}-${String(t * 3).padStart(2, '0')}-01`
  const bloqueadoYa = !!d.datos?.bloqueadoHasta && d.datos.bloqueadoHasta >= finTrimestre

  async function hacer(f: () => Promise<string | { texto: string; proponerBloqueo: boolean; bloquearHasta: string }>) {
    setOcupado(true); setAviso(null)
    try {
      const r = await f()
      if (typeof r === 'string') setAviso({ tono: 'ok', texto: r })
      else { setAviso({ tono: 'ok', texto: r.texto }); if (r.proponerBloqueo) setBloqueo({ hasta: r.bloquearHasta }); setPanel(null) }
      setVuelta((x) => x + 1)
    } catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) } finally { setOcupado(false) }
  }

  const subirPdf = (f: File | undefined) => {
    if (!f || !e.accountId || !e.companyId) return
    void hacer(() => subirDocumentoModelo(e.accountId!, e.companyId!, anio, t, f))
  }
  const verPdf = async () => {
    if (!guardado?.documento) return
    try {
      const blob = await bajarDocumentoModelo(guardado.documento.ruta)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) }
  }

  // El tipo guardado es el de lo presentado: en uno revisado manda la forma de pago que se ve en la pantalla.
  // Uno presentado fuera no dice cómo se pagó: sin cuenta, su fichero sale como ingreso.
  const tipoFichero = presentado && guardado?.tipo ? guardado.tipo as typeof tipo : presentado && tipo === 'U' && !guardado?.iban ? 'I' : tipo
  const sinPresentar = !presentado && calc && e.datos ? faltanPresentados(calc.r.desglose.faltanAnteriores, anio, e.datos.actividades.map((x) => x.inicio ?? null)) : []
  const bajarFichero = () => {
    if (!v) return
    const d130 = { ejercicio: anio, trimestre: t, nif, nombre, casillas: v, tipo: tipoFichero, iban: iban || null }
    const malo = [...fallos130(d130), ...(tipoFichero === 'U' && iban ? [validarIban(iban)].flatMap((x) => (x.ok ? [] : [`La cuenta no vale: ${x.motivo}`])) : [])]
    if (malo.length) { setAviso({ tono: 'mal', texto: `No se ha descargado: Hacienda no aceptaría este 130. ${malo.join(' ')}` }); return }
    const texto = generar130(d130)
    const blob = new Blob([bytesLatin1(texto) as BlobPart], { type: 'text/plain;charset=iso-8859-1' })
    const nombreF = `130_${nif || 'sin-nif'}_${anio}_${t}T.txt`
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombreF; a.click(); URL.revokeObjectURL(a.href)
    setAviso({ tono: 'ok', texto: `Descargado ${nombreF}: el fichero oficial del 130 del ${t}T de ${anio} (comprobado contra el diseño de la AEAT), ${TEXTO_TIPO[tipoFichero].toLowerCase()}, casilla 19 ${eur(v['19'])} €. Se importa en el formulario del 130 de la Sede de la AEAT.${sinPresentar.length ? ` OJO: ${textoFaltan(sinPresentar, anio)}` : ''}` })
  }

  // ── Las comprobaciones ──
  const comps: Comp[] = []
  if (fuera && guardado) {
    comps.push(['ok', `Presentado ${guardado.justificante ? `con el justificante ${guardado.justificante} ` : ''}el ${fechaEs(guardado.presentadoEl ?? '')}: se enseña tal cual, sin recalcular`])
    comps.push(['ok', `Trimestre cerrado: lo presentado manda. El 4T es acumulado y sale de los libros`])
  } else if (calc && d.datos && v && hoyC) {
    const { libros, banco } = d.datos
    const dz = calc.r.desglose
    const cmp = (k: Casilla, txt: string) => {
      const ok = v[k] === hoyC[k]
      comps.push(ok ? ['ok', `${txt} = casilla ${k} (${eur(v[k])} €)`] : ['mal', `${txt} da hoy ${eur(hoyC[k])} €; ${presentado ? 'se presentó' : 'se revisó'} ${eur(v[k])} € en la casilla ${k}`])
    }
    cmp('01', `Libro de ingresos acumulado al ${t}T`)
    cmp('02', e.datos?.regimen === 'directa_simplificada' ? `Libro de gastos + amortización + ${dz.dificilRegla.porcentaje} %` : 'Libro de gastos + amortización')
    cmp('06', 'Retenciones del libro de ingresos')
    if (t > 1) {
      if (dz.faltanAnteriores.length) comps.push(['mal', `Casilla 05: ${dz.faltanAnteriores.map((x) => `el ${x}T`).join(' y ')} no ${dz.faltanAnteriores.length === 1 ? 'está presentado' : 'están presentados'} en Sumied ni traído${dz.faltanAnteriores.length === 1 ? '' : 's'} de ERP10, y la casilla 05 no ${dz.faltanAnteriores.length === 1 ? 'lo' : 'los'} cuenta`])
      if (dz.de05.length) comps.push(['ok', `Casilla 05: suma de las 07 positivas de los 130 presentados (${dz.de05.map((x) => `${x.trimestre}T ${eur(x.c07)}${x.cuenta ? '' : ' no cuenta'}${x.origen === 'erp10' ? ' de ERP10' : ''}`).join(' · ')})`])
    }
    // ACT1 · La actividad por asignar y la retención profesional en una actividad que no lo es (criterios 5 y 6).
    const nAsig = libros.ingresos.porAsignar.n + libros.gastos.porAsignar.n
    comps.push(nAsig ? ['av', `${nAsig} ${nAsig === 1 ? 'factura' : 'facturas'} con la actividad por asignar: cuentan en el 130 (es del conjunto de las actividades), pero no en el libro de ninguna actividad`]
      : ['ok', 'Todas las facturas tienen su actividad'])
    for (const x of libros.ingresos.avisosActividad.slice(0, 3)) comps.push(['av', `Factura ${x.numero}: ${x.texto}`])
    if (libros.ingresos.avisosActividad.length > 3) comps.push(['av', `Y ${libros.ingresos.avisosActividad.length - 3} facturas más con la retención profesional en una actividad que no es profesional`])
    if (libros.ingresos.sinGrupo + libros.gastos.sinGrupo > 0) comps.push(['mal', `${libros.ingresos.sinGrupo + libros.gastos.sinGrupo} anotaciones sin grupo: no van a ninguna casilla hasta que tengan su grupo`])
    if (calc.nBienes > 0) comps.push(['ok', `Amortización de las fichas de Inmovilizado (${calc.nBienes} ${calc.nBienes === 1 ? 'bien' : 'bienes'}): ${eur(dz.amortizacionFichas)} € acumulados al ${t}T, lo mismo que el libro de bienes de inversión`])
    if (calc.amortizacionAnual > 0) comps.push(['av', `Amortización de ${anio}: ${eur(calc.amortizacionAnual)} €, tecleada en la ficha de la actividad (no sale de fichas de bienes de inversión); en este trimestre, ${eur(dz.amortizacionTecleada)} € acumulados`])
    for (const x of calc.tecleadaIgnorada) comps.push(['av', `La actividad «${x.descripcion}» tiene ${eur(x.importe)} € de amortización tecleada en su ficha y además fichas de Inmovilizado: cuentan las fichas, la tecleada no`])
    const amortLibro = libros.gastos.porGrupo.filter((g) => g.grupo === '22' || g.grupo === '23').reduce((s, g) => s + g.base, 0)
    if (amortLibro !== 0 && dz.amortizacion > 0) comps.push(['mal', `El libro de gastos ya lleva ${eur(amortLibro)} € de facturas o gastos en los grupos 22 y 23 (amortización), además de la de ${calc.nBienes ? 'las fichas' : 'la ficha'}: se cuenta dos veces`])
    if (libros.gastos.propuestas.n > 0) comps.push(['av', `${libros.gastos.propuestas.n} facturas recibidas propuestas por Sumied sin guardar (${eur(libros.gastos.propuestas.base)} €): no están en el 130 todavía`])
    if (libros.movidos.length) comps.push(['av', `${libros.movidos.length} ${libros.movidos.length === 1 ? 'gasto entró' : 'gastos entraron'} después de presentar el 130 de su trimestre y ${libros.movidos.length === 1 ? 'cuenta' : 'cuentan'} desde el primer día del siguiente (${libros.movidos.map((m) => `${m.numero || m.tercero} ${fechaEs(m.llegada)} → ${fechaEs(m.fecha)}`).slice(0, 4).join(' · ')}${libros.movidos.length > 4 ? '…' : ''})`])
    if (libros.deErp10 > 0) comps.push(['av', `${libros.deErp10} facturas recibidas traídas de ERP10 cuentan con la fecha de la factura: ERP10 no dice el día en que llegaron`])
    if (presentado && !difs.length) comps.push(['ok', `Nada ha cambiado en los libros desde que se presentó el ${fechaEs(guardado?.presentadoEl ?? '')}`])
    if (!presentado && dz.minoracion === null) comps.push(['av', `Casilla 13: falta el rendimiento neto de ${anio - 1}: ni tecleado en la ficha de la empresa ni el 130 del 4T de ${anio - 1} presentado; sin él no hay minoración`])
    else if (!presentado && calc.rendimiento && calc.rendimiento.origen !== 'tecleado') comps.push(['ok', `Casilla 13: rendimiento neto de ${anio - 1}, ${eur(calc.rendimiento.importe)} € (${calc.rendimiento.texto}); si la Renta de ${anio - 1} da otro, tecléalo en la ficha de la empresa`])
    // P27 · Desde 2027 (RDL 43/2026, encendido tras su convalidación): el porcentaje y la exoneración salen de la Renta de dos años antes.
    if (calc.pago.sinDatos) comps.push(['av', `Casilla 04 al 20 %: ${calc.pago.motivo}. Tecléala en la ficha de la empresa (Modelo 130 · Renta de ${ejercicioDeReferencia(anio)}) por si toca el 19 %`])
    else if (calc.pago.porcentaje === 19) comps.push(['ok', `Casilla 04 al 19 %: ${calc.pago.motivo} (${calc.pago.norma})`])
    if (calc.exoneracion.exento === true) comps.push(['av', `No obligado a presentar el 130 de ${anio}: ${calc.exoneracion.motivo} (${calc.exoneracion.norma}). Se puede presentar igualmente`])
    if (!presentado && t === ht.trimestre && anio === ht.anio) comps.push(['av', `El ${t}T no ha terminado (hasta el ${fechaEs(limitesTrimestre(anio, t, 'trimestre').hasta)}): puede faltar algo`])
    if (!presentado) {
      if (!banco) comps.push(['av', 'Banco: no se ha podido leer lo pendiente de «Revisar el banco»'])
      else if (banco.cargosSinGasto.n || banco.porAprobar.n) comps.push(['av', `Banco: ${banco.cargosSinGasto.n} cargos sin gasto, ${banco.porAprobar.n} gastos por aprobar${banco.porAprobar.comisiones ? ` (${banco.porAprobar.comisiones} comisiones de GoCardless)` : ''} y ${banco.abonosSinIngreso.n} abonos sin ingreso`])
      else comps.push(['ok', 'Banco: todos los cargos del trimestre tienen su gasto aprobado'])
    }
  }
  const banco = !presentado ? d.datos?.banco : null
  const idx = presentado ? 2 : estado === 'revisado' ? 1 : 0
  const tituloEstado = presentado ? 'Presentado' : estado === 'revisado' ? 'Revisado' : 'Borrador'

  const cas = (n: Casilla, txt: string, o: { de?: string; fuerte?: boolean; ind?: boolean; vacia?: boolean } = {}) => (
    <div className="m1-cas" data-fuerte={o.fuerte ? 'si' : undefined} data-ind={o.ind ? 'si' : undefined} data-casilla={n}>
      <span className="t">{txt}</span><span className="n">{n}</span>
      <span className="v" data-vacia={o.vacia || !v ? 'si' : undefined} data-cambia={difs.includes(n) ? 'si' : undefined} aria-label={`Casilla ${n}`}>{o.vacia || !v ? '' : eur(v[n])}</span>
      <span className="de">{o.de && <button type="button" className="m1-enlace" onClick={() => setPanel({ que: 'casilla', n })}>{o.de} ›</button>}</span>
    </div>
  )

  return (
    <div className="au au-in" data-llena="si" data-prueba="modelo-130">
      <section className="au-ventana" aria-label="Modelo 130" style={{ border: 0, borderRadius: 0 }}>
        <header className="au-cab au-in-cab">
          <h1>Modelo 130</h1>
          <button type="button" className="au-ib" disabled title="Sumied guarda solo: al revisar y al presentar" aria-label="Guardar"><Save aria-hidden /></button>
          <button type="button" className="au-ib" disabled title="Un 130 no se borra: se vuelve a borrador" aria-label="Borrar"><Trash2 aria-hidden /></button>
          <button type="button" className="au-hb" disabled={presentado || !d.datos} onClick={() => { setAviso(null); setVuelta((x) => x + 1) }}><RefreshCw aria-hidden /> Recalcular</button>
          <span className="au-sepv" />
          <button type="button" className="au-ib" aria-label="Trimestre anterior" disabled={t === 1} onClick={() => ir({ t: (t - 1) as Trimestre })}><ChevronLeft aria-hidden /></button>
          <button type="button" className="au-ib" aria-label="Trimestre siguiente" disabled={t === 4} onClick={() => ir({ t: (t + 1) as Trimestre })}><ChevronRight aria-hidden /></button>
          <span className="au-esp" />
          <span className="au-chip" data-tono={presentado ? 'ok' : estado === 'revisado' ? 'az' : 'rev'} style={{ fontSize: 12, padding: '3px 10px' }} data-prueba="estado-130">{tituloEstado}</span>
          <button type="button" className="au-hb" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroIngresos))}><BookOpen aria-hidden /> Listados</button>
          <button type="button" className="au-hb" disabled={!v} onClick={() => setPanel({ que: presentado ? 'datos' : 'presentar' })}>Datos de presentación</button>
        </header>
        <div className="m1-cabecera">
          <label className="au-campo"><span>Ejercicio</span><input className="au-control" style={{ width: 70 }} type="number" aria-label="Ejercicio" value={anio} min={2000} max={2100} onChange={(x) => ir({ anio: Number(x.target.value) || ht.anio })} /></label>
          <div className="au-campo"><span>Empresa</span><div className="au-cc" data-gris="si" style={{ width: 300 }}>{nombre}</div></div>
          <div className="au-campo"><span>Período</span>
            <div className="au-seg" role="group" aria-label="Período">
              {([1, 2, 3, 4] as Trimestre[]).map((x) => <button key={x} type="button" aria-pressed={t === x} onClick={() => ir({ t: x })}>{x}T{d.datos?.mods.modelos.get(x)?.estado === 'presentado' && <span className="m1-ok" aria-label="presentado">✓</span>}{d.datos?.mods.modelos.get(x)?.estado === 'presentado' && !d.datos.mods.modelos.get(x)?.documento && <span className="m1-sinpdf" title="Falta el PDF oficial de la AEAT" aria-label="falta el PDF oficial">!</span>}</button>)}
            </div>
          </div>
          <label className="au-campo"><span>Tipo de declaración</span>
            <div className="au-cc" data-gris="si" style={{ width: 140 }}>{negativa ? (tipo === 'B' ? 'A deducir' : 'Negativa') : 'Ordinaria'}</div></label>
          <label className="au-campo"><span>Forma de pago</span>
            <select className="au-control" style={{ width: 150 }} aria-label="Forma de pago" disabled={negativa || presentado} value={negativa ? '' : forma} onChange={(x) => setForma(x.target.value as FormaPago)}>
              {negativa ? <option value="">—</option> : <><option value="domiciliacion">Domiciliación</option><option value="ingreso">Ingreso</option><option value="cuenta_corriente">Cuenta corriente tributaria</option></>}
            </select></label>
          <label className="au-campo" style={{ flex: 1, minWidth: 220 }}><span>IBAN</span>
            <input className="au-control" aria-label="IBAN" disabled={negativa || presentado || forma !== 'domiciliacion'} placeholder={forma === 'domiciliacion' && !negativa ? 'La cuenta donde se domicilia' : ''} value={negativa || forma !== 'domiciliacion' ? '' : iban.replace(/(.{4})(?=.)/g, '$1 ')} onChange={(x) => setIban(x.target.value.toUpperCase().replace(/\s/g, ''))} /></label>
        </div>
        {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status" style={{ marginBottom: 8 }}><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        {d.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{d.error}</div></div>}
        {d.datos?.mods.sinBase && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>Sumied aún no puede guardar el estado del 130 en esta base: se calcula, pero no se puede revisar ni presentar.</div></div>}
        <div className="m1-cuerpo">
          <div className="m1-centro">
            <div className="m1-formu">
              <div className="m1-f-cab">
                <div className="m1-f-aeat"><b>Agencia Tributaria</b><small>Ministerio de Hacienda</small></div>
                <div className="m1-f-tit"><div className="a">Impuesto sobre la Renta de las Personas Físicas</div><div className="b">Actividades económicas en estimación directa</div><div className="c"><span>Pago fraccionado</span><span>Autoliquidación</span></div></div>
                <div className="m1-f-mod"><small>Modelo</small><b>130</b></div>
              </div>
              <div className="m1-f-ident">
                <div><div className="m1-k">Declarante (1)</div><div className="au-fila" style={{ margin: '4px 0 0' }}>
                  <div className="au-campo"><span>N.I.F.</span><div className="au-cc" style={{ width: 130 }}>{nif}</div></div>
                  <div className="au-campo" style={{ flex: 1 }}><span>Nombre</span><div className="au-cc">{nombre}</div></div></div></div>
                <div><div className="m1-k">Devengo (2)</div><div className="au-fila" style={{ margin: '4px 0 0' }}>
                  <div className="au-campo"><span>Ejercicio</span><div className="au-cc" style={{ width: 90 }}>{anio}</div></div>
                  <div className="au-campo"><span>Período</span><div className="au-cc" style={{ width: 80 }}>{t}T</div></div></div></div>
              </div>
              <div className="m1-f-sec">
                <h2>I. Actividades económicas en estimación directa, distintas de las agrícolas, ganaderas, forestales y pesqueras <small>(acumulado del 1 de enero al último día del trimestre)</small></h2>
                {cas('01', 'Ingresos computables del conjunto de las actividades', { de: 'Libro de ingresos' })}
                {cas('02', 'Gastos fiscalmente deducibles del conjunto de las actividades', { de: 'Libro de gastos' })}
                {cas('03', 'Rendimiento neto ( 01 − 02 )', { de: '01 − 02' })}
                {cas('04', `${pct} % de la casilla 03, si es positiva (si es negativa, cero)`, { de: `${pct} % de 03` })}
                <div className="m1-cas"><span className="t" style={{ color: 'var(--au-apoyo)' }}>A deducir:</span></div>
                {cas('05', 'De los trimestres anteriores: suma de las casillas 07 positivas, menos las casillas 16', { ind: true, de: t > 1 ? '130 presentados' : undefined })}
                {cas('06', 'Retenciones e ingresos a cuenta soportados en el período', { ind: true, de: 'Retenciones del libro' })}
                {cas('07', 'Pago fraccionado previo del trimestre ( 04 − 05 − 06 )', { fuerte: true })}
              </div>
              <div className="m1-f-sec">
                <h2>II. Actividades agrícolas, ganaderas, forestales y pesqueras <small>(no tiene)</small></h2>
                {cas('08', 'Volumen de ingresos del trimestre', { vacia: true })}{cas('09', '2 % de la casilla 08', { vacia: true })}
                {cas('10', 'A deducir: retenciones e ingresos a cuenta del trimestre', { vacia: true })}{cas('11', 'Pago fraccionado previo del trimestre ( 09 − 10 )', { vacia: true, fuerte: true })}
              </div>
              <div className="m1-f-sec">
                <h2>III. Total liquidación</h2>
                {cas('12', 'Suma de pagos fraccionados previos del trimestre ( 07 + 11 ). Si es negativa, cero')}
                {cas('13', 'Minoración por aplicación del art. 110.3 c) del Reglamento', { de: 'Ficha · obligaciones' })}
                {cas('14', 'Diferencia ( 12 − 13 )')}
                {cas('15', 'A deducir: resultados negativos de autoliquidaciones anteriores del mismo ejercicio', { de: t > 1 ? '130 presentados' : undefined })}
                {cas('16', 'Deducción por préstamo para vivienda habitual')}
                {cas('17', 'Total ( 14 − 15 − 16 )')}
                {cas('18', 'A deducir (solo complementaria): resultado de la autoliquidación anterior')}
                {cas('19', 'Resultado de la autoliquidación ( 17 − 18 )', { fuerte: true })}
              </div>
              {presentado && guardado
                ? <div className="m1-banda" data-prueba="banda-130"><b>DECLARADA</b><span>Fecha de presentación: <b>{fechaEs(guardado.presentadoEl ?? '')}</b></span><span>N.º justificante: <b>{guardado.justificante ?? '—'}</b></span><span>CSV: <b>{guardado.csv ?? '—'}</b></span></div>
                : <div className="m1-banda" data-borr="si" data-prueba="banda-130"><b>{estado === 'revisado' ? 'REVISADA' : 'BORRADOR'}</b><span>Sin presentar · plazo {plazoFraccionado(anio, t)}</span><span /><span /></div>}
            </div>
          </div>

          <aside className="m1-lado" aria-label="Estado del modelo 130">
            <div><h2>Estado</h2>
              <div className="m1-pasos">{['Borrador', 'Revisado', 'Presentado'].map((p, i) => {
                const hecho = i < idx || (presentado && i === 2)
                return <Fragment key={p}><span className="m1-p" data-e={hecho ? 'hecho' : i === idx ? 'act' : undefined}><i>{hecho ? '✓' : i + 1}</i>{p}</span>{i < 2 && <span className="m1-psep" />}</Fragment>
              })}</div>
            </div>
            {banco && (banco.cargosSinGasto.n > 0 || banco.porAprobar.n > 0) && (
              <div className="au-caja" data-tono="rev" data-prueba="aviso-banco-130"><span className="au-ic">!</span><div>
                Hay <b>{banco.cargosSinGasto.n} {banco.cargosSinGasto.n === 1 ? 'cargo' : 'cargos'} del banco sin gasto</b> ({eur(banco.cargosSinGasto.importe)} €) y <b>{banco.porAprobar.n} {banco.porAprobar.n === 1 ? 'gasto' : 'gastos'} por aprobar</b> ({eur(banco.porAprobar.importe)} €{banco.porAprobar.comisiones ? `, ${banco.porAprobar.comisiones} de ${banco.porAprobar.comisiones === 1 ? 'ellos comisión' : 'ellos comisiones'} de GoCardless` : ''}) en este trimestre: revísalos antes de presentar. Lo que está por aprobar no está en el 130.
                <div style={{ marginTop: 6 }}><button type="button" className="m1-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estBanco))}>Revisar el banco ›</button></div>
              </div></div>
            )}
            {d.datos && d.datos.libros.ingresos.porAsignar.n + d.datos.libros.gastos.porAsignar.n > 0 && (() => {
              const pi = d.datos.libros.ingresos.porAsignar, pg = d.datos.libros.gastos.porAsignar
              return (
                <div className="au-caja" data-tono="rev" data-prueba="aviso-actividad-130"><span className="au-ic">!</span><div>
                  Hay <b>{pi.n + pg.n} {pi.n + pg.n === 1 ? 'factura' : 'facturas'} con la actividad por asignar</b>{pi.n ? ` (${pi.n} ${pi.n === 1 ? 'expedida' : 'expedidas'}, ${eur(pi.base)} €` : ' ('}{pi.n && pg.n ? '; ' : ''}{pg.n ? `${pg.n} ${pg.n === 1 ? 'recibida' : 'recibidas'}, ${eur(pg.base)} €` : ''}): cuentan en el 130, pero asígnalas antes de presentar. Sumied no elige una actividad si nada lo dice.
                  <div style={{ marginTop: 6, display: 'flex', gap: 14 }}>
                    {pi.n > 0 && <button type="button" className="m1-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estExpedidas))}>Facturas expedidas ›</button>}
                    {pg.n > 0 && <button type="button" className="m1-enlace" onClick={() => navegar(rutaConta(CONTA.rutas.estRecibidas))}>Facturas recibidas ›</button>}
                  </div>
                </div></div>
              )
            })()}
            <div className="m1-tarj">
              <div className="m1-k">{negativa ? 'Resultado' : 'A ingresar'} · {t}.º trimestre</div>
              <div className="m1-grande" data-prueba="resultado-130">{v ? `${eur(v['19'])} €` : '…'}</div>
              <div className="m1-k">{negativa ? (tipo === 'B' ? 'A deducir en los siguientes trimestres del año: no se paga nada.' : 'Declaración negativa: no se paga nada.') : `${TEXTO_TIPO[tipo]}${tipo === 'U' && iban ? ` · cuenta acabada en ${iban.slice(-4)}` : ''}`}</div>
              {presentado && guardado ? (<>
                <div className="au-lr" style={{ marginTop: 8 }}><span>Presentado</span><b>{fechaEs(guardado.presentadoEl ?? '')}</b></div>
                <div className="au-lr"><span>N.º justificante</span><b>{guardado.justificante ?? '—'}</b></div>
                <div className="au-lr"><span>CSV</span><b style={{ fontSize: 12 }}>{guardado.csv ?? '—'}</b></div>
                {guardado.origen === 'erp10' && <p className="au-nota" style={{ margin: '6px 0 0' }}>Presentado fuera de Sumied: estas son las cifras que se presentaron.</p>}
                <input ref={selector} type="file" accept="application/pdf,.pdf" hidden aria-label="PDF oficial" data-prueba="pdf-oficial-input" onChange={(x) => { subirPdf(x.target.files?.[0]); x.target.value = '' }} />
                {guardado.documento
                  ? <div className="au-lr" data-prueba="pdf-oficial"><span>PDF oficial</span><b style={{ fontSize: 12 }}>{guardado.documento.nombre}<br /><span className="au-nota">Subido el {fechaEs(guardado.documento.subidoEn.slice(0, 10))}{guardado.documento.subidoPor ? ` por ${guardado.documento.subidoPor}` : ''}</span></b></div>
                  : <div className="au-caja" data-tono="rev" data-prueba="falta-pdf-oficial" style={{ marginTop: 8 }}><span className="au-ic">!</span><div>Falta el <b>PDF oficial</b> de la AEAT (el justificante de la presentación). Bájalo de la Sede o de ERP10 y súbelo aquí.</div></div>}
                <div className="m1-botones">
                  {guardado.documento
                    ? (<>
                      <button type="button" className="au-hb" data-tipo="pri" onClick={() => void verPdf()}><FileText aria-hidden /> Ver el PDF oficial</button>
                      <button type="button" className="au-hb" disabled={ocupado} onClick={() => selector.current?.click()}><Paperclip aria-hidden /> Sustituir el PDF</button>
                    </>)
                    : <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado} onClick={() => selector.current?.click()}><Paperclip aria-hidden /> Subir el PDF oficial</button>}
                </div>
                <div className="m1-botones">
                  <button type="button" className="au-hb" onClick={bajarFichero}><Download aria-hidden /> Fichero para la AEAT</button>
                  <button type="button" className="au-hb" data-tipo="mal" disabled={ocupado} onClick={() => void hacer(() => deshacerPresentado(e.companyId!, anio, t))}>Deshacer el presentado</button>
                </div>
              </>) : (
                <div className="m1-botones">
                  {estado === 'revisado' ? (<>
                    <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || difs.length > 0} onClick={() => setPanel({ que: 'presentar' })}><Send aria-hidden /> Marcar como presentado…</button>
                    <button type="button" className="au-hb" onClick={bajarFichero}><Download aria-hidden /> Fichero para la AEAT</button>
                    <button type="button" className="au-hb" disabled={ocupado} onClick={() => void hacer(() => marcarEstado(e.companyId!, anio, t, 'borrador', null))}>Volver a borrador</button>
                    {v && e.companyId && (
                      <PresentarDirecto modelo="130" empresa={e.companyId} nombre={nombre} ejercicio={anio} periodo={`${t}T`} hoy={hoyEnMadrid()} domiciliado={null} {...pagoDelEnvio(v['19'], tipo, iban)}
                        declaracion={() => declaracionParaEnviar(e.companyId!, '130', anio, t, casillasAEuros(v), tipo, iban)}
                        falta={difs.length ? 'Los libros han cambiado desde que se revisó: vuelve a borrador y revísalo otra vez.' : faltaDomiciliar('130', v['19'], tipo)
                          ?? (sinPresentar.length ? textoFaltan(sinPresentar, anio) : null) ?? fallos130({ ejercicio: anio, trimestre: t, nif, nombre, casillas: v, tipo, iban })[0] ?? null}
                        alHacer={(h) => { setAviso({ tono: h.tono === 'ok' ? 'ok' : 'mal', texto: h.texto }); setVuelta((x) => x + 1) }} />
                    )}
                  </>) : (<>
                    <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !hoyC || !!d.datos?.mods.sinBase} onClick={() => void hacer(() => marcarEstado(e.companyId!, anio, t, 'revisado', hoyC))}>Marcar como revisado</button>
                    <button type="button" className="au-hb" disabled><Send aria-hidden /> Presentar · primero revisado</button>
                    <button type="button" className="au-hb" disabled={ocupado || !d.datos} onClick={() => { setAviso(null); setPanel({ que: 'fuera' }) }} data-prueba="abrir-presentado-fuera"><FileText aria-hidden /> Presentado fuera de Sumied…</button>
                  </>)}
                </div>
              )}
            </div>
            {difs.length > 0 && v && hoyC && (
              <div className="au-caja" data-tono="rev" data-prueba="no-cuadra-130"><span className="au-ic">!</span><div>
                <b>{presentado ? 'Lo presentado ya no cuadra con los libros.' : 'Los libros han cambiado desde que se revisó.'}</b>
                <div className="m1-tabla-dif"><span /><span>{presentado ? 'Presentado' : 'Revisado'}</span><span>Hoy, con los libros</span>
                  {difs.map((k) => <Fragment key={k}><span>Casilla {k}</span><b>{eur(v[k])}</b><b>{eur(hoyC[k])}</b></Fragment>)}</div>
                {presentado
                  ? (t < 4 ? <>Como el 130 es acumulado, <b>el siguiente trimestre lo recoge</b>: no hace falta complementaria.</> : <>Es el último del año: si la diferencia es a ingresar, hace falta una complementaria.</>)
                  : <>Vuelve a borrador y revísalo otra vez antes de presentarlo.</>}
                {presentado && !bloqueadoYa && <div style={{ marginTop: 6 }}><button type="button" className="m1-enlace" disabled={ocupado} onClick={() => void hacer(() => bloquearHasta(e.companyId!, finTrimestre))}>Bloquear hasta {MESES[t * 3 - 1]}</button> para que no vuelva a pasar.</div>}
              </div></div>
            )}
            {difsLibros.length > 0 && v && hoyC && (
              <div className="au-caja" data-tono="info" data-prueba="libros-130-informativo"><span className="au-ic">i</span><div>
                <b>Presentado fuera de Sumied, con estas cifras.</b> Los libros de hoy dan otras en {difsLibros.length === 1 ? 'una casilla' : `${difsLibros.length} casillas`}; es solo información, no hay nada que hacer en este trimestre.
                <details style={{ marginTop: 6 }}><summary className="m1-enlace">Ver la comparación con los libros</summary>
                  <div className="m1-tabla-dif"><span /><span>Presentado</span><span>Libros de hoy</span>
                    {difsLibros.map((k) => <Fragment key={k}><span>Casilla {k}</span><b>{eur(v[k])}</b><b>{eur(hoyC[k])}</b></Fragment>)}</div>
                </details>
              </div></div>
            )}
            {(bloqueo || (presentado && !bloqueadoYa && (fuera || (proponer && !difs.length)))) && !bloqueadoYa && (
              <div className="au-caja" data-tono="info" data-prueba="proponer-bloqueo"><span className="au-ic">i</span><div>
                El 130 del {t}T está presentado. Puedes bloquear <b>hasta {MESES[t * 3 - 1]}</b> para que nadie cambie lo que ya está declarado.
                <div style={{ marginTop: 8 }}><button type="button" className="au-hb" data-tipo="pri" disabled={ocupado} onClick={() => void hacer(async () => { const r = await bloquearHasta(e.companyId!, bloqueo?.hasta ?? finTrimestre); setBloqueo(null); return r })}>Bloquear hasta {MESES[t * 3 - 1]}</button></div>
              </div></div>
            )}
            {presentado && bloqueadoYa && (
              <div className="au-caja" data-tono="ok" data-prueba="bloqueado-130"><span className="au-ic">✓</span><div>
                Bloqueado hasta {MESES[Number(d.datos!.bloqueadoHasta!.slice(5, 7)) - 1]}: lo declarado ya no se puede tocar sin desbloquear el mes.
                <div style={{ marginTop: 6 }}>
                  {!desbloqueo
                    ? <button type="button" className="m1-enlace" disabled={ocupado} onClick={() => setDesbloqueo({ motivo: '' })}>Desbloquear {MESES[Number(d.datos!.bloqueadoHasta!.slice(5, 7)) - 1]}</button>
                    : <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input className="au-in" aria-label="Motivo para desbloquear" placeholder="¿Por qué se desbloquea?" value={desbloqueo.motivo} onChange={(ev) => setDesbloqueo({ motivo: ev.target.value })} />
                        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !desbloqueo.motivo.trim()}
                          onClick={() => void hacer(async () => { const r = await desbloquearUltimo(e.companyId!, d.datos!.bloqueadoHasta!, desbloqueo.motivo); setDesbloqueo(null); return r })}>Desbloquear</button>
                        <button type="button" className="m1-enlace" onClick={() => setDesbloqueo(null)}>Cancelar</button>
                      </span>}
                </div>
              </div></div>
            )}
            <div><h2 style={{ marginBottom: 4 }}>Comprobaciones</h2>
              {comps.map(([c, x], i) => <div key={i} className="m1-comp" data-c={c}><span className="d" data-c={c}>{c === 'ok' ? '✓' : '!'}</span><span>{x}</span></div>)}
              {!comps.length && <p className="au-nota">{d.error ? 'No se han podido leer los libros.' : 'Leyendo los libros…'}</p>}
            </div>
          </aside>
        </div>
      </section>

      {panel?.que === 'casilla' && v && calc && d.datos && <DeDonde n={panel.n} t={t} anio={anio} v={v} presentado={presentado ? guardado ?? null : null} calc={calc} libros={d.datos.libros} rendimiento={calc.rendimiento}
        alCerrar={() => setPanel(null)} abrir={(r) => { setPanel(null); navegar(r) }} />}
      {panel?.que === 'fuera' && <RegistrarPresentado130 key={`${e.companyId}:${anio}:${t}`} t={t} anio={anio} nif={nif} hoy={hoyC} ocupado={ocupado} alCerrar={() => setPanel(null)}
        alGuardar={(j) => void hacer(async () => { await guardarPresentadoFuera(e.companyId!, anio, t, j.casillas, { fecha: j.presentadoEl, justificante: j.justificante, csv: j.csv }); setPanel(null)
          return `Guardado: el 130 del ${t}T de ${anio} queda presentado el ${fechaEs(j.presentadoEl)}${j.justificante ? ` (justificante ${j.justificante})` : ''} con las casillas del justificante, tal cual. Casilla 01 ${eur(j.casillas['01'])} € · casilla 19 ${eur(j.casillas['19'])} €.` })} />}
      {panel?.que === 'presentar' && v && <Presentar t={t} anio={anio} v={v} tipo={tipo} ocupado={ocupado} revisado={estado === 'revisado'} alCerrar={() => setPanel(null)}
        alPresentar={(x) => void hacer(() => marcarPresentado(e.companyId!, anio, t, v, { ...x, tipo, iban: tipo === 'U' ? iban || null : null }))} />}
      {panel?.que === 'datos' && guardado && <Panel titulo="Datos de presentación" sub={`${t}.º trimestre de ${anio}`} ancho="estrecho" alCerrar={() => setPanel(null)} pie={<button type="button" className="au-hb" onClick={() => setPanel(null)}>Cerrar</button>}>
        <div className="au-lr"><span>Presentado el</span><b>{fechaEs(guardado.presentadoEl ?? '')}</b></div>
        <div className="au-lr"><span>N.º justificante</span><b>{guardado.justificante ?? '—'}</b></div>
        <div className="au-lr"><span>CSV</span><b>{guardado.csv ?? '—'}</b></div>
        <div className="au-lr"><span>Tipo de declaración</span><b>{guardado.tipo ? TEXTO_TIPO[guardado.tipo as keyof typeof TEXTO_TIPO] : '—'}</b></div>
        <div className="au-lr"><span>Marcado por</span><b>{guardado.presentadoPor ?? '—'}</b></div>
        <div className="au-lr"><span>Revisado por</span><b>{guardado.revisadoPor ?? (guardado.origen === 'erp10' ? 'ERP10' : '—')}</b></div>
      </Panel>}
    </div>
  )
}

function DeDonde({ n, t, anio, v, presentado, calc, libros, rendimiento, alCerrar, abrir }: {
  n: Casilla; t: Trimestre; anio: number; v: Casillas; presentado: ModeloGuardado | null; calc: { amortizacionAnual: number; nBienes: number; r: ReturnType<typeof calcular130>; pago: Porcentaje130 }
  libros: Awaited<ReturnType<typeof leerLibros130>>; rendimiento: ReturnType<typeof rendimientoAnterior130>; alCerrar: () => void; abrir: (ruta: string) => void
}) {
  const fin = fechaEs(limitesTrimestre(anio, t, 'trimestre').hasta)
  const dz = calc.r.desglose
  const tal = presentado ? `, tal como estaba el ${fechaEs(presentado.presentadoEl ?? '')}` : ''
  let tit = '', nota = '', ruta: string | null = null, cuerpo: ReactNode = null
  // REQ3 · Lo que computa cada grupo (la base, o el gasto de ERP10 de las traídas que lo llevan), como la casilla.
  const filas = (xs: { grupo: string | null; descripcion: string; base: number; computa?: number; casilla130: string | null }[], cas: string) =>
    xs.filter((g) => g.casilla130 === cas).map((g) => <div key={g.grupo ?? '—'} className="au-lr"><span>{g.grupo ?? '—'} · {g.descripcion}</span><b>{eur(g.computa ?? g.base)}</b></div>)
  if (n === '01') {
    tit = 'Casilla 01 · Ingresos computables'; nota = `Libro de ingresos acumulado del 1 de enero al ${fin}${tal}`; ruta = rutaConta(CONTA.rutas.estLibroIngresos)
    const fac = libros.ingresos.anotaciones.filter((a) => a.origen === 'emitida').length, otr = libros.ingresos.anotaciones.filter((a) => a.origen === 'otro').length
    cuerpo = <>{filas(libros.ingresos.porGrupo, '01')}<div className="au-lr"><span>Facturas expedidas</span><b>{fac}</b></div><div className="au-lr"><span>Otros ingresos</span><b>{otr}</b></div>
      <div className="au-lr" data-tot="si"><span>Casilla 01</span><b>{eur(v['01'])}</b></div></>
  }
  if (n === '02') {
    tit = 'Casilla 02 · Gastos deducibles'; nota = `Libro de gastos acumulado al ${fin}, más la amortización${dz.dificil ? ` y el ${dz.dificilRegla.porcentaje} % de difícil justificación` : ''}`; ruta = rutaConta(CONTA.rutas.estLibroGastos)
    cuerpo = <>{filas(libros.gastos.porGrupo, '02')}
      {calc.nBienes > 0 && <div className="au-lr"><span>22 y 23 · Amortización de las fichas de Inmovilizado ({calc.nBienes} {calc.nBienes === 1 ? 'bien' : 'bienes'}, acumulada al {t}T)</span><b>{eur(dz.amortizacionFichas)}</b></div>}
      {(calc.amortizacionAnual > 0 || calc.nBienes === 0) && <div className="au-lr"><span>22 · Amortización (tecleada en la ficha: {eur(calc.amortizacionAnual)} € al año, {t}/4)</span><b>{eur(dz.amortizacionTecleada)}</b></div>}
      <div className="au-lr" style={{ borderTop: '1px solid var(--au-borde)' }}><span>Diferencia (01 − gastos − amortización)</span><b>{eur(dz.diferencia)}</b></div>
      <div className="au-lr"><span>{dz.dificilRegla.porcentaje} % gastos de difícil justificación (máx. {eur(dz.dificilRegla.tope)} €, {dz.dificilRegla.norma}){dz.dificilTopado ? ' · en el tope' : ''}</span><b>{eur(dz.dificil)}</b></div>
      <div className="au-lr" data-tot="si"><span>Casilla 02</span><b>{eur(v['02'])}</b></div></>
  }
  if (n === '03' || n === '04') {
    tit = n === '03' ? 'Casilla 03 · Rendimiento neto' : `Casilla 04 · ${calc.r.desglose.porcentajePago} % del rendimiento`; nota = 'Cálculo del propio modelo'
    cuerpo = <><div className="au-lr"><span>01 Ingresos</span><b>{eur(v['01'])}</b></div><div className="au-lr"><span>02 Gastos</span><b>− {eur(v['02'])}</b></div>
      <div className="au-lr" data-tot="si"><span>03 Rendimiento</span><b>{eur(v['03'])}</b></div>{n === '04' && <div className="au-lr"><span>× {calc.r.desglose.porcentajePago} %{calc.pago.porcentaje !== 20 || calc.pago.sinDatos ? ` (${calc.pago.motivo}; ${calc.pago.norma})` : ''}{v['03'] <= 0 ? ' (negativo: cero)' : ''}</span><b>{eur(v['04'])}</b></div>}</>
  }
  if (n === '05' || n === '15') {
    tit = n === '05' ? 'Casilla 05 · Trimestres anteriores' : 'Casilla 15 · Negativos de trimestres anteriores'
    nota = n === '05' ? 'Casillas 07 positivas de los 130 ya presentados este año, menos sus casillas 16' : 'Casillas 19 negativas de los 130 presentados este año aún sin deducir; solo si la 14 es positiva'
    cuerpo = <>{dz.de05.map((x) => <div key={x.trimestre} className="au-lr"><span>{x.trimestre}T · presentado{x.origen === 'erp10' ? ' en ERP10' : ''} · casilla 07</span><b>{eur(x.c07)}{x.cuenta ? '' : ' (no cuenta)'}</b></div>)}
      {dz.faltanAnteriores.map((q) => <div key={q} className="au-lr"><span>{q}T · sin presentar en Sumied ni traído de ERP10</span><b>no cuenta</b></div>)}
      {n === '15' && <div className="au-lr"><span>Negativos aún sin deducir</span><b>{eur(dz.negativosPendientes)}</b></div>}
      <div className="au-lr" data-tot="si"><span>Casilla {n}</span><b>{eur(v[n])}</b></div></>
  }
  if (n === '06') {
    tit = 'Casilla 06 · Retenciones'; nota = `Retenciones de las facturas expedidas, acumulado al ${fin}`; ruta = rutaConta(CONTA.rutas.estLibroIngresos)
    const por = new Map<string, number>(), cuantas = libros.ingresos.anotaciones.filter((a) => a.retencion !== 0)
    for (const a of cuantas) por.set(a.tercero || a.concepto, (por.get(a.tercero || a.concepto) ?? 0) + a.retencion)
    cuerpo = <>{[...por.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([c, x]) => <div key={c} className="au-lr"><span>{c}</span><b>{eur(x)}</b></div>)}
      {por.size > 30 && <div className="au-lr"><span>Y {por.size - 30} más</span><b /></div>}
      <div className="au-lr" data-tot="si"><span>Casilla 06 · {cuantas.length} facturas</span><b>{eur(v['06'])}</b></div></>
  }
  if (n === '13') {
    tit = 'Casilla 13 · Minoración art. 110.3 c)'; nota = 'Ficha de la empresa · rendimiento neto del año anterior'; ruta = rutaConta(CONTA.rutas.empresa)
    cuerpo = <><div className="au-lr"><span>Rendimiento neto de {anio - 1}</span><b>{rendimiento === null ? 'sin poner' : eur(rendimiento.importe)}</b></div>
      {rendimiento && <div className="au-lr" data-prueba="rendimiento-origen"><span>De dónde</span><b>{rendimiento.texto}</b></div>}
      <div className="au-lr"><span>Tramo</span><b>{dz.minoracion ? `${dz.minoracion.tramo} → ${eur(dz.minoracion.importe)} €` : '—'}</b></div>
      <div className="au-lr" data-tot="si"><span>Casilla 13</span><b>{eur(v['13'])}</b></div></>
  }
  return (
    <Panel titulo={`De dónde sale · ${tit}`} sub={`${t}.º trimestre de ${anio} · ${nota}`} ancho="estrecho" alCerrar={alCerrar}
      pie={ruta ? <button type="button" className="au-hb" data-tipo="pri" onClick={() => abrir(ruta!)}>{n === '13' ? <><FileText aria-hidden /> Abrir la ficha</> : <><BookOpen aria-hidden /> Abrir el libro, acumulado al {t}T</>}</button> : <span />}>
      <div data-prueba={`de-donde-${n}`}>{cuerpo}</div>
    </Panel>
  )
}

function Presentar({ t, anio, v, tipo, ocupado, revisado, alCerrar, alPresentar }: {
  t: Trimestre; anio: number; v: Casillas; tipo: string; ocupado: boolean; revisado: boolean; alCerrar: () => void; alPresentar: (x: { fecha: string; justificante: string; csv: string }) => void
}) {
  const [fecha, setFecha] = useState(hoyEnMadrid())
  const [just, setJust] = useState('')
  const [csv, setCsv] = useState('')
  const justOk = /^\d{13}$/.test(just.replace(/\s/g, '')), csvOk = /^[A-Z0-9]{16}$/.test(csv.replace(/\s/g, '').toUpperCase())
  return (
    <Panel titulo="Marcar como presentado" sub={`El 130 del ${t}T de ${anio}: ${eur(v['19'])} € (${TEXTO_TIPO[tipo as keyof typeof TEXTO_TIPO].toLowerCase()}). Preséntalo en la Sede de la AEAT con el fichero y apunta aquí lo que dice el justificante.`}
      ancho="estrecho" alCerrar={alCerrar}
      pie={<><button type="button" className="au-hb" data-tipo="pri" disabled={!revisado || !justOk || !csvOk || !fecha || ocupado} onClick={() => alPresentar({ fecha, justificante: just.replace(/\s/g, ''), csv: csv.replace(/\s/g, '').toUpperCase() })}>
        <Send aria-hidden /> {ocupado ? 'Guardando…' : 'Marcar como presentado'}</button><button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button></>}>
      {!revisado && <div className="au-caja" data-tono="rev"><span className="au-ic">!</span><div>Primero «Marcar como revisado»: solo se presenta lo que alguien ha revisado.</div></div>}
      <div className="m1-form">
        <label className="au-campo"><span>Fecha de presentación</span><input className="au-control" type="date" aria-label="Fecha de presentación" value={fecha} onChange={(x) => setFecha(x.target.value)} style={{ width: 170 }} /></label>
        <label className="au-campo"><span>N.º justificante (13 cifras)</span><input className="au-control" aria-label="N.º justificante" inputMode="numeric" value={just} onChange={(x) => setJust(x.target.value)} style={{ width: 220 }} />
          {just && !justOk && <span className="au-nota" style={{ color: 'var(--au-mal)' }}>Son 13 cifras.</span>}</label>
        <label className="au-campo"><span>CSV (16 letras y cifras)</span><input className="au-control" aria-label="CSV" value={csv} onChange={(x) => setCsv(x.target.value.toUpperCase())} style={{ width: 220 }} />
          {csv && !csvOk && <span className="au-nota" style={{ color: 'var(--au-mal)' }}>Son 16 letras y cifras.</span>}</label>
      </div>
      <p className="au-nota">Al marcarlo, Sumied guarda las casillas tal como están y, si así está puesto en la ficha o en el despacho, propone bloquear los meses del trimestre.</p>
    </Panel>
  )
}
