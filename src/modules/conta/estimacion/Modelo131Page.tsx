// src/modules/conta/estimacion/Modelo131Page.tsx
//
// M131c (19/12) · Obligaciones › Modelos › Pagos fraccionados › «Modelo 131»: el pago fraccionado del autónomo en módulos (estimación objetiva),
// con la misma piel y los mismos pasos que el 130 (borrador → revisado → presentado, PDF oficial). Especificación: M131_especificacion.md.
//   · Los datos-base (personas, toneladas, vehículos…) se TECLEAN por actividad y año (la API de ERP10 no los da): botón «Datos-base».
//   · El rendimiento sale del motor de la Orden (modulos.ts: fases 1 a 4) y se enseña fase a fase; el 131 lo reparte entre las 15 casillas.
//   · Sin datos-base, sin tabla del epígrafe o de temporada: no se calcula y se dice qué falta (nunca un cero).
//   · Se presenta como el 130: lo manda Sumied (PresentarDirecto) o se baja el fichero oficial y se marca a mano.
import { Fragment, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { BookOpen, ChevronLeft, ChevronRight, Download, FileText, Paperclip, RefreshCw, Send, SlidersHorizontal } from 'lucide-react'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { validarIban } from '@/modules/conta/lib/iban'
import { useLeer } from '@/modules/conta/libros/contexto'
import { PresentarDirecto } from '@/modules/conta/impuestos/PresentarDirecto'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { bajarDocumentoModelo, declaracionParaEnviar, guardarAjustes130, leerAjustes130, leerIbanEmpresa, subirDocumentoModelo } from '@/modules/conta/services/modelo130Service'
import {
  borrarModulos, deshacerPresentado131, guardarModulos, leerModelos131, leerModulos, leerVentas131, marcarEstado131, marcarPresentado131, guardarPresentadoFuera131, type DatoBaseTecleado,
} from '@/modules/conta/services/modelo131Service'
import { eur, fechaEs, limitesTrimestre, type Trimestre } from './libro'
import { porqueSinTabla, tablaDe, tablaIvaDe, unidadesQueTeclear, type Casilla131, type Trimestre131 } from './modulos'
import { faltaDomiciliar, pagoDelEnvio, plazoFraccionado } from './envioFraccionado'
import { datosFichero131 } from './fichero131Desde'
import { detalle131, FicheroNoValeFraccionado, generar131 } from './ficheroFraccionado'
import { TEXTO_TIPO, type FormaPago } from './modelo130'
import { bytesLatin1, tipo131 } from './modelo131Fichero'
import { armar131, casillas131AEuros, diferencias131, filasCuadre131, type ActividadResuelta, type FilaModulos } from './modelo131Pantalla'
import { RegistrarPresentado131 } from './RegistrarPresentado131'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import { Panel } from './PanelesBanco'
import './estimacion.css'
import './banco.css'
import './modelo130.css'

type Comp = ['ok' | 'av' | 'mal', string]
const coma = (n: number) => String(n).replace('.', ',')

export default function Modelo131Page() {
  const e = useEstimacion('gastos')
  const navegar = useNavigate()
  const [q, setQ] = useSearchParams()
  const hoy = hoyEnMadrid()
  const ht = hoyTrimestre(hoy)
  const anio = Number(q.get('anio')) || ht.anio
  const t = (Math.min(4, Math.max(1, Number(q.get('t')) || ht.trimestre)) as Trimestre131)
  const ir = (x: { anio?: number; t?: Trimestre131 }) => setQ({ anio: String(x.anio ?? anio), t: String(x.t ?? t) })
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [panel, setPanel] = useState<null | { que: 'datos'; actividadId: string } | { que: 'presentar' } | { que: 'fuera' }>(null)
  const [ocupado, setOcupado] = useState(false)
  const [formaElegida, setForma] = useState<FormaPago>('domiciliacion')
  const [ibanTecleado, setIban] = useState<string | null>(null)
  const [rendTecleado, setRendTecleado] = useState<string | null>(null)
  const selector = useRef<HTMLInputElement>(null)

  const d = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const { desde, hasta } = limitesTrimestre(anio, t, 'trimestre')
    const [modulos, modelos, ajustes, ventas, bienes, ibanEmpresa] = await Promise.all([leerModulos(a, c, anio), leerModelos131(a, c, anio), leerAjustes130(a, c, anio), leerVentas131(a, c, desde, hasta), leerBienes(a, c), leerIbanEmpresa(a, c)])
    return { modulos, modelos, ajustes, ventas, bienes: bienes.bienes, ibanEmpresa }
  } : null, `${e.companyId}:m131:${anio}:${t}:${vuelta}:${e.datos ? 'si' : 'no'}`)

  const calc = useMemo(() => {
    if (!d.datos || !e.datos) return null
    return armar131({
      ejercicio: anio, trimestre: t,
      actividades: e.datos.actividades.map((x) => ({ id: x.id, descripcion: x.descripcion, epigrafe: x.epigrafe, inicio: x.inicio ?? null, fin: x.fin ?? null, profesional: x.kind === 'professional' })),
      filas: d.datos.modulos.filas, bienes: d.datos.bienes, retenciones: d.datos.ventas.retenciones, ingresosTrimestre: d.datos.ventas.base,
      rendimientoAnterior: d.datos.ajustes.rendimientoAnterior,
      presentados: [...d.datos.modelos.modelos.values()].filter((x) => x.estado === 'presentado' && x.casillas).map((x) => ({ trimestre: x.trimestre, casillas: x.casillas! })),
    })
  }, [d.datos, e.datos, t, anio])

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="El modelo 131" />
  if (e.datos && e.datos.regimen !== 'objetiva') return <SinEstimacion que="El modelo 131" mensaje={<>El 131 es el pago fraccionado de quien tributa por <b>módulos</b>. Esta empresa está en <b>estimación directa</b>: su pago fraccionado es el <b>modelo 130</b>.</>} boton={{ texto: 'Ir al modelo 130', a: rutaConta(CONTA.rutas.estModelo130) }} />

  const guardado = d.datos?.modelos.modelos.get(t)
  const estado = guardado?.estado ?? 'borrador'
  const presentado = estado === 'presentado'
  const hoyC = calc?.casillas ?? null
  const v = (estado !== 'borrador' && guardado?.casillas) ? guardado.casillas : hoyC
  // M131d2 · Presentado fuera de Sumied (ERP10, la Sede): manda lo presentado; la diferencia con lo calculado hoy es información (REGLA 1), no un aviso de complementaria.
  const fuera = presentado && guardado?.origen === 'erp10'
  const difs = v && hoyC && estado !== 'borrador' && !fuera ? diferencias131(v, hoyC) : []
  const cuadreFuera = fuera && v && hoyC ? filasCuadre131(v, hoyC) : null
  // Revisado o presentado, pero hoy ya no se puede recalcular (faltan datos): no cuadra y no se presenta.
  const sinRecalcular = estado !== 'borrador' && !fuera && !hoyC && !!calc
  const nombre = e.empresa?.razonSocial ?? e.empresa?.nombre ?? ''
  const nif = e.empresa?.nif ?? ''
  const idx = presentado ? 2 : estado === 'revisado' ? 1 : 0
  const sinBase = d.datos?.modelos.sinBase || d.datos?.modulos.sinBase

  async function hacer(f: () => Promise<string>) {
    setOcupado(true); setAviso(null)
    try { setAviso({ tono: 'ok', texto: await f() }); setPanel(null); setVuelta((x) => x + 1) }
    catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) } finally { setOcupado(false) }
  }
  const subirPdf = (f: File | undefined) => { if (f && e.accountId && e.companyId) void hacer(() => subirDocumentoModelo(e.accountId!, e.companyId!, anio, t as Trimestre, f, '131')) }
  const verPdf = async () => {
    if (!guardado?.documento) return
    try {
      const url = URL.createObjectURL(await bajarDocumentoModelo(guardado.documento.ruta))
      window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) }
  }

  // Cómo se paga: lo que se elige arriba (la cuenta, la de la empresa si no se teclea otra).
  const iban = (presentado ? guardado?.iban : null) ?? ibanTecleado ?? d.datos?.ibanEmpresa ?? ''
  const aPagar = (v?.['15'] ?? 0) > 0
  // Lo presentado, como se presentó; si no consta (uno traído de fuera), como ingreso.
  const forma: FormaPago = !presentado ? formaElegida : guardado?.tipo === 'U' && guardado.iban ? 'domiciliacion' : guardado?.tipo === 'G' ? 'cuenta_corriente' : 'ingreso'
  const tipo = v ? tipo131(v['15'], t, forma) : 'N'
  /** El fichero de lo que se ve, comprobado, o por qué no sale. */
  const prepararFichero = () => {
    if (!v || !calc) return { falta: 'El 131 no se puede calcular todavía.' }
    const r = datosFichero131({ ejercicio: anio, trimestre: t, nif, nombre, calculo: { ...calc, casillas: v }, rendimientoAnterior: d.datos?.ajustes.rendimientoAnterior ?? null, forma, iban: iban || null })
    if (!r.ok) return { falta: r.falta }
    try { return { falta: null, fichero: generar131(r.datos), detalle: detalle131(r.datos) } } catch (x) { return { falta: x instanceof FicheroNoValeFraccionado ? x.fallos.join(' ') : 'No se ha podido generar el fichero.' } }
  }
  const bajarFichero = () => {
    if (!v) return
    const r = prepararFichero()
    const cuenta = tipo === 'U' && iban ? validarIban(iban) : null
    if (r.falta !== null || (cuenta && !cuenta.ok)) { setAviso({ tono: 'mal', texto: `No se ha descargado: ${r.falta ?? `la cuenta no vale. ${cuenta && !cuenta.ok ? cuenta.motivo : ''}`}` }); return }
    const blob = new Blob([bytesLatin1(r.fichero) as BlobPart], { type: 'text/plain;charset=iso-8859-1' })
    const nombreF = `131_${nif || 'sin-nif'}_${anio}_${t}T.txt`
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombreF; a.click(); URL.revokeObjectURL(a.href)
    setAviso({ tono: 'ok', texto: `Descargado ${nombreF}: el fichero oficial del 131 del ${t}T de ${anio} (comprobado contra el diseño de la AEAT), ${TEXTO_TIPO[tipo].toLowerCase()}, casilla 15 ${eur(v['15'])} €. Se importa en el formulario del 131 de la Sede de la AEAT.` })
  }

  // ── Comprobaciones ──
  const comps: Comp[] = []
  if (calc) {
    for (const f of calc.faltas) comps.push(['mal', f])
    if (!calc.faltas.length) comps.push(['ok', `Rendimiento por módulos de ${calc.actividades.length} ${calc.actividades.length === 1 ? 'actividad' : 'actividades'} con los datos-base a 1 de enero`])
    for (const x of calc.avisos) comps.push(['av', x])
    if (d.datos) comps.push(['ok', `Casilla 08: ${eur(d.datos.ventas.retenciones)} € de retención en ${d.datos.ventas.facturas} ${d.datos.ventas.facturas === 1 ? 'factura expedida' : 'facturas expedidas'} del ${t}T`])
    if (sinRecalcular) comps.push(['mal', 'Hoy no se puede recalcular (faltan datos-base u otros datos): no se puede comprobar contra lo guardado.'])
    else if (presentado && !fuera && !difs.length) comps.push(['ok', `Nada ha cambiado desde que se presentó el ${fechaEs(guardado?.presentadoEl ?? '')}`])
    if (!presentado && t === ht.trimestre && anio === ht.anio) comps.push(['av', `El ${t}T no ha terminado (hasta el ${fechaEs(limitesTrimestre(anio, t, 'trimestre').hasta)}): pueden faltar facturas con retención`])
    if (cuadreFuera) { const n = cuadreFuera.filter((f) => !f.coincide).length; comps.push([n ? 'av' : 'ok', n ? `Presentado fuera de Sumied: ${n} ${n === 1 ? 'casilla no coincide' : 'casillas no coinciden'} con lo que Sumied calcula hoy (REGLA 1: hay que cuadrarlas)` : 'Presentado fuera de Sumied: coincide casilla a casilla con lo que Sumied calcula hoy']) }
    else if (fuera) comps.push(['av', 'Presentado fuera de Sumied: se enseña tal cual; Sumied aún no puede calcular el trimestre para cuadrarlo (faltan datos-base)'])
  }

  const cas = (n: Casilla131, txt: string, o: { fuerte?: boolean; ind?: boolean; vacia?: boolean } = {}) => (
    <div className="m1-cas" data-fuerte={o.fuerte ? 'si' : undefined} data-ind={o.ind ? 'si' : undefined} data-casilla={n}>
      <span className="t">{txt}</span><span className="n">{n}</span>
      <span className="v" data-vacia={o.vacia || !v ? 'si' : undefined} data-cambia={difs.includes(n) ? 'si' : undefined} aria-label={`Casilla ${n}`}>{o.vacia || !v ? '' : eur(v[n])}</span>
      <span className="de" />
    </div>
  )

  return (
    <div className="au au-in" data-llena="si" data-prueba="modelo-131">
      <section className="au-ventana" aria-label="Modelo 131" style={{ border: 0, borderRadius: 0 }}>
        <header className="au-cab au-in-cab">
          <h1>Modelo 131</h1>
          <button type="button" className="au-hb" disabled={presentado || !d.datos} onClick={() => { setAviso(null); setVuelta((x) => x + 1) }}><RefreshCw aria-hidden /> Recalcular</button>
          <span className="au-sepv" />
          <button type="button" className="au-ib" aria-label="Trimestre anterior" disabled={t === 1} onClick={() => ir({ t: (t - 1) as Trimestre131 })}><ChevronLeft aria-hidden /></button>
          <button type="button" className="au-ib" aria-label="Trimestre siguiente" disabled={t === 4} onClick={() => ir({ t: (t + 1) as Trimestre131 })}><ChevronRight aria-hidden /></button>
          <span className="au-esp" />
          <span className="au-chip" data-tono={presentado ? 'ok' : estado === 'revisado' ? 'az' : 'rev'} style={{ fontSize: 12, padding: '3px 10px' }} data-prueba="estado-131">{presentado ? 'Presentado' : estado === 'revisado' ? 'Revisado' : 'Borrador'}</span>
          <button type="button" className="au-hb" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroIngresos))}><BookOpen aria-hidden /> Listados</button>
        </header>
        <div className="m1-cabecera">
          <label className="au-campo"><span>Ejercicio</span><input className="au-control" style={{ width: 70 }} type="number" aria-label="Ejercicio" value={anio} min={2000} max={2100} onChange={(x) => ir({ anio: Number(x.target.value) || ht.anio })} /></label>
          <div className="au-campo"><span>Empresa</span><div className="au-cc" data-gris="si" style={{ width: 300 }}>{nombre}</div></div>
          <div className="au-campo"><span>Período</span>
            <div className="au-seg" role="group" aria-label="Período">
              {([1, 2, 3, 4] as Trimestre131[]).map((x) => <button key={x} type="button" aria-pressed={t === x} onClick={() => ir({ t: x })}>{x}T{d.datos?.modelos.modelos.get(x)?.estado === 'presentado' && <span className="m1-ok" aria-label="presentado">✓</span>}{d.datos?.modelos.modelos.get(x)?.estado === 'presentado' && !d.datos.modelos.modelos.get(x)?.documento && <span className="m1-sinpdf" title="Falta el PDF oficial de la AEAT" aria-label="falta el PDF oficial">!</span>}</button>)}
            </div>
          </div>
          <label className="au-campo"><span>Forma de pago</span>
            <select className="au-control" style={{ width: 150 }} aria-label="Forma de pago" disabled={!aPagar || presentado} value={aPagar ? forma : ''} onChange={(x) => setForma(x.target.value as FormaPago)}>
              {!aPagar ? <option value="">—</option> : <><option value="domiciliacion">Domiciliación</option><option value="ingreso">Ingreso</option><option value="cuenta_corriente">Cuenta corriente tributaria</option></>}
            </select></label>
          <label className="au-campo" style={{ flex: 1, minWidth: 220 }}><span>IBAN</span>
            <input className="au-control" aria-label="IBAN" disabled={!aPagar || presentado || forma !== 'domiciliacion'} placeholder={forma === 'domiciliacion' && aPagar ? 'La cuenta donde se domicilia' : ''} value={!aPagar || forma !== 'domiciliacion' ? '' : iban.replace(/(.{4})(?=.)/g, '$1 ')} onChange={(x) => setIban(x.target.value.toUpperCase().replace(/\s/g, ''))} /></label>
        </div>
        {aviso && <div className="au-caja au-resultado" data-tono={aviso.tono} role="status" style={{ marginBottom: 8 }}><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        {d.error && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{d.error}</div></div>}
        {sinBase && <div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>Sumied aún no puede guardar los datos-base ni el estado del 131 en esta base: no se puede revisar ni presentar.</div></div>}
        <div className="m1-cuerpo">
          <div className="m1-centro">
            {calc && calc.faltas.length > 0 && !presentado && (
              <div className="au-caja" data-tono="rev" data-prueba="falta-131" style={{ marginBottom: 10 }}><span className="au-ic">!</span><div>
                <b>El 131 del {t}T no se calcula todavía:</b>
                <ul style={{ margin: '4px 0 0 18px' }}>{calc.faltas.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </div></div>
            )}
            <div className="m1-formu">
              <div className="m1-f-cab">
                <div className="m1-f-aeat"><b>Agencia Tributaria</b><small>Ministerio de Hacienda</small></div>
                <div className="m1-f-tit"><div className="a">Impuesto sobre la Renta de las Personas Físicas</div><div className="b">Actividades económicas en estimación objetiva</div><div className="c"><span>Pago fraccionado</span><span>Autoliquidación</span></div></div>
                <div className="m1-f-mod"><small>Modelo</small><b>131</b></div>
              </div>
              <div className="m1-f-ident">
                <div><div className="m1-k">Declarante</div><div className="au-fila" style={{ margin: '4px 0 0' }}>
                  <div className="au-campo"><span>N.I.F.</span><div className="au-cc" style={{ width: 130 }}>{nif}</div></div>
                  <div className="au-campo" style={{ flex: 1 }}><span>Nombre</span><div className="au-cc">{nombre}</div></div></div></div>
                <div><div className="m1-k">Devengo</div><div className="au-fila" style={{ margin: '4px 0 0' }}>
                  <div className="au-campo"><span>Ejercicio</span><div className="au-cc" style={{ width: 90 }}>{anio}</div></div>
                  <div className="au-campo"><span>Período</span><div className="au-cc" style={{ width: 80 }}>{t}T</div></div></div></div>
              </div>
              <div className="m1-f-sec">
                <h2>I. Actividades en estimación objetiva, con datos-base <small>(rendimiento anual con los datos a 1 de enero, igual cada trimestre)</small></h2>
                {cas('01', 'Suma de los rendimientos netos previos de las actividades')}
                {cas('02', 'Pago fraccionado: 2 %, 3 % o 4 % de la casilla 01 por actividad, según el personal asalariado')}
              </div>
              <div className="m1-f-sec">
                <h2>II. Actividades en estimación objetiva, sin datos-base <small>(no se pueden determinar)</small></h2>
                {cas('03', 'Ingresos del trimestre de esas actividades')}
                {cas('04', '2 % de la casilla 03')}
              </div>
              <div className="m1-f-sec">
                <h2>III. Actividades agrícolas, ganaderas y forestales <small>(no tiene)</small></h2>
                {cas('05', 'Ingresos del trimestre', { vacia: true })}{cas('06', '2 % de la casilla 05', { vacia: true })}
              </div>
              <div className="m1-f-sec">
                <h2>IV. Total liquidación</h2>
                {cas('07', 'Suma de pagos fraccionados ( 02 + 04 + 06 )', { fuerte: true })}
                {cas('08', 'A deducir: retenciones e ingresos a cuenta del trimestre', { ind: true })}
                {cas('09', 'Minoración por aplicación del art. 110.3 c) del Reglamento', { ind: true })}
                {cas('10', 'Diferencia ( 07 − 08 − 09 )')}
                {cas('11', 'A deducir: resultados negativos de autoliquidaciones anteriores del mismo ejercicio')}
                {cas('12', 'Deducción por préstamo para vivienda habitual (disposición transitoria 18.ª)')}
                {cas('13', 'Total ( 10 − 11 − 12 )')}
                {cas('14', 'A deducir (solo complementaria): resultado de la autoliquidación anterior')}
                {cas('15', 'Resultado de la autoliquidación ( 13 − 14 )', { fuerte: true })}
              </div>
              {presentado && guardado
                ? <div className="m1-banda" data-prueba="banda-131"><b>DECLARADA</b><span>Fecha de presentación: <b>{fechaEs(guardado.presentadoEl ?? '')}</b></span><span>N.º justificante: <b>{guardado.justificante ?? '—'}</b></span><span>CSV: <b>{guardado.csv ?? '—'}</b></span></div>
                : <div className="m1-banda" data-borr="si" data-prueba="banda-131"><b>{estado === 'revisado' ? 'REVISADA' : 'BORRADOR'}</b><span>Sin presentar · plazo {plazoFraccionado(anio, t as Trimestre)}</span><span /><span /></div>}
            </div>

            <h2 style={{ margin: '16px 0 6px' }}>Datos-base y rendimiento por actividad</h2>
            {calc?.actividades.map((r) => (
              <ActividadCaja key={r.actividad.id} r={r} anio={anio} alEditar={() => setPanel({ que: 'datos', actividadId: r.actividad.id })} />
            ))}
            {calc && !calc.actividades.length && <p className="au-nota">Ninguna actividad activa en este trimestre.</p>}
          </div>

          <aside className="m1-lado" aria-label="Estado del modelo 131">
            <div><h2>Estado</h2>
              <div className="m1-pasos">{['Borrador', 'Revisado', 'Presentado'].map((p, i) => {
                const hecho = i < idx || (presentado && i === 2)
                return <Fragment key={p}><span className="m1-p" data-e={hecho ? 'hecho' : i === idx ? 'act' : undefined}><i>{hecho ? '✓' : i + 1}</i>{p}</span>{i < 2 && <span className="m1-psep" />}</Fragment>
              })}</div>
            </div>
            <div className="m1-tarj">
              <div className="m1-k">{v && v['15'] <= 0 ? 'Resultado' : 'A ingresar'} · {t}.º trimestre</div>
              <div className="m1-grande" data-prueba="resultado-131">{v ? `${eur(v['15'])} €` : calc && calc.faltas.length ? 'Falta algo' : '…'}</div>
              <div className="m1-k">{v ? (v['15'] <= 0 ? 'Nada que pagar este trimestre.' : 'Ordinaria, a ingresar en la Sede de la AEAT.') : 'Sin datos-base completos no hay cifra: mira las comprobaciones.'}</div>
              {presentado && guardado ? (<>
                <div className="au-lr" style={{ marginTop: 8 }}><span>Presentado</span><b>{fechaEs(guardado.presentadoEl ?? '')}</b></div>
                <div className="au-lr"><span>N.º justificante</span><b>{guardado.justificante ?? '—'}</b></div>
                <div className="au-lr"><span>CSV</span><b style={{ fontSize: 12 }}>{guardado.csv ?? '—'}</b></div>
                <input ref={selector} type="file" accept="application/pdf,.pdf" hidden aria-label="PDF oficial" onChange={(x) => { subirPdf(x.target.files?.[0]); x.target.value = '' }} />
                {guardado.documento
                  ? <div className="au-lr" data-prueba="pdf-oficial-131"><span>PDF oficial</span><b style={{ fontSize: 12 }}>{guardado.documento.nombre}<br /><span className="au-nota">Subido el {fechaEs(guardado.documento.subidoEn.slice(0, 10))}{guardado.documento.subidoPor ? ` por ${guardado.documento.subidoPor}` : ''}</span></b></div>
                  : <div className="au-caja" data-tono="rev" data-prueba="falta-pdf-131" style={{ marginTop: 8 }}><span className="au-ic">!</span><div>Falta el <b>PDF oficial</b> de la AEAT (el justificante de la presentación). Bájalo de la Sede o de ERP10 y súbelo aquí.</div></div>}
                <div className="m1-botones">
                  {guardado.documento
                    ? (<>
                      <button type="button" className="au-hb" data-tipo="pri" onClick={() => void verPdf()}><FileText aria-hidden /> Ver el PDF oficial</button>
                      <button type="button" className="au-hb" disabled={ocupado} onClick={() => selector.current?.click()}><Paperclip aria-hidden /> Sustituir el PDF</button>
                    </>)
                    : <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado} onClick={() => selector.current?.click()}><Paperclip aria-hidden /> Subir el PDF oficial</button>}
                  <button type="button" className="au-hb" data-tipo="mal" disabled={ocupado} onClick={() => void hacer(() => deshacerPresentado131(e.companyId!, anio, t))}>Deshacer el presentado</button>
                </div>
              </>) : (
                <div className="m1-botones">
                  {estado === 'revisado' ? (<>
                    <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || difs.length > 0 || sinRecalcular} onClick={() => setPanel({ que: 'presentar' })}><Send aria-hidden /> Marcar como presentado…</button>
                    <button type="button" className="au-hb" disabled={ocupado || !v || difs.length > 0 || sinRecalcular} onClick={bajarFichero} data-prueba="fichero-131"><Download aria-hidden /> Descargar fichero AEAT</button>
                    <button type="button" className="au-hb" disabled={ocupado} onClick={() => void hacer(() => marcarEstado131(e.companyId!, anio, t, 'borrador', null))}>Volver a borrador</button>
                    {v && e.companyId && (
                      <PresentarDirecto modelo="131" empresa={e.companyId} nombre={nombre} ejercicio={anio} periodo={`${t}T`} hoy={hoy} domiciliado={null} {...pagoDelEnvio(v['15'], tipo, iban)}
                        declaracion={async () => { const r = prepararFichero(); if (r.falta !== null) throw new Error(r.falta); return declaracionParaEnviar(e.companyId!, '131', anio, t, casillas131AEuros(v), tipo, iban, r.detalle) }}
                        falta={difs.length || sinRecalcular ? 'Los datos han cambiado desde que se revisó: vuelve a borrador y revísalo otra vez.' : faltaDomiciliar('131', v['15'], tipo) ?? prepararFichero().falta}
                        alHacer={(h) => { setAviso({ tono: h.tono === 'ok' ? 'ok' : 'mal', texto: h.texto }); setVuelta((x) => x + 1) }} />
                    )}
                  </>) : (<>
                    <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !hoyC || !!sinBase} onClick={() => void hacer(() => marcarEstado131(e.companyId!, anio, t, 'revisado', hoyC))} data-prueba="revisar-131">Marcar como revisado</button>
                    <button type="button" className="au-hb" disabled><Send aria-hidden /> Presentar · primero revisado</button>
                    <button type="button" className="au-hb" disabled={ocupado || !d.datos} onClick={() => { setAviso(null); setPanel({ que: 'fuera' }) }} data-prueba="abrir-presentado-fuera-131"><FileText aria-hidden /> Presentado fuera de Sumied…</button>
                  </>)}
                </div>
              )}
            </div>
            {cuadreFuera && (
              <div className="au-caja" data-tono={cuadreFuera.every((f) => f.coincide) ? 'ok' : 'rev'} data-prueba="cuadre-fuera-131"><span className="au-ic">{cuadreFuera.every((f) => f.coincide) ? '✓' : '!'}</span><div>
                <b>Presentado fuera de Sumied, con estas cifras.</b>{' '}{cuadreFuera.every((f) => f.coincide) ? 'Coincide casilla a casilla con lo que Sumied calcula hoy.' : 'Sumied calcula hoy otras cifras en estas casillas (REGLA 1: se cuadran, no se explican):'}
                {!cuadreFuera.every((f) => f.coincide) && <div className="m1-tabla-dif"><span /><span>Presentado</span><span>Sumied hoy</span>
                  {cuadreFuera.filter((f) => !f.coincide).map((f) => <Fragment key={f.casilla}><span>Casilla {f.casilla}</span><b>{eur(f.presentado)}</b><b data-cambia="si">{eur(f.sumied)}</b></Fragment>)}</div>}
              </div></div>
            )}
            {difs.length > 0 && v && hoyC && (
              <div className="au-caja" data-tono="rev" data-prueba="no-cuadra-131"><span className="au-ic">!</span><div>
                <b>{presentado ? 'Lo presentado ya no cuadra con los datos de hoy.' : 'Los datos han cambiado desde que se revisó.'}</b>
                <div className="m1-tabla-dif"><span /><span>{presentado ? 'Presentado' : 'Revisado'}</span><span>Hoy</span>
                  {difs.map((k) => <Fragment key={k}><span>Casilla {k}</span><b>{eur(v[k])}</b><b>{eur(hoyC[k])}</b></Fragment>)}</div>
                {presentado ? <>Si la diferencia es a ingresar, hace falta una complementaria.</> : <>Vuelve a borrador y revísalo otra vez antes de presentarlo.</>}
              </div></div>
            )}
            <div className="m1-tarj" data-prueba="rendimiento-anterior-131">
              <div className="m1-k">Casilla 09 · rendimiento neto de {anio - 1}</div>
              <div className="au-lr"><span>Guardado</span><b>{d.datos?.ajustes.rendimientoAnterior == null ? 'sin poner' : `${eur(d.datos.ajustes.rendimientoAnterior)} €`}</b></div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input className="au-control" aria-label="Rendimiento neto del año anterior" placeholder="Importe, p. ej. 8.450,00" value={rendTecleado ?? ''} onChange={(x) => setRendTecleado(x.target.value)} />
                <button type="button" className="au-hb" disabled={ocupado || !rendTecleado?.trim() || !d.datos} onClick={() => void hacer(async () => { const r = await guardarAjustes130(e.companyId!, anio, rendTecleado!, d.datos!.ajustes.proponerBloqueo); setRendTecleado(null); return r })}>Guardar</button>
              </div>
              <p className="au-nota" style={{ margin: '6px 0 0' }}>Es el del IRPF de {anio - 1} (el de la Renta): con 12.000 € o menos, la casilla 09 minora 100, 75, 50 o 25 €.</p>
            </div>
            <div><h2 style={{ marginBottom: 4 }}>Comprobaciones</h2>
              {comps.map(([c, x], i) => <div key={i} className="m1-comp" data-c={c}><span className="d" data-c={c}>{c === 'ok' ? '✓' : '!'}</span><span>{x}</span></div>)}
              {!comps.length && <p className="au-nota">{d.error ? 'No se han podido leer los datos.' : 'Leyendo los datos…'}</p>}
            </div>
          </aside>
        </div>
      </section>

      {panel?.que === 'datos' && e.datos && calc && (() => {
        const act = e.datos.actividades.find((x) => x.id === panel.actividadId)
        if (!act) return null
        return <DatosBase actividad={{ id: act.id, descripcion: act.descripcion, epigrafe: act.epigrafe }} anio={anio} filas={d.datos?.modulos.filas ?? []} ocupado={ocupado} alCerrar={() => setPanel(null)}
          alGuardar={(x) => void hacer(() => guardarModulos(e.companyId!, x))} alBorrar={(id) => void hacer(() => borrarModulos(e.companyId!, id))} />
      })()}
      {panel?.que === 'fuera' && <RegistrarPresentado131 t={t} anio={anio} hoy={hoyC} ocupado={ocupado} alCerrar={() => setPanel(null)}
        alGuardar={(j) => void hacer(() => guardarPresentadoFuera131(e.companyId!, anio, t, j.casillas, { fecha: j.fecha, justificante: j.justificante, csv: j.csv }))} />}
      {panel?.que === 'presentar' && v && <Presentar t={t} anio={anio} v15={v['15']} pago={`${TEXTO_TIPO[tipo].toLowerCase()}${tipo === 'U' && iban ? `, cuenta acabada en ${iban.slice(-4)}` : ''}`} ocupado={ocupado} revisado={estado === 'revisado'} alCerrar={() => setPanel(null)}
        alPresentar={(x) => void hacer(async () => {
          const cuenta = tipo === 'U' && iban ? validarIban(iban) : null
          if (cuenta && !cuenta.ok) throw new Error(`La cuenta de la domiciliación no vale: ${cuenta.motivo} Corrígela arriba o cambia la forma de pago.`)
          return marcarPresentado131(e.companyId!, anio, t, v, { ...x, tipo, iban: tipo === 'U' ? iban || null : null })
        })} />}
    </div>
  )
}

function ActividadCaja({ r, anio, alEditar }: { r: ActividadResuelta; anio: number; alEditar: () => void }) {
  const f: FilaModulos | null = r.fila
  const x = r.rendimiento && r.rendimiento.ok ? r.rendimiento : null
  return (
    <div className="m1-tarj" data-prueba="actividad-131" style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <b style={{ flex: 1 }}>{r.actividad.descripcion || 'Actividad'}{r.actividad.epigrafe ? ` · epígrafe ${r.actividad.epigrafe}` : ''}</b>
        <button type="button" className="au-hb" data-tipo={f ? undefined : 'pri'} onClick={alEditar} data-prueba="datos-base-131"><SlidersHorizontal aria-hidden /> {f ? 'Datos-base' : 'Teclear datos-base'}</button>
      </div>
      {r.falta && <div className="au-caja" data-tono="rev" style={{ marginTop: 6 }}><span className="au-ic">!</span><div>{r.falta}</div></div>}
      {f?.sinDatosBase && <p className="au-nota">Marcada «no se pueden determinar los datos-base»: el 131 usa el 2 % de los ingresos del trimestre (casillas 03 y 04).</p>}
      {f && !f.sinDatosBase && <p className="au-nota">Datos de {anio} a 1 de enero (o al alta): {f.asalariados > 0 ? `${coma(f.asalariados)} personal asalariado · ` : ''}{Object.entries(f.unidades).filter(([k, n]) => k !== 'asalariado' && n > 0).map(([k, n]) => `${k.replace(/_/g, ' ')} ${coma(n)}`).join(' · ')}{f.vehiculos ? ` · ${f.vehiculos} ${f.vehiculos === 1 ? 'vehículo' : 'vehículos'}` : ''}. {r.porcentaje !== null ? `Pago fraccionado ${r.porcentaje} %.` : ''}{f.cambiadoPor ? ` Cambiado por ${f.cambiadoPor}.` : ''}</p>}
      {x && (
        <details open data-prueba="fases-131">
          <summary className="m1-enlace">Rendimiento neto por fases: {eur(x.neto)} €</summary>
          <div style={{ marginTop: 4 }}>
            <div className="m1-k">1. Rendimiento previo (módulos × unidades) · {x.fuente}</div>
            {x.lineas.map((l) => <div key={l.clave} className="au-lr"><span>{l.texto}: {coma(l.unidades)} × {eur(l.importe)} €</span><b>{eur(l.cuantia)}</b></div>)}
            <div className="au-lr" data-tot="si"><span>Rendimiento previo</span><b>{eur(x.previo)}</b></div>
            <div className="m1-k">2. Incentivos</div>
            <div className="au-lr"><span>Incentivo al empleo (coeficiente {String(x.empleo.coeficiente / 10000).replace('.', ',')})</span><b>− {eur(x.empleo.importe)}</b></div>
            <div className="au-lr"><span>Incentivo a la inversión (amortización de la Orden de módulos)</span><b>− {eur(x.amortizacion)}</b></div>
            <div className="au-lr" data-tot="si"><span>Rendimiento minorado</span><b>{eur(x.minorado)}</b></div>
            <div className="m1-k">3. Índices correctores</div>
            {x.indices.length ? x.indices.map((i, k) => <div key={k} className="au-lr"><span>{i.indice} · × {i.factor}</span><b>{eur(i.despues)}</b></div>) : <div className="au-lr"><span>Ninguno aplicable</span><b>{eur(x.modulos)}</b></div>}
            <div className="m1-k">4. Reducción general</div>
            <div className="au-lr"><span>{x.reduccion.pct} % · {x.reduccion.norma}</span><b>− {eur(x.reduccion.importe)}</b></div>
            <div className="au-lr" data-tot="si"><span>Rendimiento neto de módulos (base de la casilla 01)</span><b>{eur(x.neto)}</b></div>
          </div>
        </details>
      )}
    </div>
  )
}

function DatosBase({ actividad, anio, filas, ocupado, alCerrar, alGuardar, alBorrar }: {
  actividad: { id: string; descripcion: string; epigrafe: string | null }; anio: number; filas: readonly FilaModulos[]; ocupado: boolean; alCerrar: () => void
  alGuardar: (d: DatoBaseTecleado) => void; alBorrar: (id: string) => void
}) {
  const [momento, setMomento] = useState<'inicio' | 'anual'>('inicio')
  const fila = filas.find((f) => f.actividadId === actividad.id && f.ejercicio === anio && f.momento === momento) ?? null
  const tabla = actividad.epigrafe ? tablaDe(anio, actividad.epigrafe) : null
  const iva = actividad.epigrafe ? tablaIvaDe(anio, actividad.epigrafe) : null
  const [uni, setUni] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(fila?.unidades ?? {}).map(([k, n]) => [k, coma(n)])))
  const [asal, setAsal] = useState(fila ? coma(fila.asalariados) : '')
  const [veh, setVeh] = useState(fila ? String(fila.vehiculos) : '')
  const [pct, setPct] = useState(fila?.porcentajePago != null ? coma(fila.porcentajePago) : '')
  const [sin, setSin] = useState(fila?.sinDatosBase ?? false)
  const [viv, setViv] = useState(fila?.viviendaDt18 ?? false)
  const [ext, setExt] = useState(fila && fila.gastosExtraordinarios ? coma(fila.gastosExtraordinarios / 100) : '')
  const [redIva, setRedIva] = useState(fila && fila.reduccionesIva ? coma(fila.reduccionesIva / 100) : '')
  const [otros, setOtros] = useState(fila && fila.cuotasOtrosPaises ? coma(fila.cuotasOtrosPaises / 100) : '')
  const [tra, setTra] = useState(fila?.indiceTransporte ?? '')
  const siNo = (v: boolean | null | undefined) => (v == null ? '' : v ? 'si' : 'no')
  const [peq, setPeq] = useState(siNo(fila?.pequenaDimension))
  const [pob, setPob] = useState<string>(fila?.poblacion ?? '')
  const [temDias, setTemDias] = useState(fila?.temporadaDias != null ? String(fila.temporadaDias) : '')
  const [temDesde, setTemDesde] = useState(fila?.temporadaDesde ?? '')
  const [temHasta, setTemHasta] = useState(fila?.temporadaHasta ?? '')
  const [iniN, setIniN] = useState(fila?.inicioNueva ?? false)
  const [iniD, setIniD] = useState(fila?.inicioDiscapacidad ?? false)
  const cambiarMomento = (m: 'inicio' | 'anual') => {
    setMomento(m)
    const o = filas.find((f) => f.actividadId === actividad.id && f.ejercicio === anio && f.momento === m) ?? null
    setUni(Object.fromEntries(Object.entries(o?.unidades ?? {}).map(([k, n]) => [k, coma(n)]))); setAsal(o ? coma(o.asalariados) : ''); setVeh(o ? String(o.vehiculos) : '')
    setPct(o?.porcentajePago != null ? coma(o.porcentajePago) : ''); setSin(o?.sinDatosBase ?? false); setViv(o?.viviendaDt18 ?? false); setExt(o && o.gastosExtraordinarios ? coma(o.gastosExtraordinarios / 100) : '')
    setRedIva(o && o.reduccionesIva ? coma(o.reduccionesIva / 100) : ''); setOtros(o && o.cuotasOtrosPaises ? coma(o.cuotasOtrosPaises / 100) : '')
    setTra(o?.indiceTransporte ?? ''); setPeq(siNo(o?.pequenaDimension)); setPob(o?.poblacion ?? ''); setTemDias(o?.temporadaDias != null ? String(o.temporadaDias) : ''); setTemDesde(o?.temporadaDesde ?? ''); setTemHasta(o?.temporadaHasta ?? ''); setIniN(o?.inicioNueva ?? false); setIniD(o?.inicioDiscapacidad ?? false)
  }
  const campos = unidadesQueTeclear(tabla?.modulos ?? null, iva)
  return (
    <Panel titulo={`Datos-base · ${actividad.descripcion || 'actividad'}`} sub={`${anio} · epígrafe ${actividad.epigrafe ?? 'sin epígrafe'}. Se teclean: ERP10 no los da. El 131 y el I.V.A. del 1.º al 3.er trimestre usan los de «a 1 de enero».`} ancho="estrecho" alCerrar={alCerrar}
      pie={<><button type="button" className="au-hb" data-tipo="pri" disabled={ocupado} data-prueba="guardar-datos-base"
        onClick={() => alGuardar({ actividadId: actividad.id, ejercicio: anio, momento, unidades: uni, vehiculos: veh, asalariados: asal, porcentajePago: pct, sinDatosBase: sin, viviendaDt18: viv, gastosExtraordinarios: ext, reduccionesIva: redIva, cuotasOtrosPaises: otros, indiceTransporte: tra, pequenaDimension: tabla?.indicesEspeciales ? '' : peq, poblacion: pob, temporadaDias: temDias, temporadaDesde: temDesde, temporadaHasta: temHasta, inicioNueva: iniN, inicioDiscapacidad: iniD })}>
        {ocupado ? 'Guardando…' : 'Guardar'}</button>
        {fila && <button type="button" className="au-hb" data-tipo="mal" disabled={ocupado} onClick={() => alBorrar(fila.id)}>Borrar estos datos</button>}
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button></>}>
      <div className="au-seg" role="group" aria-label="Momento" style={{ marginBottom: 8 }}>
        <button type="button" aria-pressed={momento === 'inicio'} onClick={() => cambiarMomento('inicio')}>A 1 de enero (o al alta)</button>
        <button type="button" aria-pressed={momento === 'anual'} onClick={() => cambiarMomento('anual')}>Definitivos del año</button>
      </div>
      {momento === 'anual' && <p className="au-nota">Los definitivos del año (la media del año entero: personas por sus horas entre 1.800; lo demás, por los días de uso entre 365) son para el I.V.A. del 4.º trimestre y para la Renta. El 131 usa siempre los de 1 de enero.</p>}
      {!tabla && <div className="au-caja" data-tono="rev"><span className="au-ic">!</span><div>{actividad.epigrafe ? porqueSinTabla(anio, actividad.epigrafe) : 'La actividad no tiene epígrafe'}: se pueden guardar los datos, pero el 131 no se calcula.{iva ? ' La del I.V.A. simplificado sí está: el 303 se calcula.' : ''}</div></div>}
      <div className="m1-form">
        <label className="au-campo"><span>Personal asalariado (personas; 1.800 h = 1)</span><input className="au-control" aria-label="Personal asalariado" inputMode="decimal" value={asal} onChange={(x) => setAsal(x.target.value)} style={{ width: 140 }} /></label>
        {campos.map((m) => (
          <label key={m.clave} className="au-campo"><span>{m.texto} ({m.unidad})</span>
            <input className="au-control" aria-label={m.texto} inputMode="decimal" value={uni[m.clave] ?? ''} onChange={(x) => setUni({ ...uni, [m.clave]: x.target.value })} style={{ width: 140 }} /></label>
        ))}
        <label className="au-campo"><span>Vehículos</span><input className="au-control" aria-label="Vehículos" inputMode="numeric" value={veh} onChange={(x) => setVeh(x.target.value)} style={{ width: 90 }} /></label>
        <label className="au-campo"><span>% del pago fraccionado, si pones más del mínimo (2, 3 o 4 %)</span><input className="au-control" aria-label="Porcentaje del pago fraccionado" inputMode="decimal" value={pct} onChange={(x) => setPct(x.target.value)} style={{ width: 90 }} /></label>
        {momento === 'anual' && <label className="au-campo"><span>Gastos extraordinarios comunicados (€)</span><input className="au-control" aria-label="Gastos extraordinarios" inputMode="decimal" value={ext} onChange={(x) => setExt(x.target.value)} style={{ width: 140 }} /></label>}
        <label className="au-campo"><span>Reducción de la cuota de I.V.A. autorizada (€), si la hay</span><input className="au-control" aria-label="Reducción de I.V.A." inputMode="decimal" value={redIva} onChange={(x) => setRedIva(x.target.value)} style={{ width: 140 }} /></label>
        {momento === 'anual' && <label className="au-campo"><span>I.V.A. de otros países que te han devuelto este año (€)</span><input className="au-control" aria-label="I.V.A. devuelto por otros países" inputMode="decimal" value={otros} onChange={(x) => setOtros(x.target.value)} style={{ width: 140 }} /></label>}
        {tabla?.indicesEspeciales === 'transporte_mercancias' && (
          <label className="au-campo"><span>Índice del transporte (a.4)</span>
            <select className="au-control" aria-label="Índice del transporte" value={tra} onChange={(x) => setTra(x.target.value)} style={{ width: 340 }}>
              <option value="">Por los vehículos (un solo vehículo: 0,80)</option>
              <option value="un_vehiculo">Un único vehículo (0,80)</option>
              <option value="tractocamiones_sin_semirremolques">Tractocamiones sin semirremolques (0,90)</option>
              <option value="un_tractocamion_sin_semirremolques">Un único tractocamión sin semirremolques (0,75)</option>
            </select></label>
        )}
        {tabla && tabla.indicesEspeciales === null && (
          <label className="au-campo"><span>¿Es de pequeña dimensión? (índice b.1)</span>
            <select className="au-control" aria-label="Pequeña dimensión" value={peq} onChange={(x) => setPeq(x.target.value)} style={{ width: 340 }}>
              <option value="">Sin contestar</option>
              <option value="si">Sí: índice de 0,70 a 0,90 (b.1)</option>
              <option value="no">No</option>
            </select>
            <span className="au-nota" style={{ whiteSpace: 'normal' }}>Persona física con un solo local, un vehículo como mucho (de hasta 1.000 kg) y no más de dos asalariados, contados por sus horas de convenio y sin la rebaja por discapacidad o edad.</span></label>
        )}
        {(tabla?.indicesEspeciales === 'autotaxis' || (tabla && tabla.indicesEspeciales === null && peq === 'si')) && (
          <label className="au-campo"><span>Población del municipio (si son varios, la del mayor)</span>
            <select className="au-control" aria-label="Población del municipio" value={pob} onChange={(x) => setPob(x.target.value)} style={{ width: 340 }}>
              <option value="">Sin poner</option>
              <option value="hasta_2000">Hasta 2.000 habitantes</option>
              <option value="de_2001_a_5000">De 2.001 a 5.000</option>
              <option value="de_5001_a_10000">De 5.001 a 10.000</option>
              <option value="de_10001_a_50000">De 10.001 a 50.000</option>
              <option value="de_50001_a_100000">De 50.001 a 100.000</option>
              <option value="mas_de_100000">Más de 100.000</option>
            </select></label>
        )}
        <div className="au-fila" style={{ margin: 0 }}>
          <label className="au-campo"><span>Temporada: días de actividad (≤ 180)</span><input className="au-control" aria-label="Días de temporada" inputMode="numeric" value={temDias} onChange={(x) => setTemDias(x.target.value)} style={{ width: 90 }} /></label>
          <label className="au-campo"><span>Desde</span><input className="au-control" type="date" aria-label="Temporada desde" value={temDesde} onChange={(x) => setTemDesde(x.target.value)} /></label>
          <label className="au-campo"><span>Hasta</span><input className="au-control" type="date" aria-label="Temporada hasta" value={temHasta} onChange={(x) => setTemHasta(x.target.value)} /></label>
        </div>
        <label className="au-campo" style={{ flexDirection: 'row', gap: 8 }}><input type="checkbox" checked={iniN} onChange={(x) => setIniN(x.target.checked)} aria-label="Actividad nueva" /><span>Actividad nueva desde 2025, no de temporada y con local exclusivo (índice de inicio 0,80 el primer año y 0,90 el segundo)</span></label>
        {iniN && <label className="au-campo" style={{ flexDirection: 'row', gap: 8 }}><input type="checkbox" checked={iniD} onChange={(x) => setIniD(x.target.checked)} aria-label="Discapacidad" /><span>Con discapacidad ≥ 33 % (0,60 y 0,70)</span></label>}
        <label className="au-campo" style={{ flexDirection: 'row', gap: 8 }}><input type="checkbox" checked={sin} onChange={(x) => setSin(x.target.checked)} aria-label="No se pueden determinar los datos-base" /><span>No se pueden determinar los datos-base (el 131 usa el 2 % de los ingresos)</span></label>
        <label className="au-campo" style={{ flexDirection: 'row', gap: 8 }}><input type="checkbox" checked={viv} onChange={(x) => setViv(x.target.checked)} aria-label="Deducción por vivienda habitual" /><span>Deducción por préstamo de vivienda habitual (disposición transitoria 18.ª)</span></label>
      </div>
      <p className="au-nota">{campos.some((m) => m.clave === 'distancia' || m.clave === 'energia') && momento === 'inicio' ? 'Los kilómetros y la electricidad que aún no se saben a 1 de enero son los del año anterior. ' : ''}El incentivo a la inversión sale de los bienes de la ficha (Inmovilizado).</p>
    </Panel>
  )
}

function Presentar({ t, anio, v15, pago, ocupado, revisado, alCerrar, alPresentar }: {
  t: Trimestre131; anio: number; v15: number; pago: string; ocupado: boolean; revisado: boolean; alCerrar: () => void; alPresentar: (x: { fecha: string; justificante: string; csv: string }) => void
}) {
  const [fecha, setFecha] = useState(hoyEnMadrid())
  const [just, setJust] = useState('')
  const [csv, setCsv] = useState('')
  const justOk = /^\d{13}$/.test(just.replace(/\s/g, '')), csvOk = /^[A-Z0-9]{16}$/.test(csv.replace(/\s/g, '').toUpperCase())
  return (
    <Panel titulo="Marcar como presentado" sub={`El 131 del ${t}T de ${anio}: ${eur(v15)} € (${pago}). Preséntalo en la Sede de la AEAT y apunta aquí lo que dice el justificante.`} ancho="estrecho" alCerrar={alCerrar}
      pie={<><button type="button" className="au-hb" data-tipo="pri" disabled={!revisado || !justOk || !csvOk || !fecha || ocupado} onClick={() => alPresentar({ fecha, justificante: just.replace(/\s/g, ''), csv: csv.replace(/\s/g, '').toUpperCase() })}>
        <Send aria-hidden /> {ocupado ? 'Guardando…' : 'Marcar como presentado'}</button><button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button></>}>
      <div className="m1-form">
        <label className="au-campo"><span>Fecha de presentación</span><input className="au-control" type="date" aria-label="Fecha de presentación" value={fecha} onChange={(x) => setFecha(x.target.value)} style={{ width: 170 }} /></label>
        <label className="au-campo"><span>N.º justificante (13 cifras)</span><input className="au-control" aria-label="N.º justificante" inputMode="numeric" value={just} onChange={(x) => setJust(x.target.value)} style={{ width: 220 }} />
          {just && !justOk && <span className="au-nota" style={{ color: 'var(--au-mal)' }}>Son 13 cifras.</span>}</label>
        <label className="au-campo"><span>CSV (16 letras y cifras)</span><input className="au-control" aria-label="CSV" value={csv} onChange={(x) => setCsv(x.target.value.toUpperCase())} style={{ width: 220 }} />
          {csv && !csvOk && <span className="au-nota" style={{ color: 'var(--au-mal)' }}>Son 16 letras y cifras.</span>}</label>
      </div>
    </Panel>
  )
}
