// src/modules/conta/estimacion/FacturasEstimacionPage.tsx
//
// AUT1b · Contabilidad › Ingresos / Gastos › «Introducción de facturas expedidas» y «… recibidas» de un autónomo en
// estimación, fiel a la maqueta aprobada (autónomos, 12/12: #expedidas y #recibidas). Rehecha entera (Julio, 13/12 10:04:
// «quiero esto o algo parecido, pero no el pegote entregado»).
//
// Cómo es, de arriba abajo y de izquierda a derecha, como la maqueta:
//   · la barra de ERP10: Guardar, Borrar, Nueva · anterior / siguiente · «Ficha cliente» («Ficha proveedor»);
//   · a la izquierda, la ficha: el aviso «Propuesta por Sumied» (de qué factura viene y por qué esa actividad y ese grupo)
//     con «Ver en Facturación» y «Guardar»; cabecera (Año, Empresa, Actividad, Número, [Fecha introducción], Fecha
//     factura; Cliente/Proveedor con «Movimientos», N.I.F., N.º factura, Tipo de operación); I.V.A. en 4 líneas, Recargo,
//     Retención (tipo, «Incluir en 347», base, %, cuota), Suplidos y Total; Grupo, Concepto e Importe; y «Cobro factura» /
//     «Pago factura» con lo que Sumied ya sabe (el cobro casado con la factura; el pago de Compras);
//   · debajo, «Últimas facturas» con «Todas / Propuestas por Sumied (N)» y su Estado. A 1366 la ficha hace scroll dentro
//     de su sitio y la lista guarda al menos 6 filas a la vista (el encargo AUT1b: la ficha no se come la lista);
//   · a la derecha, el PDF de la factura (el que emitió Sumied; el de la recibida, el que llegó a Compras).
//
// Lo que pone Sumied va marcado (verde agua con la esquina) mientras es una propuesta. Hasta Guardar, la factura no entra
// en los libros; Guardar le da su número (conta_estimacion_guardar) y confirma con la frase de la base (regla 8). Borrar
// la quita de los libros (vuelve a ser propuesta): la factura emitida se anula en Facturación, no aquí.

import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, FilePlus2, FileText, Paperclip, Printer, Save, ScanLine, UserRoundPlus, X } from 'lucide-react'
import { rutaConta, CONTA } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { PapelPdf } from '@/modules/conta/documentos/PapelPdf'
import { urlDelPdf } from '@/modules/conta/services/ventasService'
import { getReceiptFileUrl } from '@/modules/supply/services/goodsReceiptService'
import {
  guardarFactura, leerEmitidas, leerExtrasEmitidas, leerGruposPuestos, leerRecibidas, quitarDeLosLibros,
  type CobroAGuardar, type ExtraEmitida,
} from '@/modules/conta/services/estimacionService'
import { eur, fechaEs, grupoDeFactura, type FacturaParaLibro, type GrupoPuesto, type TipoLibro } from './libro'
import { esEstimacion } from './regimen'
import { hoyTrimestre, useEstimacion } from './useEstimacion'
import { SinEstimacion } from './SinEstimacion'
import './estimacion.css'

type Estado = 'propuesta' | 'guardada'
const MEDIOS = ['Transferencia', 'Domiciliación', 'Tarjeta', 'Bizum', 'Efectivo', 'Cheque', 'Cargo en cuenta', 'Abono en cuenta']
const importeTxt = (c: number | null | undefined) => (c == null ? '' : eur(c).replace(/\./g, ''))

/** Un campo de la ficha con su etiqueta encima. `prop`: lo ha puesto Sumied (marcado como en la maqueta). */
function Campo({ etiqueta, ancho, flex, prop, children, num, gris, titulo }: {
  etiqueta: string; ancho?: number; flex?: string; prop?: boolean; children: ReactNode; num?: boolean; gris?: boolean; titulo?: string
}) {
  return (
    <div className="au-campo" style={{ width: ancho, flex }}>
      <span>{etiqueta}</span>
      <div className="au-cc" data-prop={prop ? 'si' : undefined} data-num={num ? 'si' : undefined} data-gris={gris ? 'si' : undefined} title={titulo}>{children}</div>
    </div>
  )
}

export default function FacturasEstimacionPage({ tipo }: { tipo: TipoLibro }) {
  const e = useEstimacion(tipo)
  const navegar = useNavigate()
  const emitidas = tipo === 'ingresos'
  const documento = emitidas ? 'emitida' : 'recibida'
  const titulo = emitidas ? 'Introducción de facturas expedidas' : 'Introducción de facturas recibidas'
  const anio = hoyTrimestre(hoyEnMadrid()).anio
  const [vuelta, setVuelta] = useState(0)
  const [elegida, setElegida] = useState<string | null>(null)
  const [pestana, setPestana] = useState<'todas' | 'propuestas'>('todas')
  const [deTercero, setDeTercero] = useState<string | null>(null)
  const [edicion, setEdicion] = useState<{ id: string; grupo: string; actividad: string; cobro: CobroAGuardar } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)

  // Las facturas del año, las guardadas y lo que Sumied sabe de cada una (las emitidas: su cobro, su vencimiento, su PDF).
  const r = useLeer(e.accountId && e.companyId ? async () => {
    const a = e.accountId!, c = e.companyId!
    const desde = `${anio - 1}-12-01`, hasta = `${anio}-12-31`
    const [facturas, puestos] = await Promise.all([
      emitidas ? leerEmitidas(a, c, desde, hasta) : leerRecibidas(a, c, desde, hasta).then((x) => x.facturas),
      leerGruposPuestos(a, c, documento),
    ])
    const extras = emitidas ? await leerExtrasEmitidas(a, c, facturas.map((f) => f.id)) : new Map<string, ExtraEmitida>()
    return { facturas, puestos, extras }
  } : null, `${e.companyId}:facturas:${tipo}:${anio}:${vuelta}`)

  const todas = useMemo(() => [...(r.datos?.facturas ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero, 'es', { numeric: true })), [r.datos])
  const estadoDe = (x: FacturaParaLibro): Estado => (r.datos?.puestos.has(x.id) ? 'guardada' : 'propuesta')
  const nPropuestas = todas.filter((x) => estadoDe(x) === 'propuesta').length
  const lista = todas.filter((x) => (pestana === 'todas' || estadoDe(x) === 'propuesta') && (!deTercero || x.tercero === deTercero))
  // Al abrir, la primera propuesta (lo que hay que revisar); si no hay, la última.
  const f: FacturaParaLibro | null = todas.find((x) => x.id === elegida) ?? todas.find((x) => estadoDe(x) === 'propuesta') ?? todas[0] ?? null
  const puesto: GrupoPuesto | undefined = f ? r.datos?.puestos.get(f.id) : undefined
  const extra = f && emitidas ? r.datos?.extras.get(f.id) : undefined
  const estado: Estado = f && puesto ? 'guardada' : 'propuesta'
  const prop = !!f && estado === 'propuesta'

  const porId = useMemo(() => new Map((e.datos?.actividades ?? []).map((a) => [a.id, a])), [e.datos])
  const actDe = (id: string | null | undefined) => (id ? porId.get(id) : undefined) ?? e.datos?.reglas.actividadPorDefecto ?? null
  const numAct = (a: { id: string; numero: number | null } | null) => (a ? (a.id === e.datos?.reglas.actividadPorDefecto?.id ? e.datos.reglas.actividadPorDefecto.numero : a.numero) : null)
  const propuesto = f && e.datos ? grupoDeFactura(tipo, f, undefined, actDe(null), e.datos.reglas) : { grupo: null, de: '' }

  // El cobro (pago) que Sumied ya sabe: el guardado; si no, el casado con la factura (emitidas) o el de Compras (recibidas).
  const cobroSabido = (): { c: CobroAGuardar; de: string | null } => {
    if (!f) return { c: { vence: '', fecha: '', medio: '', datos: '', importe: '' }, de: null }
    if (puesto?.cobro && (puesto.cobro.fecha || puesto.cobro.medio || puesto.cobro.importe != null || puesto.cobro.vence)) {
      const g = puesto.cobro
      return { c: { vence: g.vence ?? '', fecha: g.fecha ?? '', medio: g.medio ?? '', datos: g.datos ?? '', importe: importeTxt(g.importe) }, de: null }
    }
    if (emitidas) {
      const cs = extra?.cobros ?? []
      if (cs.length) {
        const u = cs[cs.length - 1]
        const total = cs.reduce((s, x) => s + x.importe, 0)
        return { c: { vence: extra?.vence ?? '', fecha: u.fecha, medio: u.medio ?? '', datos: u.nota ?? (u.medio ? `Cobro apuntado en Sumied · ${u.medio}` : 'Cobro apuntado en Sumied'), importe: importeTxt(total) }, de: 'cobro' }
      }
      return { c: { vence: extra?.vence ?? '', fecha: '', medio: '', datos: '', importe: '' }, de: extra?.vence ? 'vence' : null }
    }
    const rc = f.recibida
    if (rc?.pagada) return { c: { vence: rc.vence ?? '', fecha: rc.pagada, medio: rc.medio ?? '', datos: 'Pagada en Compras', importe: importeTxt(f.total) }, de: 'cobro' }
    return { c: { vence: rc?.vence ?? '', fecha: '', medio: '', datos: '', importe: '' }, de: rc?.vence ? 'vence' : null }
  }
  const sabido = cobroSabido()
  const enEdicion = edicion && f && edicion.id === f.id ? edicion : null
  const grupo = enEdicion?.grupo ?? puesto?.grupo ?? propuesto.grupo ?? ''
  const actividadId = enEdicion?.actividad ?? puesto?.actividadId ?? actDe(null)?.id ?? ''
  const cobro = enEdicion?.cobro ?? sabido.c
  const editar = (c: Partial<{ grupo: string; actividad: string; cobro: Partial<CobroAGuardar> }>) => f && setEdicion({
    id: f.id, grupo: c.grupo ?? grupo, actividad: c.actividad ?? actividadId, cobro: { ...cobro, ...(c.cobro ?? {}) },
  })
  const cobroProp = (k: keyof CobroAGuardar) => !enEdicion && !puesto && sabido.de !== null && !!sabido.c[k]

  // El PDF de la factura: el que emitió Sumied (Facturación) o el que llegó a Compras.
  const rutaPdf = emitidas ? extra?.pdf ?? null : f?.recibida?.documento ?? null
  const pdf = useLeer(rutaPdf ? async () => {
    const url = emitidas ? await urlDelPdf(rutaPdf) : await getReceiptFileUrl(rutaPdf)
    return url ? { url, foto: !emitidas && !/\.pdf($|\?)/i.test(rutaPdf) } : null
  } : null, `pdf:${rutaPdf}`)

  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que={titulo} />

  const nombreGrupo = (c: string | null | undefined) => (c ? e.datos?.grupos.find((g) => g.codigo === c)?.descripcion ?? `Grupo ${c}` : '')
  const i = f ? lista.findIndex((x) => x.id === f.id) : -1
  const elegir = (id: string) => { if (id !== f?.id) setAviso(null); setElegida(id) }
  const ir = (d: -1 | 1) => { const x = lista[i + d]; if (x) elegir(x.id) }
  const listo = !!f && !!grupo && !guardando
  const actF = actDe(actividadId || null)
  const ivas = f?.ivas?.length ? f.ivas : f && f.base ? [{ pct: Math.round((f.iva / f.base) * 100), base: f.base, cuota: f.iva }] : []
  const recargo = emitidas ? extra?.recargo ?? 0 : f?.recibida?.recargo ?? 0
  const suplidos = emitidas ? extra?.suplidos ?? 0 : 0
  const retPct = f && f.retencion ? (f.retencionPct ?? Math.round((f.retencion / f.base) * 100)) : null
  const fichaTercero = () => {
    if (!f) return
    if (emitidas && extra?.partyId) navegar(rutaConta(CONTA.rutas.tercero.replace(':partyId', extra.partyId)))
    else if (!emitidas && f.recibida?.proveedorId) navegar(rutaConta(CONTA.rutas.fichaProveedor.replace(':supplierId', f.recibida.proveedorId)))
  }
  const hayFicha = emitidas ? !!extra?.partyId : !!f?.recibida?.proveedorId

  async function guardar() {
    if (!f || !e.companyId || !grupo) return
    setGuardando(true); setAviso(null)
    try {
      const x = await guardarFactura(e.companyId, documento, f.id, grupo, actividadId || null, cobro)
      setAviso({ tono: 'ok', texto: x.texto })
      setEdicion(null); setElegida(f.id); setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha guardado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }
  async function borrar() {
    if (!f || !e.companyId || !puesto) return
    if (!window.confirm(`¿Quitar la factura ${f.numero} de los libros? Vuelve a ser una propuesta de Sumied; la factura no se borra.`)) return
    setGuardando(true); setAviso(null)
    try {
      const texto = await quitarDeLosLibros(e.companyId, documento, f.id)
      setAviso({ tono: 'ok', texto }); setEdicion(null); setVuelta((v) => v + 1)
    } catch (err) {
      setAviso({ tono: 'mal', texto: `No se ha quitado: ${err instanceof Error ? err.message : String(err)}` })
    } finally { setGuardando(false) }
  }

  const tercero = emitidas ? 'Cliente' : 'Proveedor'
  const deDonde = f ? (emitidas
    ? <>desde la factura <b>{f.numero}</b> emitida en Facturación el {fechaEs(extra?.emitidaEl?.slice(0, 10) ?? f.fecha)}{f.serie ? <> (serie {f.serie} → actividad {numAct(actDe(null)) ?? 'sin número'})</> : null}.</>
    : <>desde la factura <b>{f.numero}</b> de {f.tercero || 'su proveedor'}, aprobada en Compras{f.recibida?.aprobada ? ` el ${fechaEs(f.recibida.aprobada)}` : ''}.</>) : null

  return (
    <div className="au au-in" data-prueba={`facturas-${tipo}`}>
      <header className="au-cab au-in-cab">
        <h1>{titulo}</h1>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Guardar" aria-label="Guardar la factura" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /></button>
        <button type="button" className="au-ib" title={puesto ? 'Borrar: quitarla de los libros (vuelve a propuesta)' : emitidas ? 'Una factura emitida se anula en Facturación, no aquí' : 'Una factura recibida se descarta en Compras, no aquí'}
          aria-label="Borrar" onClick={() => void borrar()} disabled={!puesto || guardando}><X aria-hidden /></button>
        <button type="button" className="au-ib" title={emitidas ? 'Nueva: las facturas se emiten en Facturación' : 'Nueva: las facturas llegan a Compras (súbela allí)'} aria-label="Nueva"
          onClick={() => navegar(rutaConta(emitidas ? CONTA.rutas.nuevaFacturaVenta : 'documentos'))}><FilePlus2 aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-ib" title="Anterior" aria-label="Anterior" disabled={i <= 0} onClick={() => ir(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className="au-ib" title="Siguiente" aria-label="Siguiente" disabled={i < 0 || i >= lista.length - 1} onClick={() => ir(1)}><ChevronRight aria-hidden /></button>
        <span className="au-sepv" />
        <button type="button" className="au-hb" disabled={!hayFicha} title={hayFicha ? undefined : `Esta factura no tiene ficha de ${tercero.toLowerCase()} en Sumied`} onClick={fichaTercero}>
          <UserRoundPlus aria-hidden /> Ficha {tercero.toLowerCase()}
        </button>
      </header>
      <div className="au-in-cuerpo">
        <div className="au-in-izq">
          <div className="au-in-ficha" aria-label="Ficha de la factura">
            {aviso && <div className="au-caja" data-tono={aviso.tono} role="status"><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
            {r.error && <div className="au-caja" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
            {!f && r.datos && <div className="au-caja" data-tono="info"><span className="au-ic">i</span><div>Sin facturas {emitidas ? 'expedidas' : 'recibidas'} en {anio}. {emitidas ? 'Las facturas se emiten en Facturación y llegan aquí como propuesta.' : 'Las facturas llegan a Compras y, aprobadas, aquí como propuesta.'}</div></div>}
            {f && prop && (
              <div className="au-caja au-propuesta" data-tono="prop" data-prueba="aviso-propuesta">
                <span className="au-ic">S</span>
                <div><b>Propuesta por Sumied</b> {deDonde} Revisa y pulsa <b>Guardar</b>: hasta entonces no entra en los libros.</div>
                <div className="au-propuesta-botones">
                  {emitidas && <button type="button" className="au-hb" onClick={() => navegar(rutaConta(CONTA.rutas.facturaVenta.replace(':facturaId', f.id)))}>Ver en Facturación</button>}
                  {!emitidas && <button type="button" className="au-hb" onClick={() => navegar(rutaConta('documentos'))}>Ver en Compras</button>}
                  <button type="button" className="au-hb" data-tipo="pri" onClick={() => void guardar()} disabled={!listo}><Save aria-hidden /> {guardando ? 'Guardando…' : 'Guardar'}</button>
                </div>
              </div>
            )}
            {f && (
              <>
                <div className="au-fila">
                  <Campo etiqueta="Año" ancho={60}>{f.fecha.slice(0, 4)}</Campo>
                  <Campo etiqueta="Empresa" flex="1 1 200px" gris><span className="au-nombre">{e.empresa?.razonSocial ?? e.empresa?.nombre}</span></Campo>
                  <label className="au-campo" style={{ flex: '1 1 200px' }}><span>Actividad</span>
                    <select className="au-control" data-prop={prop && !enEdicion ? 'si' : undefined} value={actividadId} onChange={(x) => editar({ actividad: x.target.value })} aria-label="Actividad">
                      {!actividadId && <option value="">Sin actividad</option>}
                      {(e.datos?.actividades ?? []).map((a) => <option key={a.id} value={a.id}>{numAct(a) ?? ''}{numAct(a) ? '  ' : ''}{a.descripcion}</option>)}
                    </select>
                  </label>
                  <Campo etiqueta="Número" ancho={70} gris num>{puesto?.numero ?? ''}</Campo>
                  {!emitidas && <Campo etiqueta="Fecha introducción" ancho={120}>{fechaEs(f.recibida?.introducida ?? '')}</Campo>}
                  <Campo etiqueta="Fecha factura" ancho={110} prop={prop}>{fechaEs(f.fecha)}</Campo>
                </div>
                <div className="au-fila">
                  <Campo etiqueta={tercero} flex="1 1 220px" prop={prop}><span className="au-nombre">{f.tercero || '—'}</span></Campo>
                  <div className="au-campo"><span>&nbsp;</span>
                    <button type="button" className="au-hb au-hb-campo" aria-pressed={deTercero === f.tercero} disabled={!f.tercero}
                      title={`Ver abajo solo las facturas de ${f.tercero}`} onClick={() => setDeTercero(deTercero === f.tercero ? null : f.tercero)}>Movimientos</button>
                  </div>
                  <Campo etiqueta="N.I.F." ancho={112} prop={prop}>{f.nif || ''}</Campo>
                  <Campo etiqueta="N.º factura" ancho={120} prop={prop}>{f.numero}</Campo>
                  <Campo etiqueta="Tipo de operación" ancho={160}>{extra?.pais && extra.pais.toUpperCase() !== 'ES' ? 'Operaciones con el extranjero' : 'Operaciones interiores'}</Campo>
                </div>
                <div className="au-bloques">
                  <div className="au-bloque au-b-iva"><h3>I.V.A.</h3>
                    <div className="au-rej au-rej3"><span>Bases</span><span>%</span><span>Cuotas</span>
                      {[0, 1, 2, 3].map((k) => (
                        <div key={k} className="au-rej-fila">
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? eur(ivas[k].base) : ''}</div>
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? ivas[k].pct : ''}</div>
                          <div className="au-cc" data-num="si" data-prop={prop && ivas[k] ? 'si' : undefined}>{ivas[k] ? eur(ivas[k].cuota) : ''}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="au-bloque au-b-rec"><h3>Recargo eq.</h3>
                    <div className="au-rej au-rej2"><span>%</span><span>Cuotas</span>
                      {[0, 1, 2, 3].map((k) => (
                        <div key={k} className="au-rej-fila"><div className="au-cc" data-num="si" /><div className="au-cc" data-num="si" data-prop={prop && k === 0 && recargo ? 'si' : undefined}>{k === 0 && recargo ? eur(recargo) : ''}</div></div>
                      ))}
                    </div>
                  </div>
                  <div className="au-bloque au-b-ret"><h3>Retención</h3>
                    <div className="au-fila au-fila-justa">
                      <Campo etiqueta="Tipo de retención" flex="1 1 140px" prop={prop && !!f.retencion}>{f.retencion ? (emitidas ? 'Profesionales' : 'Con retención') : ''}</Campo>
                      <label className="au-check" title="Una factura con retención no va al 347"><input type="checkbox" checked={false} disabled readOnly /> Incluir en 347</label>
                    </div>
                    <div className="au-fila au-fila-justa">
                      <Campo etiqueta="Base" flex="2 1 80px" num prop={prop && !!f.retencion}>{f.retencion ? eur(f.base) : ''}</Campo>
                      <Campo etiqueta="%" ancho={52} num prop={prop && !!f.retencion}>{retPct ?? ''}</Campo>
                      <Campo etiqueta="Cuota" flex="2 1 80px" num prop={prop && !!f.retencion}>{f.retencion ? eur(f.retencion) : ''}</Campo>
                    </div>
                  </div>
                  <div className="au-b-tot">
                    <div className="au-bloque"><h3>Suplidos</h3><div className="au-cc" data-num="si">{suplidos ? eur(suplidos) : ''}</div></div>
                    <div className="au-bloque"><h3>Total factura</h3><div className="au-cc au-total" data-num="si" data-prop={prop ? 'si' : undefined}>{eur(f.total)}</div></div>
                  </div>
                </div>
                <div className="au-fila">
                  <label className="au-campo" style={{ flex: '1 1 260px' }}><span>{emitidas ? 'Grupo de ingresos' : 'Grupo de gastos'}</span>
                    <select className="au-control" data-prop={prop && !enEdicion ? 'si' : undefined} value={grupo} onChange={(x) => editar({ grupo: x.target.value })} aria-label={emitidas ? 'Grupo de ingresos' : 'Grupo de gastos'}>
                      {!grupo && <option value="">Elige el grupo</option>}
                      {(e.datos?.grupos ?? []).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo}  {g.descripcion}</option>)}
                    </select>
                  </label>
                  <Campo etiqueta="Concepto" flex="2 1 260px" prop={prop} titulo={f.concepto}>{f.concepto || (emitidas ? '' : f.tercero)}</Campo>
                  <Campo etiqueta="Importe" ancho={110} num prop={prop}>{eur(f.base)}</Campo>
                  <div className="au-campo"><span>&nbsp;</span>
                    <button type="button" className="au-ib au-ib-campo" disabled aria-label="Repartir en otro grupo" title="Repartir una factura en varios grupos aún no está: una factura va a un grupo">+</button>
                  </div>
                </div>
                <div className="au-bloque au-b-cobro" aria-label={emitidas ? 'Cobro factura' : 'Pago factura'}>
                  <h3>{emitidas ? 'Cobro factura' : 'Pago factura'}</h3>
                  <div className="au-fila au-fila-justa">
                    <label className="au-campo" style={{ width: 120 }}><span>Vencimiento</span>
                      <input className="au-control" type="date" data-prop={cobroProp('vence') ? 'si' : undefined} value={cobro.vence} onChange={(x) => editar({ cobro: { vence: x.target.value } })} aria-label="Vencimiento" /></label>
                    <label className="au-campo" style={{ width: 120 }}><span>{emitidas ? 'Fecha cobro' : 'Fecha pago'}</span>
                      <input className="au-control" type="date" data-prop={cobroProp('fecha') ? 'si' : undefined} value={cobro.fecha} onChange={(x) => editar({ cobro: { fecha: x.target.value } })} aria-label={emitidas ? 'Fecha cobro' : 'Fecha pago'} /></label>
                    <label className="au-campo" style={{ width: 150 }}><span>{emitidas ? 'Medio de cobro' : 'Medio de pago'}</span>
                      <select className="au-control" data-prop={cobroProp('medio') ? 'si' : undefined} value={cobro.medio} onChange={(x) => editar({ cobro: { medio: x.target.value } })} aria-label={emitidas ? 'Medio de cobro' : 'Medio de pago'}>
                        <option value="" />
                        {[...MEDIOS, ...(cobro.medio && !MEDIOS.includes(cobro.medio) ? [cobro.medio] : [])].map((m) => <option key={m} value={m}>{m}</option>)}
                      </select></label>
                    <label className="au-campo" style={{ flex: '1 1 160px' }}><span>{emitidas ? 'Datos del cobro / N.º de cheque' : 'Datos del pago'}</span>
                      <input className="au-control" maxLength={60} data-prop={cobroProp('datos') ? 'si' : undefined} value={cobro.datos} onChange={(x) => editar({ cobro: { datos: x.target.value } })} aria-label={emitidas ? 'Datos del cobro' : 'Datos del pago'} /></label>
                    <label className="au-campo" style={{ width: 110 }}><span>Importe</span>
                      <input className="au-control au-num" inputMode="decimal" data-prop={cobroProp('importe') ? 'si' : undefined} value={cobro.importe} onChange={(x) => editar({ cobro: { importe: x.target.value } })} aria-label={emitidas ? 'Importe cobrado' : 'Importe pagado'} /></label>
                  </div>
                </div>
                {estado === 'guardada' && (
                  <p className="au-nota au-guardada">Guardada con el número {puesto?.numero ?? '(sin número: guárdala otra vez para dárselo)'}{puesto?.quien ? ` por ${puesto.quien}` : ''}{puesto?.cuando ? ` el ${fechaEs(puesto.cuando.slice(0, 10))}` : ''}: está en el libro de {tipo}, en el grupo {grupo} {nombreGrupo(grupo)}{actF ? `, actividad ${numAct(actF) ?? ''} ${actF.descripcion}` : ''}.</p>
                )}
              </>
            )}
          </div>
          <section className="au-in-lista" aria-label={emitidas ? 'Últimas facturas expedidas' : 'Últimas facturas recibidas'}>
            <div className="au-in-lista-cab">
              <b>Últimas facturas</b>
              <div className="au-seg" role="group" aria-label="Qué facturas">
                <button type="button" aria-pressed={pestana === 'todas'} onClick={() => setPestana('todas')}>Todas</button>
                <button type="button" aria-pressed={pestana === 'propuestas'} onClick={() => setPestana('propuestas')}>Propuestas por Sumied ({nPropuestas})</button>
              </div>
              {deTercero && <span className="au-chip" data-tono="az">De {deTercero} <button type="button" className="au-chip-x" aria-label="Ver todas" onClick={() => setDeTercero(null)}>×</button></span>}
              <span className="au-esp" />
              <span className="au-leyenda"><i aria-hidden /> Propuesto por Sumied</span>
            </div>
            <div className="au-tabla-scroll">
              <table className="au-in-tabla">
                <thead><tr>
                  <th className="au-num">Número</th><th>Fecha</th>{!emitidas && <th>Introducida</th>}<th>N.º factura</th><th>{tercero}</th>
                  <th>{emitidas ? 'Grupo de ingreso' : 'Grupo de gasto'}</th><th className="au-num">Total factura</th><th>Estado</th>
                </tr></thead>
                <tbody>
                  {!r.datos && !r.error && <tr><td colSpan={8} className="au-vacia">Leyendo las facturas…</td></tr>}
                  {r.datos && lista.length === 0 && <tr><td colSpan={8} className="au-vacia">{pestana === 'propuestas' ? 'Ninguna propuesta por guardar.' : `Sin facturas ${emitidas ? 'expedidas' : 'recibidas'}.`}</td></tr>}
                  {lista.map((x) => {
                    const p = r.datos?.puestos.get(x.id)
                    const g = p?.grupo ?? (e.datos ? grupoDeFactura(tipo, x, undefined, actDe(null), e.datos.reglas).grupo : null)
                    return (
                      <tr key={x.id} data-clic="si" aria-selected={x.id === f?.id} tabIndex={0} onClick={() => elegir(x.id)} onKeyDown={(k) => { if (k.key === 'Enter') elegir(x.id) }}>
                        <td className="au-num">{p?.numero ?? ''}</td><td>{fechaEs(x.fecha)}</td>{!emitidas && <td>{fechaEs(x.recibida?.introducida ?? '')}</td>}
                        <td>{x.numero}</td><td className="au-corta">{x.tercero}</td>
                        <td className="au-corta">{g ? nombreGrupo(g) : <span className="au-chip" data-tono="mal">Sin grupo</span>}</td>
                        <td className="au-num">{eur(x.total)}</td>
                        <td>{p ? <span className="au-chip" data-tono="gris">Guardada</span> : <span className="au-chip" data-tono="prop">Propuesta</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <aside className="au-pdf" aria-label="El PDF de la factura">
          <div className="au-pdf-barra">
            <FileText aria-hidden /><span className="au-pdf-nombre">{f ? (rutaPdf ? `Factura ${f.numero}.pdf` : 'Sin PDF') : ''}</span>
            <span className="au-esp" />
            <button type="button" className="au-ib" disabled title="Escanear: aún no está en Sumied" aria-label="Escanear"><ScanLine aria-hidden /></button>
            <button type="button" className="au-ib" disabled title={emitidas ? 'El PDF es el que emitió Sumied en Facturación' : 'El documento se adjunta en Compras'} aria-label="Adjuntar"><Paperclip aria-hidden /></button>
            <button type="button" className="au-ib" disabled={!pdf.datos} title="Imprimir (lo abre para imprimirlo)" aria-label="Imprimir" onClick={() => { if (pdf.datos) window.open(pdf.datos.url, '_blank', 'noopener') }}><Printer aria-hidden /></button>
          </div>
          <div className="au-pdf-cuerpo" data-prueba="pdf-factura">
            {f && rutaPdf && !pdf.datos && !pdf.error && <p className="au-pdf-vacio" aria-busy="true">Cargando el PDF…</p>}
            {f && rutaPdf && pdf.datos && <div className="au-pdf-hoja">{pdf.datos.foto ? <img src={pdf.datos.url} alt={`Factura ${f.numero}`} /> : <PapelPdf url={pdf.datos.url} titulo={`Factura ${f.numero}`} />}</div>}
            {f && (!rutaPdf || pdf.error || (pdf.datos === null && !!rutaPdf)) && (
              <div className="au-pdf-vacio"><FileText aria-hidden /><b>Sin PDF</b>
                <span>{emitidas ? 'Esta factura no tiene el PDF de Facturación (llegó de otro programa o es anterior).' : 'Esta factura llegó a Compras sin documento: adjúntalo allí.'}</span></div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
