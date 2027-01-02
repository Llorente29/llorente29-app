// src/modules/conta/estimacion/InmovilizadoPage.tsx
//
// BIE1 (14/12) · Contabilidad › Ficheros › Generales › «Inmovilizado» de un autónomo en estimación, fiel a la maqueta aprobada
// (autónomos, #inmovilizado): la barra de ERP10 (Guardar, Borrar, Nueva · anterior / siguiente); arriba, la lista de los bienes
// (Código, Descripción, Fecha de disposición, Precio de compra, Valor residual, Fecha de venta, Actividad); debajo, sus pestañas
// (Relación · Datos del inmovilizado · Observaciones) y, en Datos, dos bloques: DATOS DEL INMOVILIZADO (la ficha, con la tabla
// de amortización simplificada, el coeficiente, el período máximo, el grupo de gastos 22/23, el proveedor y su factura, y la
// venta o la baja) y AMORTIZACIÓN «Calculada por Sumied» (los años anteriores, la cuota anual y la tabla de los cuatro
// trimestres del año con lo acumulado, lo pendiente y si está en un 130 presentado o en borrador). Todo sale de bienes.ts: lo
// mismo que el libro de bienes de inversión, el grupo 22/23 del libro de gastos y la casilla 02 del 130.
// Guardar, vender o dar de baja y borrar confirman con lo hecho o dicen por qué no (regla 8).

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FilePlus2, Save, X } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { CampoFecha } from '@/modules/conta/ui/fecha/CampoFecha'
import { useLeer } from '@/modules/conta/libros/contexto'
import { bajaBien, borrarBien, guardarBien, leerBienes, type BienAGuardar } from '@/modules/conta/services/bienesService'
import { leerModelos } from '@/modules/conta/services/modelo130Service'
import {
  acumuladaAlTrimestre, amortizadoAntes, baseAmortizable, cuotaAnualEntera, cuotaDelAno, FUENTE_TABLA, grupoGasto, grupoPorCoeficiente, pctTexto, planAmortizacion, TABLA_SIMPLIFICADA, type Bien,
} from './bienes'
import { eur, fechaEs, type Trimestre } from './libro'
import { esEstimacion } from './regimen'
import { SelectorEjercicio } from './SelectorEjercicio'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'
import './bienes.css'

// Revisión del #1187: los importes con su separador de miles, como todo importe de Sumied («1.299,00»).
const importeTxt = (c: number) => eur(c)
const diasEntre = (a: string, z: string) => Math.round((Date.UTC(+z.slice(0, 4), +z.slice(5, 7) - 1, +z.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86_400_000) + 1
type Pestana = 'relacion' | 'datos' | 'observaciones'

export default function InmovilizadoPage() {
  const e = useEstimacion('gastos')
  const hoy = hoyTrimestre(hoyEnMadrid())
  const [anio, setAnio] = useState(hoy.anio)
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('datos')
  const [f, setF] = useState<BienAGuardar | null>(null)
  const [baja, setBaja] = useState<{ fecha: string; motivo: 'venta' | 'baja'; importe: string } | null>(null)

  // Con las actividades ya leídas (e.datos): la lista dice la actividad de cada bien desde el primer momento.
  const r = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const [b, m] = await Promise.all([leerBienes(e.accountId!, e.companyId!), leerModelos(e.accountId!, e.companyId!, anio)])
    return { bienes: b.bienes, sinBase: b.sinBase, modelos: m.modelos }
  } : null, `${e.companyId}:bienes:${anio}:${vuelta}:${e.datos ? 'si' : 'no'}`)
  const bienes = useMemo(() => r.datos?.bienes ?? [], [r.datos])

  const vacio = (): BienAGuardar => ({ id: null, actividadId: e.datos?.reglas.actividadPorDefecto?.id ?? null, descripcion: '', proveedor: '', proveedorNif: '', fechaFuncionamiento: hoyEnMadrid(),
    fechaCompra: null, facturaCompra: '', precio: '', valorResidual: '0,00', porcentaje: '', grupoTabla: null, inmaterial: false, observaciones: '' })
  const aFicha = (b: Bien): BienAGuardar => ({ id: b.id, actividadId: b.actividadId, descripcion: b.descripcion, proveedor: b.proveedor ?? '', proveedorNif: b.proveedorNif ?? '',
    fechaFuncionamiento: b.fechaFuncionamiento, fechaCompra: b.fechaCompra, facturaCompra: b.facturaCompra ?? '', precio: importeTxt(b.precio), valorResidual: importeTxt(b.valorResidual),
    porcentaje: b.porcentaje == null ? '' : String(b.porcentaje).replace('.', ','), grupoTabla: b.grupoTabla ?? grupoPorCoeficiente(b.porcentaje), inmaterial: b.inmaterial, observaciones: b.observaciones ?? '' })
  // Al abrir, el primero (como ERP10); «Nueva» la vacía.
  const ficha = f ?? (bienes[0] ? aFicha(bienes[0]) : vacio())
  const elegido = ficha.id ? bienes.find((b) => b.id === ficha.id) ?? null : null
  const pon = (c: Partial<BienAGuardar>) => setF({ ...ficha, ...c })
  const i = elegido ? bienes.findIndex((b) => b.id === elegido.id) : -1

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="La introducción de inmovilizado" />

  const actividades = e.datos?.actividades ?? []
  const numAct = (id: string | null) => {
    const a = actividades.find((x) => x.id === (id ?? e.datos?.reglas.actividadPorDefecto?.id))
    return a ? `${(a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero) ?? ''} · ${a.descripcion}` : ''
  }
  const abrir = (b: Bien) => { setAviso(null); setBaja(null); setF(aFicha(b)) }
  const tabla = ficha.grupoTabla ? TABLA_SIMPLIFICADA.find((g) => g.grupo === ficha.grupoTabla) ?? null : null
  const pctNum = ficha.porcentaje.trim() ? Number(ficha.porcentaje.replace(',', '.')) : null
  const pasaDelMax = !!tabla && pctNum != null && pctNum > tabla.coeficiente

  async function hacer(fn: () => Promise<string | { id: string; texto: string }>, tras?: (x: { id: string; texto: string } | string) => void) {
    setOcupado(true); setAviso(null)
    try {
      const x = await fn()
      setAviso({ tono: 'ok', texto: typeof x === 'string' ? x : x.texto })
      tras?.(x)
      setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha hecho: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setOcupado(false) }
  }
  const guardar = () => e.companyId && hacer(() => guardarBien(e.companyId!, ficha), (x) => { if (typeof x !== 'string') setF({ ...ficha, id: x.id }) })
  const borrar = () => {
    if (!e.companyId || !elegido) return
    if (!window.confirm(`¿Borrar el bien n.º ${elegido.codigo}, «${elegido.descripcion}»? Se borra también su amortización guardada.`)) return
    void hacer(() => borrarBien(e.companyId!, elegido.id), () => setF(null))
  }
  const listo = !!ficha.descripcion.trim() && !!ficha.fechaFuncionamiento && !!ficha.precio.trim() && !ocupado

  // ── La amortización (bienes.ts) del bien elegido, tal como está guardado ──
  const plan = elegido ? planAmortizacion(elegido, anio, anio) : []
  const anteriores = plan.filter((x) => x.ejercicio < anio)
  const delAno = elegido ? cuotaDelAno(elegido, anio, anio) : null
  const antes = elegido ? amortizadoAntes(elegido, anio, anio) : 0
  const noCuadran = elegido ? planAmortizacion(elegido, Math.max(anio, ...elegido.guardadas.keys()), anio).filter((x) => !x.cuadra) : []
  const textoAno = (y: number) => {
    if (!elegido) return String(y)
    const ini = elegido.fechaFuncionamiento.slice(0, 4) === String(y) ? elegido.fechaFuncionamiento : `${y}-01-01`
    const fin = elegido.fechaBaja && elegido.fechaBaja.slice(0, 4) === String(y) ? elegido.fechaBaja : `${y}-12-31`
    return ini === `${y}-01-01` && fin === `${y}-12-31` ? `${y} · el año entero` : `${y} · del ${fechaEs(ini).slice(0, 5)} al ${fechaEs(fin).slice(0, 5)} (${diasEntre(ini, fin)} días)`
  }

  return (
    <div className="au au-in au-inm" data-llena="si" data-prueba="inmovilizado">
      <header className="au-cab au-in-cab">
        <h1>Introducción de inmovilizado</h1>
        <SelectorEjercicio anio={anio} anioDeHoy={hoy.anio} alCambiar={setAnio} />
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Guardar" aria-label="Guardar" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title="Borrar" aria-label="Borrar" onClick={borrar} disabled={!elegido || ocupado}><X aria-hidden /></button>
        <button type="button" className="au-ib" title="Nueva" aria-label="Nueva" onClick={() => { setF(vacio()); setAviso(null); setBaja(null); setPestana('datos') }} disabled={ocupado}><FilePlus2 aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Anterior" aria-label="Anterior" disabled={i <= 0} onClick={() => abrir(bienes[i - 1])}><ChevronLeft aria-hidden /></button>
        <button type="button" className="au-ib" title="Siguiente" aria-label="Siguiente" disabled={i < 0 || i >= bienes.length - 1} onClick={() => abrir(bienes[i + 1])}><ChevronRight aria-hidden /></button>
        <span className="au-esp" />
      </header>
      <div className="au-inm-cuerpo">
        {aviso && <div className="au-caja au-inm-aviso" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
        {r.error && <div className="au-caja au-inm-aviso" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
        <div className="au-inm-lista" data-pestana={pestana}>
          <div className="au-tarj">
            <table>
              <thead><tr><th>Código</th><th>Descripción</th><th>Fecha de disposición</th><th className="au-num">Precio de compra</th><th className="au-num">Valor residual</th><th>Fecha de venta</th><th>Actividad</th></tr></thead>
              <tbody>
                {!r.datos && !r.error && <tr><td colSpan={7} className="au-vacia">Leyendo…</td></tr>}
                {r.datos && bienes.length === 0 && <tr><td colSpan={7} className="au-vacia">Sin bienes de inversión. Pulsa «Nueva» para dar de alta el primero.</td></tr>}
                {bienes.map((b) => (
                  <tr key={b.id} data-clic="si" tabIndex={0} aria-selected={b.id === ficha.id} onClick={() => abrir(b)} onKeyDown={(k) => { if (k.key === 'Enter') abrir(b) }}>
                    <td>{b.codigo}</td><td className="au-corta" title={b.descripcion}>{b.descripcion}</td><td>{fechaEs(b.fechaFuncionamiento)}</td>
                    <td className="au-num">{eur(b.precio)}</td><td className="au-num">{eur(b.valorResidual)}</td>
                    <td>{b.fechaBaja ? <>{fechaEs(b.fechaBaja)} {b.motivoBaja === 'baja' && <span className="au-chip" data-tono="gris">Baja</span>}</> : ''}</td>
                    <td className="au-corta" title={numAct(b.actividadId)}>{numAct(b.actividadId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="au-subtabs" role="tablist" aria-label="Ficha del bien">
          {([['relacion', 'Relación'], ['datos', 'Datos del inmovilizado'], ['observaciones', 'Observaciones']] as [Pestana, string][]).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={pestana === k} className="au-subtab" onClick={() => setPestana(k)}>{t}</button>
          ))}
        </div>
        {pestana === 'relacion' && (
          <div className="au-inm-relacion">
            <p className="au-nota">{bienes.length} {bienes.length === 1 ? 'bien' : 'bienes'} de inversión · amortización de {anio}: <b>{eur(bienes.reduce((s, b) => s + acumuladaAlTrimestre(b, anio, 4, anio), 0))} €</b>. Pulsa uno de la lista para ver su ficha.</p>
            <p className="au-nota">{FUENTE_TABLA}.</p>
          </div>
        )}
        {pestana === 'observaciones' && (
          <div className="au-inm-obs">
            <textarea className="au-control" aria-label="Observaciones" rows={8} maxLength={2000} value={ficha.observaciones} onChange={(x) => pon({ observaciones: x.target.value })} />
            <p className="au-nota">Se guardan con el botón Guardar de arriba.</p>
          </div>
        )}
        {pestana === 'datos' && (
          <div className="au-inm-datos">
            <div className="au-bloque" aria-label="Datos del inmovilizado">
              <h3>Datos del inmovilizado</h3>
              <div className="au-fila">
                <label className="au-campo" style={{ flex: 1 }}><span>Descripción</span><input className="au-control" aria-label="Descripción" maxLength={200} value={ficha.descripcion} onChange={(x) => pon({ descripcion: x.target.value })} /></label>
                {/* Como la maqueta: un campo corto con el número de la actividad; su nombre, al pasar por encima. */}
                <label className="au-campo" style={{ width: 76 }}><span>Actividad</span>
                  <select className="au-control" aria-label="Actividad" title={numAct(ficha.actividadId)} value={ficha.actividadId ?? e.datos?.reglas.actividadPorDefecto?.id ?? ''} onChange={(x) => pon({ actividadId: x.target.value || null })}>
                    {actividades.map((a) => <option key={a.id} value={a.id} title={numAct(a.id)}>{numAct(a.id).split(' · ')[0] || '—'}</option>)}
                  </select></label>
              </div>
              <div className="au-fila">
                <label className="au-campo" style={{ width: 150 }}><span>Fecha de disposición</span><CampoFecha className="au-control" aria-label="Fecha de disposición" title="La puesta en funcionamiento: desde ese día se amortiza" valor={ficha.fechaFuncionamiento} alCambiar={(v) => pon({ fechaFuncionamiento: v })} /></label>
                <label className="au-campo" style={{ width: 130 }}><span>Precio de compra</span><input className="au-control au-num" aria-label="Precio de compra" inputMode="decimal" value={ficha.precio} onChange={(x) => pon({ precio: x.target.value })} /></label>
                <label className="au-campo" style={{ width: 120 }}><span>Valor residual</span><input className="au-control au-num" aria-label="Valor residual" inputMode="decimal" value={ficha.valorResidual} onChange={(x) => pon({ valorResidual: x.target.value })} /></label>
              </div>
              <div className="au-fila">
                <label className="au-campo" style={{ flex: 1 }}><span>Tabla de amortización</span>
                  <select className="au-control" aria-label="Tabla de amortización" title={tabla?.elementos} value={ficha.grupoTabla ?? ''} onChange={(x) => {
                    const g = TABLA_SIMPLIFICADA.find((y) => y.grupo === Number(x.target.value)) ?? null
                    pon({ grupoTabla: g?.grupo ?? null, porcentaje: ficha.porcentaje.trim() || !g ? ficha.porcentaje : String(g.coeficiente) })
                  }}>
                    <option value="">Sin elegir</option>
                    {TABLA_SIMPLIFICADA.map((g) => <option key={g.grupo} value={g.grupo} title={g.elementos}>Simplificada · {g.corto}</option>)}
                  </select></label>
              </div>
              <div className="au-fila">
                <div className="au-campo" style={{ width: 120 }}><span>Coeficiente máximo</span><div className="au-cc" data-gris="si" data-num="si">{tabla ? `${tabla.coeficiente} %` : '—'}</div></div>
                <label className="au-campo" style={{ width: 120 }}><span>Coeficiente aplicado</span><input className="au-control au-num" aria-label="Coeficiente aplicado (%)" inputMode="decimal" placeholder="%" value={ficha.porcentaje} onChange={(x) => pon({ porcentaje: x.target.value })} /></label>
                <div className="au-campo" style={{ width: 110 }}><span>Período máximo</span><div className="au-cc" data-gris="si">{tabla ? `${tabla.anos} años` : '—'}</div></div>
              </div>
              {/* Revisión del #1187: en su fila, para que se lea entero («22 AMORTIZACIÓN INMOV. MATERIAL», como la maqueta). */}
              <div className="au-fila">
                <label className="au-campo" style={{ flex: 1 }}><span>Grupo de gastos</span>
                  <select className="au-control" aria-label="Grupo de gastos" value={ficha.inmaterial ? '23' : '22'} onChange={(x) => pon({ inmaterial: x.target.value === '23' })}>
                    {(['22', '23'] as const).map((g) => <option key={g} value={g}>{g}  {e.datos?.grupos.find((x) => x.codigo === g)?.descripcion ?? (g === '22' ? 'AMORTIZACIÓN INMOV. MATERIAL' : 'AMORTIZACIÓN INMOV. INMATERIAL')}</option>)}
                  </select></label>
              </div>
              {pasaDelMax && <div className="au-caja" data-tono="rev"><span className="au-ic">!</span><div>El {pctTexto(pctNum)} pasa del máximo de la tabla ({tabla!.coeficiente} %): lo que pase no es gasto deducible.</div></div>}
              <div className="au-fila">
                <label className="au-campo" style={{ flex: 1 }}><span>Proveedor</span><input className="au-control" aria-label="Proveedor" maxLength={120} value={ficha.proveedor} onChange={(x) => pon({ proveedor: x.target.value })} /></label>
                <label className="au-campo" style={{ width: 130 }}><span>N.º factura</span><input className="au-control" aria-label="N.º factura" maxLength={40} value={ficha.facturaCompra} onChange={(x) => pon({ facturaCompra: x.target.value })} /></label>
              </div>
              {elegido && (
                <div className="au-inm-baja">
                  {elegido.fechaBaja
                    ? <div className="au-fila" style={{ alignItems: 'center' }}>
                      <span className="au-chip" data-tono="gris">{elegido.motivoBaja === 'venta' ? `Vendido el ${fechaEs(elegido.fechaBaja)}${elegido.importeVenta != null ? ` por ${eur(elegido.importeVenta)} €` : ''}` : `Dado de baja el ${fechaEs(elegido.fechaBaja)}`}</span>
                      <button type="button" className="au-hb" disabled={ocupado} onClick={() => void hacer(() => bajaBien(e.companyId!, elegido.id, null, 'baja', ''))}>Deshacer</button>
                    </div>
                    : !baja
                      ? <button type="button" className="au-hb" disabled={ocupado} onClick={() => setBaja({ fecha: hoyEnMadrid(), motivo: 'venta', importe: '' })}>Vender o dar de baja…</button>
                      : <div className="au-fila">
                        <div className="au-seg" role="group" aria-label="Venta o baja">
                          <button type="button" aria-pressed={baja.motivo === 'venta'} onClick={() => setBaja({ ...baja, motivo: 'venta' })}>Venta</button>
                          <button type="button" aria-pressed={baja.motivo === 'baja'} onClick={() => setBaja({ ...baja, motivo: 'baja' })}>Baja</button>
                        </div>
                        <label className="au-campo" style={{ width: 140 }}><span>Fecha de {baja.motivo}</span><CampoFecha className="au-control" aria-label={`Fecha de ${baja.motivo}`} valor={baja.fecha} alCambiar={(v) => setBaja({ ...baja, fecha: v })} /></label>
                        {baja.motivo === 'venta' && <label className="au-campo" style={{ width: 120 }}><span>Importe de venta</span><input className="au-control au-num" aria-label="Importe de venta" inputMode="decimal" value={baja.importe} onChange={(x) => setBaja({ ...baja, importe: x.target.value })} /></label>}
                        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !baja.fecha || (baja.motivo === 'venta' && !baja.importe.trim())}
                          onClick={() => void hacer(() => bajaBien(e.companyId!, elegido.id, baja.fecha, baja.motivo, baja.importe), () => setBaja(null))}>{baja.motivo === 'venta' ? 'Vender' : 'Dar de baja'}</button>
                        <button type="button" className="au-hb" onClick={() => setBaja(null)}>Cancelar</button>
                      </div>}
                </div>
              )}
            </div>
            <div className="au-bloque" aria-label="Amortización">
              <h3>Amortización <span className="au-anadido">Calculada por Sumied</span></h3>
              {!elegido && <p className="au-nota">Guarda la ficha y aquí sale su amortización, año a año y por trimestres.</p>}
              {elegido && <>
                {anteriores.map((x) => (
                  <div className="au-lr" key={x.ejercicio}><span>{textoAno(x.ejercicio)}{x.origen === 'erp10' ? ' · de ERP10' : ''}</span><b>{eur(x.cuota)}</b></div>
                ))}
                <div className="au-lr"><span>Cuota anual ({eur(baseAmortizable(elegido))} × {pctTexto(elegido.porcentaje)})</span><b>{eur(cuotaAnualEntera(elegido))}</b></div>
                {delAno && delAno.cuota !== cuotaAnualEntera(elegido) && <div className="au-lr"><span>{textoAno(anio)}</span><b>{eur(delAno.cuota)}</b></div>}
                <table className="au-inm-trim">
                  <thead><tr><th>Período</th><th className="au-num">Cuota</th><th className="au-num">Acumulado {anio}</th><th className="au-num">Pendiente</th><th>Modelo 130</th></tr></thead>
                  <tbody>
                    {([1, 2, 3, 4] as Trimestre[]).map((q) => {
                      const ac = acumuladaAlTrimestre(elegido, anio, q, anio), prev = q > 1 ? acumuladaAlTrimestre(elegido, anio, (q - 1) as Trimestre, anio) : 0
                      const m = r.datos?.modelos.get(q)
                      return (
                        <tr key={q}><td>{q}.º trimestre {anio}</td><td className="au-num">{eur(ac - prev)}</td><td className="au-num">{eur(ac)}</td><td className="au-num">{eur(baseAmortizable(elegido) - antes - ac)}</td>
                          <td>{m?.estado === 'presentado' ? <span className="au-chip" data-tono="ok">En el 130 presentado</span> : <span className="au-chip" data-tono="rev">En el 130 en borrador</span>}</td></tr>
                      )
                    })}
                  </tbody>
                </table>
                <p className="au-nota">Cada trimestre lleva su parte desde la puesta en funcionamiento. Va al libro de gastos (grupo {grupoGasto(elegido)}) y a la casilla 02 del 130.</p>
                {noCuadran.length > 0 && (
                  <div className="au-caja" data-tono="rev"><span className="au-ic">!</span>
                    <div>{noCuadran.map((x) => `${x.ejercicio}: ERP10 ${eur(x.erp10 ?? 0)} €, el cálculo ${eur(x.calculada)} €`).join(' · ')}.{' '}
                      {noCuadran.some((x) => x.ejercicio < anio) ? 'En los años pasados cuenta la de ERP10.' : ''}{noCuadran.some((x) => x.ejercicio >= anio) ? ` En ${anio} y después cuenta el cálculo.` : ''}</div>
                  </div>
                )}
                {!elegido.porcentaje && <div className="au-caja" data-tono="rev"><span className="au-ic">!</span><div>Sin coeficiente: este bien no se amortiza. Elige su tabla o pon el coeficiente aplicado.</div></div>}
              </>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
