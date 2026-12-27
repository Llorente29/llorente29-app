// src/modules/conta/estimacion/OtrosEstimacionPage.tsx
//
// AUT1b · Contabilidad › Ingresos / Gastos › «Introducción de otros ingresos» y «… otros gastos» de un autónomo en
// estimación, fiel a la maqueta aprobada (autónomos, 12/12: #otros-ingresos y #otros-gastos): lo que no tiene factura —la
// cuota de autónomos, un seguro, unos intereses—. Rehecha con la estructura de las facturas (AUT1b):
//   · la barra de ERP10: Guardar, Borrar, Nuevo · anterior / siguiente · «Copiar» (el mismo, un mes después, como el
//     «Copiar» de ERP10 para la cuota de cada mes); a la derecha, escanear y adjuntar (aún no están: apagados);
//   · la ficha: Año, Empresa, Actividad, Número (lo pone Sumied), Fecha; Cliente / Proveedor con «Movimientos» y N.I.F.;
//     el bloque INGRESOS / GASTOS con Grupo, Concepto e Importe en una o varias líneas («+»); y DATOS DEL COBRO / DEL PAGO
//     (vencimiento, fecha, medio, datos e importe, que es el total de las líneas);
//   · debajo, «Últimos ingresos / gastos» con su Origen (REC1: «Traído de ERP10 · n.º X», con el número de ERP10 al lado del de Sumied, o «A mano»).
// Guardar confirma con lo guardado (número, líneas y total) o dice por qué no (regla 8).

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, FilePlus2, Paperclip, Save, ScanLine, X } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { borrarOtro, guardarOtro, leerOtros, type OtroAGuardar, type OtroFicha } from '@/modules/conta/services/estimacionService'
import { eur, fechaEs, mesSiguiente } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

type Linea = OtroAGuardar['lineas'][number]
const importeTxt = (c: number) => eur(c).replace(/\./g, '')
const MEDIOS = ['Cargo en cuenta', 'Abono en cuenta', 'Transferencia', 'Domiciliación', 'Tarjeta', 'Efectivo', 'Bizum', 'Cheque']

export default function OtrosEstimacionPage({ tipo }: { tipo: 'ingreso' | 'gasto' }) {
  const ingreso = tipo === 'ingreso'
  const e = useEstimacion(ingreso ? 'ingresos' : 'gastos')
  const hoyIso = hoyEnMadrid()
  const anio = hoyTrimestre(hoyIso).anio
  const [vuelta, setVuelta] = useState(0)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [deTercero, setDeTercero] = useState<string | null>(null)
  const titulo = ingreso ? 'Introducción de otros ingresos' : 'Introducción de otros gastos'
  const vacio = (): OtroAGuardar => ({
    id: null, fecha: hoyIso, actividadId: e.datos?.reglas.actividadPorDefecto?.id ?? null, tercero: '', nif: '', cobroFecha: null, cobroMedio: '', cobroVence: null, cobroDatos: '',
    lineas: [{ grupo: (ingreso ? e.datos?.reglas.actividadPorDefecto?.grupoIngresos : e.datos?.reglas.actividadPorDefecto?.grupoGastos) ?? '', concepto: '', importe: '' }],
  })
  const [o, setO] = useState<OtroAGuardar | null>(null)

  const r = useLeer(e.accountId && e.companyId ? () => leerOtros(e.accountId!, e.companyId!, tipo, `${anio - 1}-01-01`, `${anio}-12-31`) : null, `${e.companyId}:otros:${tipo}:${anio}:${vuelta}`)
  const todos = useMemo(() => [...(r.datos ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero - a.numero), [r.datos])
  const lista = todos.filter((m) => !deTercero || m.tercero === deTercero)
  const aFicha = (m: OtroFicha): OtroAGuardar => ({
    id: m.id, fecha: m.fecha, actividadId: m.actividadId, tercero: m.tercero, nif: m.nif, cobroFecha: m.cobroFecha, cobroMedio: m.cobroMedio ?? '', cobroVence: m.cobroVence, cobroDatos: m.cobroDatos ?? '',
    lineas: m.lineas.map((l) => ({ grupo: l.grupo, concepto: l.concepto, importe: importeTxt(l.importe) })),
  })
  // Al abrir, el último apuntado (como ERP10); «Nuevo» lo vacía.
  const ficha = o ?? (todos[0] ? aFicha(todos[0]) : vacio())
  const pon = (c: Partial<OtroAGuardar>) => setO({ ...ficha, ...c })
  const ponLinea = (i: number, c: Partial<Linea>) => pon({ lineas: ficha.lineas.map((l, j) => (j === i ? { ...l, ...c } : l)) })
  const elegido = ficha.id ? todos.find((m) => m.id === ficha.id) ?? null : null
  const numAct = (id: string | null | undefined) => {
    const a = e.datos?.actividades.find((x) => x.id === id)
    return a ? (a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero) : null
  }

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={titulo} />

  const abrir = (m: OtroFicha) => { setAviso(null); setO(aFicha(m)) }
  const i = elegido ? lista.findIndex((m) => m.id === elegido.id) : -1
  const ir = (d: -1 | 1) => { const x = lista[i + d]; if (x) abrir(x) }
  const nombreGrupo = (c: string) => e.datos?.grupos.find((g) => g.codigo === c)?.descripcion ?? `Grupo ${c}`

  async function guardar() {
    if (!e.companyId) return
    setGuardando(true); setAviso(null)
    try {
      const x = await guardarOtro(e.companyId, tipo, ficha)
      setAviso({ tono: 'ok', texto: x.texto })
      setO({ ...ficha, id: x.id })
      setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha guardado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  async function borrar() {
    if (!e.companyId || !ficha.id) return
    if (!window.confirm(`¿Borrar el otro ${tipo} n.º ${elegido?.numero ?? ''}? Se borran también sus líneas.`)) return
    setGuardando(true); setAviso(null)
    try {
      const texto = await borrarOtro(e.companyId, ficha.id)
      setAviso({ tono: 'ok', texto }); setO(vacio()); setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha borrado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  const copiar = () => {
    setAviso({ tono: 'ok', texto: `Copiado el n.º ${elegido?.numero ?? ''} al ${fechaEs(mesSiguiente(ficha.fecha))}: revisa y pulsa Guardar (coge el siguiente número).` })
    setO({ ...ficha, id: null, fecha: mesSiguiente(ficha.fecha), cobroFecha: ficha.cobroFecha ? mesSiguiente(ficha.cobroFecha) : null, cobroVence: ficha.cobroVence ? mesSiguiente(ficha.cobroVence) : null,
      lineas: ficha.lineas.map((l) => ({ ...l })) })
  }
  const total = ficha.lineas.reduce((s, l) => s + Math.round(Number(l.importe.replace(/\./g, '').replace(',', '.')) * 100 || 0), 0)
  const listo = !!ficha.fecha && ficha.lineas.every((l) => l.grupo && l.concepto.trim() && l.importe.trim()) && !guardando
  const tercero = ingreso ? 'Cliente' : 'Proveedor'

  return (
    <div className="au au-in" data-llena="si" data-prueba={`otros-${tipo}`}>
      <header className="au-cab au-in-cab">
        <h1>{titulo}</h1>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Guardar" aria-label="Guardar" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title="Borrar" aria-label="Borrar" onClick={() => void borrar()} disabled={!ficha.id || guardando}><X aria-hidden /></button>
        <button type="button" className="au-ib" title="Nuevo" aria-label="Nuevo" onClick={() => { setO(vacio()); setAviso(null) }} disabled={guardando}><FilePlus2 aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Anterior" aria-label="Anterior" disabled={i <= 0} onClick={() => ir(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className="au-ib" title="Siguiente" aria-label="Siguiente" disabled={i < 0 || i >= lista.length - 1} onClick={() => ir(1)}><ChevronRight aria-hidden /></button>
        {!ingreso && <><span className="au-sepv" /><button type="button" className="au-hb" disabled={!ficha.id} title="El mismo, un mes después (la cuota de cada mes)" onClick={copiar}><Copy aria-hidden /> Copiar</button></>}
        <span className="au-esp" />
        <button type="button" className="au-ib" disabled title="Escanear: aún no está en Sumied" aria-label="Escanear"><ScanLine aria-hidden /></button>
        <button type="button" className="au-ib" disabled title="Adjuntar un documento: aún no está en Sumied" aria-label="Adjuntar"><Paperclip aria-hidden /></button>
      </header>
      <div className="au-in-cuerpo">
        <div className="au-in-izq">
          <div className="au-in-ficha au-in-ficha-otros" aria-label={`Ficha del otro ${tipo}`}>
            {aviso && <div className="au-caja" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {r.error && <div className="au-caja" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
            <div className="au-fila">
              <div className="au-campo" style={{ width: 60 }}><span>Año</span><div className="au-cc">{ficha.fecha.slice(0, 4)}</div></div>
              <div className="au-campo" style={{ flex: '1 1 240px' }}><span>Empresa</span><div className="au-cc" data-gris="si"><span className="au-nombre">{e.empresa?.razonSocial ?? e.empresa?.nombre}</span></div></div>
              <label className="au-campo" style={{ width: 240 }}><span>Actividad</span>
                <select className="au-control" aria-label="Actividad" value={ficha.actividadId ?? ''} onChange={(x) => pon({ actividadId: x.target.value || null })}>
                  <option value="">Sin actividad</option>
                  {(e.datos?.actividades ?? []).map((a) => <option key={a.id} value={a.id}>{numAct(a.id) ?? ''}  {a.descripcion}</option>)}
                </select>
              </label>
              <div className="au-campo" style={{ width: 64 }}><span>Número</span><div className="au-cc" data-gris="si" data-num="si">{elegido?.numero ?? ''}</div></div>
              <label className="au-campo" style={{ width: 120 }}><span>Fecha</span><input className="au-control" type="date" aria-label="Fecha" value={ficha.fecha} onChange={(x) => pon({ fecha: x.target.value })} /></label>
            </div>
            <div className="au-fila">
              <label className="au-campo" style={{ flex: '1 1 300px' }}><span>{tercero}</span>
                <input className="au-control" aria-label={tercero} maxLength={40} value={ficha.tercero} onChange={(x) => pon({ tercero: x.target.value })} /></label>
              <div className="au-campo"><span>&nbsp;</span>
                <button type="button" className="au-hb au-hb-campo" aria-pressed={!!deTercero && deTercero === ficha.tercero} disabled={!ficha.tercero.trim()}
                  title={`Ver abajo solo los de ${ficha.tercero}`} onClick={() => setDeTercero(deTercero === ficha.tercero ? null : ficha.tercero)}>Movimientos</button>
              </div>
              <label className="au-campo" style={{ width: 130 }}><span>N.I.F.</span><input className="au-control" aria-label="N.I.F." maxLength={15} value={ficha.nif} onChange={(x) => pon({ nif: x.target.value })} /></label>
            </div>
            <div className="au-bloque">
              <h3>{ingreso ? 'Ingresos' : 'Gastos'}</h3>
              {ficha.lineas.map((l, k) => (
                <div className="au-fila au-fila-justa au-linea-otro" key={k}>
                  <label className="au-campo" style={{ width: 410 }}>{k === 0 && <span>{ingreso ? 'Grupo de ingresos' : 'Grupo de gasto'}</span>}
                    <select className="au-control" aria-label={`Grupo de la línea ${k + 1}`} value={l.grupo} onChange={(x) => ponLinea(k, { grupo: x.target.value })}>
                      {!l.grupo && <option value="">Elige el grupo</option>}
                      {(e.datos?.grupos ?? []).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo}  {g.descripcion}</option>)}
                    </select></label>
                  <label className="au-campo" style={{ flex: '1 1 200px' }}>{k === 0 && <span>Concepto</span>}
                    <input className="au-control" aria-label={`Concepto de la línea ${k + 1}`} maxLength={40} value={l.concepto} onChange={(x) => ponLinea(k, { concepto: x.target.value })} /></label>
                  <label className="au-campo" style={{ width: 120 }}>{k === 0 && <span>Importe</span>}
                    <input className="au-control au-num" aria-label={`Importe de la línea ${k + 1}`} inputMode="decimal" value={l.importe} onChange={(x) => ponLinea(k, { importe: x.target.value })} /></label>
                  {k === ficha.lineas.length - 1
                    ? <button type="button" className="au-ib au-ib-campo" aria-label="Repartir en otro grupo" title="Repartir en otro grupo (otra línea)"
                      onClick={() => pon({ lineas: [...ficha.lineas, { grupo: l.grupo, concepto: '', importe: '' }] })}>+</button>
                    : <button type="button" className="au-ib au-ib-campo" aria-label={`Quitar la línea ${k + 1}`} title="Quitar esta línea" onClick={() => pon({ lineas: ficha.lineas.filter((_, j) => j !== k) })}>×</button>}
                </div>
              ))}
            </div>
            <div className="au-bloque">
              <h3>{ingreso ? 'Datos del cobro' : 'Datos del pago'}</h3>
              <div className="au-fila au-fila-justa">
                <label className="au-campo" style={{ width: 120 }}><span>Vencimiento</span><input className="au-control" type="date" aria-label="Vencimiento" value={ficha.cobroVence ?? ''} onChange={(x) => pon({ cobroVence: x.target.value || null })} /></label>
                <label className="au-campo" style={{ width: 120 }}><span>{ingreso ? 'Fecha cobro' : 'Fecha pago'}</span><input className="au-control" type="date" aria-label={ingreso ? 'Fecha cobro' : 'Fecha pago'} value={ficha.cobroFecha ?? ''} onChange={(x) => pon({ cobroFecha: x.target.value || null })} /></label>
                <label className="au-campo" style={{ width: 160 }}><span>{ingreso ? 'Medio de cobro' : 'Medio de pago'}</span>
                  <select className="au-control" aria-label={ingreso ? 'Medio de cobro' : 'Medio de pago'} value={ficha.cobroMedio} onChange={(x) => pon({ cobroMedio: x.target.value })}>
                    <option value="" />
                    {[...MEDIOS, ...(ficha.cobroMedio && !MEDIOS.includes(ficha.cobroMedio) ? [ficha.cobroMedio] : [])].map((m) => <option key={m} value={m}>{m}</option>)}
                  </select></label>
                <label className="au-campo" style={{ flex: '1 1 200px' }}><span>{ingreso ? 'Datos del cobro' : 'Datos del pago'}</span><input className="au-control" aria-label={ingreso ? 'Datos del cobro' : 'Datos del pago'} maxLength={60} value={ficha.cobroDatos} onChange={(x) => pon({ cobroDatos: x.target.value })} /></label>
                <div className="au-campo" style={{ width: 120 }}><span>Importe</span><div className="au-cc" data-num="si" title="El total de las líneas">{eur(total)}</div></div>
              </div>
            </div>
          </div>
          <section className="au-in-lista" aria-label={ingreso ? 'Últimos ingresos' : 'Últimos gastos'}>
            <div className="au-in-lista-cab">
              <b>{ingreso ? 'Últimos ingresos' : 'Últimos gastos'}</b>
              {deTercero && <span className="au-chip" data-tono="az">De {deTercero} <button type="button" className="au-chip-x" aria-label="Ver todos" onClick={() => setDeTercero(null)}>×</button></span>}
            </div>
            <div className="au-tabla-scroll">
              <table className="au-in-tabla">
                <thead><tr><th className="au-num">Número</th><th>Fecha</th><th>{tercero}</th><th>{ingreso ? 'Grupo de ingreso' : 'Grupo de gasto'}</th><th>Concepto</th><th className="au-num">Importe</th><th>Origen</th></tr></thead>
                <tbody>
                  {!r.datos && !r.error && <tr><td colSpan={7} className="au-vacia">Leyendo…</td></tr>}
                  {r.datos && lista.length === 0 && <tr><td colSpan={7} className="au-vacia">Sin otros {tipo}s apuntados.</td></tr>}
                  {lista.map((m) => (
                    <tr key={m.id} data-clic="si" tabIndex={0} aria-selected={m.id === ficha.id} onClick={() => abrir(m)} onKeyDown={(k) => { if (k.key === 'Enter') abrir(m) }}>
                      <td className="au-num">{m.numero}</td><td>{fechaEs(m.fecha)}</td><td className="au-corta">{m.tercero}</td>
                      <td className="au-corta">{[...new Set(m.lineas.map((l) => nombreGrupo(l.grupo)))].join(', ')}</td>
                      <td className="au-corta au-apoyo">{m.lineas.map((l) => l.concepto).join(' · ')}</td>
                      <td className="au-num">{eur(m.lineas.reduce((s, l) => s + l.importe, 0))}</td>
                      <td>{m.erp10
                        ? <span className="au-chip" data-tono="az" title={`Traído de ERP10${m.creadoPor ? ` por ${m.creadoPor}` : ''}: en ERP10 es el n.º ${m.erp10.numero} del ${m.erp10.ejercicio}, actividad ${m.erp10.actividad}; aquí, el ${m.numero}`}>Traído de ERP10 · n.º {m.erp10.numero}</span>
                        : <span className="au-chip" data-tono="gris" title={m.creadoPor ? `Apuntado por ${m.creadoPor}` : undefined}>A mano</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
