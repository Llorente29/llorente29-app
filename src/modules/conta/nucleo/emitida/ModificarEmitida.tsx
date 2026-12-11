// src/modules/conta/nucleo/emitida/ModificarEmitida.tsx
//
// E8 · Modificar una factura emitida desde su ficha (Julio, 09/12; maqueta E8 aprobada, cinco estados):
//   · CondicionesEmitida: debajo de la barra, en consulta, las tres condiciones (no enviada a VeriFactu, trimestre sin
//     presentar, no enviada al cliente) en verde, «Modificada el … por …» y si salió a ERP10; o, si no se puede, el aviso
//     amable con el porqué en palabras y «Hacer la rectificativa».
//   · ModificarEmitida: el modo Modificar. Franja azul «Estás modificando … El número no cambia»; lo que se puede tocar en
//     blanco con borde, lo fijo en gris con candado, lo calculado en gris; lo cambiado en naranja con «antes: …»; el
//     asiento que se genera en vivo; a la derecha el documento con los cambios y el historial. «Deshacer» (Esc) y
//     «Guardar» (F2), que abre el cuadro de confirmar (antes → después, lo que hará Sumied, ERP10 si aplica y la casilla del
//     pagador de GoCardless).
//   · HistorialEmitida: quién, cuándo, y cada dato con su antes y su después; «Falta cambiarla en ERP10» con «Ya está cambiada».
// La base manda: conta_venta_se_puede_modificar y conta_venta_modificar_emitida (1530) comprueban lo mismo y rehacen el
// asiento de verdad; aquí solo se enseña en vivo lo que va a salir.

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, ExternalLink, FileText, History, Info, Lock, Pencil, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { tabla } from '@/modules/conta/services/bd'
import { hacerPdfs } from '@/modules/conta/services/pdfsQueFaltanService'
import { BarraHerramientas, Boton, Fila, Recuadro } from '@/modules/conta/piel/piezas'
import { Ventana } from '../piezas/Ventana'
import { cifra } from '../ficha/textos'
import {
  asientoEnVivo, buscarClientes, cifras, datoEnPalabras, erp10YaCambiada, guardarModificacion, historialDe, importeLinea, leerCatalogos, leerEmitida, loQueCambia,
  redondear, ROTULO_CAMPO, type Apunte, type Cliente, type Evento, type Linea, type SePuede, type Suplido,
} from './modificar'
import './modificar.css'

const fecha = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const fechaHora = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })} ${d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}` }
const euros = (x: number) => `${cifra(x)} €`
const Ok = () => <CheckCircle2 aria-hidden="true" />

// ── Consulta: la línea de las tres condiciones, o el aviso de «no se puede» ─────────────────────────────────────────────
export function CondicionesEmitida({ se, alVerHistorial, alRectificar, rectificando }: {
  se: SePuede; alVerHistorial: () => void; alRectificar: () => void; rectificando: boolean
}) {
  const c = se.condiciones
  if (!se.puede && se.porque) {
    return (
      <>
        <div className="e8-cond" data-prueba="e8-condiciones" data-puede="no">
          <span>Se puede modificar:</span>
          {[['verifactu', c.verifactu.ok, 'No enviada a VeriFactu', 'Enviada a VeriFactu'], ['trimestre', c.trimestre.ok, 'Trimestre sin presentar', 'Trimestre presentado'],
            ['enviada', c.enviada.ok, 'No enviada al cliente', 'Enviada al cliente']].map(([k, ok, si, no]) => (
            <span key={String(k)} className={ok ? 'e8-ok' : 'e8-no'}>{ok ? <Ok /> : <AlertTriangle aria-hidden="true" />}{String(ok ? si : no)}</span>))}
          <span className="e8-der">{se.erp10 && <span className="e8-erp"><ExternalLink size={12} aria-hidden="true" />Pasada a ERP10</span>}</span>
        </div>
        <div className="e8-aviso-no" role="status" data-prueba="e8-no-se-puede" data-motivo={se.motivo ?? ''}>
          <span className="e8-ico"><Info size={17} aria-hidden="true" /></span>
          <span><b>{se.porque}</b>{se.rectificativa && <small>Para corregirla hay que hacer una factura rectificativa.</small>}</span>
          {se.rectificativa && <Boton tipo="primario" data-boton="hacer-rectificativa" disabled={rectificando} onClick={alRectificar}>{rectificando ? 'Preparándola…' : 'Hacer la rectificativa'}</Boton>}
        </div>
      </>
    )
  }
  return (
    <div className="e8-cond" data-prueba="e8-condiciones" data-puede="si">
      <span>Se puede modificar:</span>
      <span className="e8-ok"><Ok />No enviada a VeriFactu</span><span aria-hidden="true">·</span>
      <span className="e8-ok"><Ok />Trimestre sin presentar</span><span aria-hidden="true">·</span>
      <span className="e8-ok"><Ok />No enviada al cliente</span>
      <span className="e8-der">
        {se.modificada && <span className="e8-mdf" data-prueba="e8-modificada"><Pencil size={12} aria-hidden="true" />Modificada el {fecha(se.modificada.cuando)} por {se.modificada.quien} · <button type="button" onClick={alVerHistorial}>Historial</button></span>}
        {se.erp10PorCambiar && <span className="e8-no"><AlertTriangle aria-hidden="true" />Falta cambiarla en ERP10</span>}
        {se.erp10 && !se.erp10PorCambiar && <span className="e8-erp"><ExternalLink size={12} aria-hidden="true" />Pasada a ERP10</span>}
      </span>
    </div>
  )
}

// ── El historial ────────────────────────────────────────────────────────────────────────────────────────────────────
export function HistorialEmitida({ accountId, facturaId, vuelta, quien, alCambiar }: { accountId: string; facturaId: string; vuelta: number; quien: string | null; alCambiar: () => void }) {
  const h = useLeer(() => historialDe(accountId, facturaId), `${accountId}:${facturaId}:e8-historial:${vuelta}`)
  const [haciendo, setHaciendo] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const eventos = h.datos ?? []
  const cambiadaEn = eventos.find((e) => e.tipo === 'erp10_cambiada')?.cuando ?? null
  return (
    <div className="e8-hist" data-prueba="e8-historial">
      <div className="e8-hist-cab"><History size={14} aria-hidden="true" />Historial de la factura</div>
      {h.error && <p className="e8-error">{h.error}</p>}
      {!h.datos && !h.error && <p className="e8-quien" style={{ padding: '0 12px' }} aria-busy="true">Leyendo…</p>}
      <ol>
        {eventos.map((e: Evento, i) => {
          const abierto = e.tipo === 'modificada' && i === eventos.findIndex((x) => x.tipo === 'modificada')
          const pendiente = e.tipo === 'modificada' && e.erp10 && !(cambiadaEn && cambiadaEn >= e.cuando)
          return (
            <li key={`${e.cuando}:${i}`} data-abierto={abierto ? 'si' : undefined} data-tipo={e.tipo}>
              <div className="e8-h-t"><span className="e8-pt" aria-hidden="true" /><b>{e.tipo === 'modificada' ? 'Modificada' : e.tipo === 'emitida' ? 'Emitida' : e.tipo === 'cobro' ? 'Cobro' : e.tipo === 'erp10_cambiada' ? 'Cambiada en ERP10' : e.tipo}</b>
                <span className="e8-cuando">{fechaHora(e.cuando)}</span></div>
              <div className="e8-quien">{e.quien}{e.tipo !== 'modificada' ? ` · ${e.texto}` : ''}</div>
              {e.tipo === 'modificada' && e.cambios.length > 0 && (
                <div className="e8-cmb">
                  {e.cambios.map((c, k) => (
                    <div key={k}><div className="e8-k">{ROTULO_CAMPO[c.campo] ?? c.campo}</div>
                      <div className="e8-a">{datoEnPalabras(c.campo, c.antes)}</div><div className="e8-d">{datoEnPalabras(c.campo, c.ahora)}</div></div>))}
                </div>
              )}
              {pendiente && (
                <div className="e8-pend" data-prueba="e8-falta-erp10"><AlertTriangle size={12} aria-hidden="true" />Falta cambiarla en ERP10
                  <Boton data-boton="ya-cambiada" disabled={haciendo} onClick={() => { setHaciendo(true); setFallo(null); erp10YaCambiada(facturaId, quien).then(() => alCambiar(), (x: unknown) => setFallo(x instanceof Error ? x.message : String(x))).finally(() => setHaciendo(false)) }}>Ya está cambiada</Boton></div>
              )}
              {e.tipo === 'modificada' && e.erp10 && !pendiente && <div className="e8-hecho"><CheckCircle2 size={12} aria-hidden="true" />Cambiada también en ERP10</div>}
            </li>
          )
        })}
      </ol>
      {fallo && <p className="e8-error" role="alert">{fallo}</p>}
    </div>
  )
}

// ── Modificar ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Estado = { cliente: Cliente; fecha: string; lineas: Linea[]; suplidos: Suplido[]; retencionId: string | null; formaCobroId: string | null }

function Campo({ rotulo, para, como, cambio, antes, children, nota }: {
  rotulo: string; para?: string; como: 'libre' | 'fijo' | 'calc'; cambio?: boolean; antes?: string | null; children: ReactNode; nota?: ReactNode
}) {
  return (
    <div>
      <div className="pl-campo">
        <label className="pl-rotulo" htmlFor={para}>{rotulo}</label>
        <span className="pl-caja" data-e8={como} data-e8-cambio={cambio ? 'si' : undefined}>{children}{como === 'fijo' && <span className="e8-candado" title="No se cambia: el número y su serie se quedan"><Lock aria-hidden="true" /></span>}</span>
      </div>
      {cambio && antes !== undefined ? <span className="e8-antes" data-prueba="e8-antes">antes: {antes || '—'}</span> : nota ?? <span className="e8-antes" aria-hidden="true" />}
    </div>
  )
}

export function ModificarEmitida({ accountId, facturaId, quien, empresa, se, alSalir }: {
  accountId: string; facturaId: string; quien: string | null; empresa: { nombre: string; nif: string | null }; se: SePuede
  alSalir: (r: { guardada: boolean; texto?: string; tono?: 'ok' | 'mal' }) => void
}) {
  const f = useLeer(() => leerEmitida(accountId, facturaId), `${accountId}:${facturaId}:e8-emitida`)
  const antes = f.datos
  const cat = useLeer(antes ? () => leerCatalogos(accountId, antes.companyId, antes.fecha) : null, `${accountId}:${antes?.companyId}:e8-catalogos`).datos
  const asientos = useLeer(antes ? () => apuntesDe(accountId, [antes.entryId, ...se.cobros.map((c) => c.asiento)].filter(Boolean) as string[]) : null, `${accountId}:${facturaId}:${antes ? antes.entryId : '-'}:e8-apuntes`).datos
  // Lo escrito; sin tocar nada (o deshecho), la factura tal como está.
  const [editado, setE] = useState<Estado | null>(null)
  const e: Estado | null = useMemo(() => editado ?? (antes ? { cliente: antes.cliente, fecha: antes.fecha, lineas: antes.lineas, suplidos: antes.suplidos, retencionId: antes.retencionId, formaCobroId: antes.formaCobroId } : null), [editado, antes])
  const [pestana, setPestana] = useState<'documento' | 'historial'>('documento')
  const [buscando, setBuscando] = useState<string | null>(null)
  const [candidatos, setCandidatos] = useState<Cliente[]>([])
  const [confirmar, setConfirmar] = useState(false)
  const [pagador, setPagador] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  useEffect(() => {
    if (buscando === null || !antes) return
    let vivo = true
    const t = setTimeout(() => { buscarClientes(accountId, antes.companyId, buscando).then((r) => { if (vivo) setCandidatos(r) }, () => { if (vivo) setCandidatos([]) }) }, 220)
    return () => { vivo = false; clearTimeout(t) }
  }, [buscando, accountId, antes])

  const retPct = useCallback((id: string | null) => (id ? cat?.retenciones.find((r) => r.id === id)?.pct ?? 0 : 0), [cat])
  const c = useMemo(() => (e && cat ? cifras(e.lineas, e.suplidos, e.retencionId ? retPct(e.retencionId) : null, (id) => retPct(id), cat) : null), [e, cat, retPct])
  const codigoDe = useCallback((id: string) => cat?.cuentasVenta.find((x) => x.id === id)?.codigo ?? cat?.cuentasSuplido.find((x) => x.id === id)?.codigo ?? '', [cat])
  const nombreDe = useCallback((cod: string) => cat?.nombres.get(cod) ?? '', [cat])
  const cuenta477 = useCallback((pct: number) => asientos?.factura.find((l) => l.cuenta.startsWith('477') && (l.pct === pct || l.nombre.includes(`${pct}`)))?.cuenta
    ?? [...(cat?.nombres.keys() ?? [])].find((k) => k.startsWith('477') && k !== '47700000' && (cat?.nombres.get(k) ?? '').includes(String(pct))) ?? '477…', [asientos, cat])
  const cuenta473 = asientos?.factura.find((l) => l.cuenta.startsWith('473'))?.cuenta ?? null

  if (f.error) return <div className="kf-ficha"><p className="kf-aviso" data-tono="mal" role="alert">{f.error}</p></div>
  if (!antes || !e || !cat || !c || !asientos) return <div className="kf-ficha"><p className="kf-aviso" data-tono="ok" aria-busy="true">Abriendo la factura para modificarla…</p></div>

  const cuenta430 = e.cliente.cuenta ?? 'nueva 430'
  const cambiaCliente = e.cliente.id !== antes.cliente.id
  const nombreForma = (id: string | null) => (id ? cat.formas.find((x) => x.id === id)?.nombre ?? '—' : 'Sin forma de pago')
  const nombreRet = (id: string | null) => (id ? cat.retenciones.find((x) => x.id === id)?.nombre ?? '—' : 'Sin retención')
  const cambios = loQueCambia(antes, e, c.total, { forma: nombreForma, retencion: nombreRet })
  const hay = cambios.length > 0
  const apFactura = asientoEnVivo({ numero: antes.numero, cuenta430, nombreCliente: e.cliente.nombre, lineas: e.lineas, suplidos: e.suplidos, c, codigoDe, nombreDe, cuenta477, cuenta473 })
  const antes430 = asientos.factura.find((l) => l.cuenta.startsWith('43'))?.cuenta ?? null
  const marca = (l: Apunte, i: number): Apunte => {
    const v = asientos.factura[i]
    const cambio = !v || v.cuenta !== l.cuenta || redondear(v.debe) !== redondear(l.debe) || redondear(v.haber) !== redondear(l.haber)
    return { ...l, antes: cambio ? (v && v.cuenta !== l.cuenta ? v.cuenta : v ? `${cifra(v.debe || v.haber)}` : 'nuevo') : null }
  }
  const filasFactura = apFactura.map(marca)
  const filasCobros = asientos.cobros.flatMap((a) => a.lineas.map((l) => {
    const es430 = l.cuenta === antes430
    const nueva = es430 && cambiaCliente ? { ...l, cuenta: cuenta430, nombre: e.cliente.nombre, antes: l.cuenta } : { ...l, antes: null }
    return { ...nueva, grupo: a.grupo }
  }))
  const debe = redondear([...filasFactura, ...filasCobros].reduce((a, x) => a + x.debe, 0))
  const haber = redondear([...filasFactura, ...filasCobros].reduce((a, x) => a + x.haber, 0))
  const cobrado = redondear(se.cobros.reduce((a, x) => a + x.importe, 0))
  const deshacer = () => setE(null)
  const ponerLinea = (i: number, l: Partial<Linea>) => setE({ ...e, lineas: e.lineas.map((x, k) => (k === i ? { ...x, ...l } : x)) })
  const pagadorNombre = se.pagador.map((p) => p.nombre).filter(Boolean).join(', ')

  async function guardar() {
    if (!e || !antes) return
    setGuardando(true); setFallo(null)
    try {
      const r = await guardarModificacion({ facturaId, antes, cliente: e.cliente, fecha: e.fecha, lineas: e.lineas, suplidos: e.suplidos, retencionId: e.retencionId, formaCobroId: e.formaCobroId, pagador: cambiaCliente && pagador && se.pagador.length > 0, quien })
      if (r.nada) { alSalir({ guardada: false, texto: r.texto, tono: 'ok' }); return }
      // El PDF, rehecho ahora con los datos nuevos (como «Hacer los PDF que faltan»).
      let pdf: string; let bien = true
      try {
        const p = await hacerPdfs(accountId, antes.companyId, [facturaId], () => undefined)
        bien = p.hechas > 0
        pdf = bien ? ' PDF rehecho.' : ` El PDF no se ha podido rehacer (${p.fallos[0]?.motivo ?? 'sin motivo'}): pulsa «Hacer los PDF que faltan».`
      } catch (x) {
        bien = false
        pdf = ` El PDF no se ha podido rehacer (${x instanceof Error ? x.message : String(x)}): pulsa «Hacer los PDF que faltan».`
      }
      alSalir({ guardada: true, texto: `${r.texto}${pdf}`, tono: bien ? 'ok' : 'mal' })
    } catch (x) {
      setFallo(x instanceof Error ? x.message : String(x))
    } finally { setGuardando(false) }
  }
  const alTeclear = (k: KeyboardEvent) => {
    if (k.key === 'F2') { k.preventDefault(); if (hay && !guardando) setConfirmar(true) }
    if (k.key === 'Escape' && !confirmar && !buscando) { k.preventDefault(); if (hay) deshacer(); else alSalir({ guardada: false }) }
  }

  const lineaCambia = (i: number) => JSON.stringify(e.lineas[i]) !== JSON.stringify(antes.lineas[i])
  return (
    <div className="kf-ficha kf-emitida pl-exp-ficha e8-ficha" data-prueba="e8-modificando" data-piel="nueva" onKeyDown={alTeclear}>
      <Ventana id="ke8" titulo={`Factura emitida ${antes.numero}`} etiqueta={<span className="e8-chip" data-prueba="e8-chip">Modificando</span>} pestanas={[]} alCerrar={() => alSalir({ guardada: false })}>
        <BarraHerramientas etiqueta="La barra"
          derecha={<>
            <Boton icono={<RotateCcw size={15} aria-hidden="true" />} tecla="Esc" data-boton="deshacer" onClick={() => (hay ? deshacer() : alSalir({ guardada: false }))}>{hay ? 'Deshacer' : 'Salir'}</Boton>
            <Boton tipo="primario" icono={<Save size={15} aria-hidden="true" />} tecla="F2" data-boton="guardar-modificar" disabled={!hay || guardando} onClick={() => setConfirmar(true)}>Guardar</Boton>
          </>}>
          <span className="e8-gris" style={{ fontSize: 13 }}>Documento <b className="pl-codigo">{antes.numero}</b></span>
        </BarraHerramientas>
        <div className="e8-franja" role="status"><Pencil aria-hidden="true" />Estás modificando la factura <b>{antes.numero}</b>. El número no cambia.
          <span className="e8-der">Los campos en blanco se pueden cambiar · los grises con candado, no</span></div>
        {fallo && <p className="pl-exp-aviso-linea" data-tono="mal" role="alert" data-prueba="aviso-ficha">{fallo}</p>}
        <div className="e8-cuerpo">
          <div className="e8-izq">
            <Recuadro nombre="Factura">
              <Fila columnas="minmax(110px,0.9fr) 70px minmax(150px,1.2fr) 130px 120px">
                <Campo rotulo="Tipo de introducción" como="fijo"><input readOnly tabIndex={-1} value="Factura emitida" /></Campo>
                <Campo rotulo="Periodo" como="fijo"><input readOnly tabIndex={-1} value={antes.fecha.slice(0, 4)} /></Campo>
                <Campo rotulo="Serie" como="fijo"><input readOnly tabIndex={-1} value="Facturas emitidas" /></Campo>
                <Campo rotulo="Nº factura" como="fijo"><input className="pl-codigo" readOnly tabIndex={-1} value={antes.numero} data-prueba="e8-numero" /></Campo>
                <Campo rotulo="F. factura" para="e8-fecha" como="libre" cambio={e.fecha !== antes.fecha} antes={fecha(antes.fecha)}>
                  <input id="e8-fecha" type="date" className="pl-codigo" value={e.fecha} min={`${antes.fecha.slice(0, 4)}-01-01`} max={`${antes.fecha.slice(0, 4)}-12-31`} onChange={(x) => x.target.value && setE({ ...e, fecha: x.target.value })} />
                </Campo>
              </Fila>
              <Fila columnas="130px minmax(0,1fr) 120px">
                <Campo rotulo="Cliente" para="e8-cliente" como="libre" cambio={cambiaCliente} antes={antes.cliente.cuenta ?? ''}>
                  <input id="e8-cliente" className="pl-codigo" aria-label="Cliente: escribe su nombre o su NIF" placeholder="Nombre o NIF" value={buscando ?? e.cliente.cuenta ?? ''}
                    onFocus={() => setBuscando('')} onChange={(x) => setBuscando(x.target.value)} onBlur={() => setTimeout(() => setBuscando(null), 180)} data-prueba="e8-cliente" />
                </Campo>
                <Campo rotulo="Nombre" como="calc" cambio={cambiaCliente} antes={antes.cliente.nombre}><input readOnly tabIndex={-1} value={e.cliente.nombre} data-prueba="e8-nombre" /></Campo>
                <Campo rotulo="N.I.F." como="calc" cambio={cambiaCliente} antes={antes.cliente.nif}><input className="pl-codigo" readOnly tabIndex={-1} value={e.cliente.nif} /></Campo>
              </Fila>
              {buscando !== null && (
                <ul className="kf-lista" role="listbox" aria-label="Clientes" data-prueba="e8-clientes" style={{ maxHeight: 200, overflow: 'auto', margin: '-4px 0 6px', background: '#fff', border: '1px solid #DFE5EC', borderRadius: 6, padding: 4, listStyle: 'none' }}>
                  {buscando.trim().length < 2 ? <li className="e8-gris" style={{ padding: 4, fontSize: 12 }}>Escribe dos letras del nombre o del NIF.</li>
                    : candidatos.length === 0 ? <li className="e8-gris" style={{ padding: 4, fontSize: 12 }}>Ningún cliente encaja con lo que buscas.</li>
                    : candidatos.map((k) => (
                      <li key={k.id} role="option" aria-selected={k.id === e.cliente.id} style={{ padding: '4px 6px', cursor: 'pointer', fontSize: 12.5 }}
                        onMouseDown={(x) => { x.preventDefault(); setE({ ...e, cliente: k }); setBuscando(null) }}>
                        <b className="pl-codigo">{k.cuenta ?? 'sin 430'}</b> · {k.nombre} · <span className="pl-codigo">{k.nif || 'sin NIF'}</span></li>))}
                </ul>
              )}
              <Fila columnas="minmax(0,1.6fr) 80px minmax(0,1fr)">
                <Campo rotulo="Dirección fiscal" como="calc" cambio={cambiaCliente && e.cliente.calle !== antes.cliente.calle} antes={antes.cliente.calle}><input readOnly tabIndex={-1} value={e.cliente.calle} /></Campo>
                <Campo rotulo="C.P." como="calc" cambio={cambiaCliente && e.cliente.cp !== antes.cliente.cp} antes={antes.cliente.cp}><input className="pl-codigo" readOnly tabIndex={-1} value={e.cliente.cp} /></Campo>
                <Campo rotulo="Población" como="calc" cambio={cambiaCliente && e.cliente.ciudad !== antes.cliente.ciudad} antes={antes.cliente.ciudad}><input readOnly tabIndex={-1} value={e.cliente.ciudad} /></Campo>
              </Fila>
              {cambiaCliente && <span className="e8-nota"><Info aria-hidden="true" />Sus datos fiscales salen de su ficha de cliente, como al hacer una factura.</span>}
            </Recuadro>

            <Recuadro nombre="Conceptos">
              <div className="e8-lineas" data-prueba="e8-lineas">
                <span className="pl-rotulo">Concepto (sale en la factura)</span><span className="pl-rotulo">Subcuenta de ingreso</span><span className="pl-rotulo">Nombre</span>
                <span className="pl-rotulo">% IVA</span><span className="pl-rotulo" style={{ textAlign: 'right' }}>Base</span><span />
                {e.lineas.map((l, i) => {
                  const v = antes.lineas[i]
                  const cambia = lineaCambia(i)
                  return [
                    <div key={`c${i}`}><span className="pl-caja" data-e8="libre" data-e8-cambio={cambia && l.concepto !== v?.concepto ? 'si' : undefined}><input aria-label={`Concepto ${i + 1}`} value={l.concepto} onChange={(x) => ponerLinea(i, { concepto: x.target.value })} /></span>
                      {cambia && v && l.concepto !== v.concepto ? <span className="e8-antes">antes: {v.concepto}</span> : null}</div>,
                    <span key={`k${i}`} className="pl-caja" data-e8="libre" data-e8-cambio={cambia && l.cuentaId !== v?.cuentaId ? 'si' : undefined}>
                      <select aria-label={`Subcuenta de ingreso ${i + 1}`} value={l.cuentaId} onChange={(x) => ponerLinea(i, { cuentaId: x.target.value })}>
                        {cat.cuentasVenta.map((k) => <option key={k.id} value={k.id}>{k.codigo}</option>)}</select></span>,
                    <span key={`n${i}`} className="pl-caja" data-e8="calc"><input readOnly tabIndex={-1} value={cat.cuentasVenta.find((k) => k.id === l.cuentaId)?.nombre ?? ''} /></span>,
                    <span key={`t${i}`} className="pl-caja" data-e8="libre" data-e8-cambio={cambia && l.tipoId !== v?.tipoId ? 'si' : undefined}>
                      <select aria-label={`% IVA ${i + 1}`} value={l.tipoId} onChange={(x) => ponerLinea(i, { tipoId: x.target.value, pct: cat.tipos.find((t) => t.id === x.target.value)?.pct ?? 0 })}>
                        {cat.tipos.map((t) => <option key={t.id} value={t.id}>{t.exento ? 'Exento' : `${t.pct} %`}</option>)}</select></span>,
                    <div key={`b${i}`}><span className="pl-caja" data-e8="libre" data-e8-cambio={cambia && (!v || importeLinea(l) !== importeLinea(v)) ? 'si' : undefined}>
                      <input className="pl-num" aria-label={`Base ${i + 1}`} inputMode="decimal" defaultValue={cifra(importeLinea(l))} key={`${i}:${importeLinea(l)}`}
                        onBlur={(x) => { const z = Number(x.target.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(z) && redondear(z) !== importeLinea(l)) ponerLinea(i, { cantidad: 1, precio: redondear(z), descuento: 0 }) }} /></span>
                      {cambia && v && importeLinea(l) !== importeLinea(v) ? <span className="e8-antes">antes: {cifra(importeLinea(v))}</span> : null}</div>,
                    <button key={`x${i}`} type="button" className="e8-papelera" aria-label={`Quitar el concepto ${i + 1}`} disabled={e.lineas.length < 2}
                      onClick={() => setE({ ...e, lineas: e.lineas.filter((_, k) => k !== i) })}><Trash2 aria-hidden="true" /></button>,
                  ]
                })}
              </div>
              <button type="button" className="e8-mas" data-boton="otro-concepto" onClick={() => setE({ ...e, lineas: [...e.lineas, { ...(e.lineas[e.lineas.length - 1] ?? antes.lineas[0]), concepto: '', cantidad: 1, precio: 0, descuento: 0, retencionId: null }] })}>
                <Plus size={13} aria-hidden="true" />Otro concepto</button>
            </Recuadro>

            <Recuadro nombre="Importes">
              <Fila columnas="100px 100px minmax(120px,1fr) 70px 90px 100px minmax(120px,0.9fr)">
                <Campo rotulo="Base imponible" como="calc" cambio={c.base !== redondear(antes.lineas.reduce((a, l) => a + importeLinea(l), 0))}><input className="pl-num" readOnly tabIndex={-1} value={euros(c.base)} /></Campo>
                <Campo rotulo="Cuota IVA" como="calc"><input className="pl-num" readOnly tabIndex={-1} value={euros(c.iva)} /></Campo>
                <Campo rotulo="Retención" para="e8-ret" como="libre" cambio={e.retencionId !== antes.retencionId} antes={nombreRet(antes.retencionId)}>
                  <select id="e8-ret" value={e.retencionId ?? ''} onChange={(x) => setE({ ...e, retencionId: x.target.value || null })}>
                    <option value="">Sin retención</option>{cat.retenciones.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select></Campo>
                <Campo rotulo="%" como="calc"><input className="pl-num" readOnly tabIndex={-1} value={e.retencionId ? `${retPct(e.retencionId)} %` : ''} /></Campo>
                <Campo rotulo="Cuota" como="calc"><input className="pl-num" readOnly tabIndex={-1} value={c.retencion ? euros(c.retencion) : ''} /></Campo>
                <Campo rotulo="Suplidos" como="calc" cambio={c.suplidos !== redondear(antes.suplidos.reduce((a, x) => a + x.importe, 0))}><input className="pl-num" readOnly tabIndex={-1} value={euros(c.suplidos)} /></Campo>
                <div className="e8-total" data-e8-cambio={redondear(c.total) !== redondear(antes.total) ? 'si' : undefined} data-prueba="e8-total">
                  <small>Total factura</small><b>{cifra(c.total)}</b>
                  {redondear(c.total) !== redondear(antes.total) && <span className="e8-antes">antes: {cifra(antes.total)}</span>}</div>
              </Fila>
              {e.suplidos.map((x, i) => (
                <Fila key={i} columnas="minmax(0,2fr) 140px 120px">
                  <Campo rotulo={`Suplido ${i + 1}`} como="libre"><input value={x.concepto} onChange={(y) => setE({ ...e, suplidos: e.suplidos.map((z, k) => (k === i ? { ...z, concepto: y.target.value } : z)) })} /></Campo>
                  <Campo rotulo="Cuenta" como="calc"><input className="pl-codigo" readOnly tabIndex={-1} value={codigoDe(x.cuentaId)} /></Campo>
                  <Campo rotulo="Importe" como="libre" cambio={x.importe !== antes.suplidos[i]?.importe} antes={antes.suplidos[i] ? cifra(antes.suplidos[i].importe) : 'nuevo'}>
                    <input className="pl-num" inputMode="decimal" defaultValue={cifra(x.importe)} onBlur={(y) => { const z = Number(y.target.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(z) && z > 0) setE({ ...e, suplidos: e.suplidos.map((w, k) => (k === i ? { ...w, importe: redondear(z) } : w)) }) }} /></Campo>
                </Fila>
              ))}
              {cobrado > c.total + 0.005 && <p className="e8-error" role="alert">Tiene {euros(cobrado)} cobrados: el total no puede quedar por debajo.</p>}
            </Recuadro>

            <Recuadro nombre="Cobro">
              <Fila columnas="minmax(140px,1fr) minmax(200px,1.3fr) minmax(0,1.2fr)">
                <Campo rotulo="Forma de pago" para="e8-forma" como="libre" cambio={e.formaCobroId !== antes.formaCobroId} antes={nombreForma(antes.formaCobroId)}>
                  <select id="e8-forma" value={e.formaCobroId ?? ''} onChange={(x) => setE({ ...e, formaCobroId: x.target.value || null })}>
                    <option value="">Sin forma de pago</option>{cat.formas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
                <div><div className="pl-campo"><span className="pl-rotulo">Cobros enlazados</span>
                  <span className="e8-cobros" data-prueba="e8-cobros">{se.cobros.length ? se.cobros.map((k) => <span key={k.asiento} className="e8-cobro"><CheckCircle2 aria-hidden="true" />{fecha(k.fecha).slice(0, 5)} {cifra(k.importe)} €</span>) : <span className="e8-gris" style={{ fontSize: 12 }}>Ninguno: pendiente de cobrar</span>}</span></div>
                  {se.cobros.length > 0 && <span className="e8-nota e8-gris">siguen enlazados al guardar</span>}</div>
                <Campo rotulo="Pagador en GoCardless" como="calc" nota={cambiaCliente && se.pagador.length ? <span className="e8-nota"><Info aria-hidden="true" />Al guardar te propongo pasarlo a {e.cliente.nombre}</span> : undefined}>
                  <input readOnly tabIndex={-1} value={pagadorNombre || '—'} /></Campo>
              </Fila>
            </Recuadro>

            <div className="e8-asiento" data-prueba="e8-asiento">
              <div className="e8-asiento-cab">El asiento que se genera <span className="e8-vivo">● se rehace al teclear</span><span className="e8-der">Lo marcado en naranja es lo que cambia</span></div>
              <table>
                <thead><tr><th>Asiento</th><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th className="e8-num">Debe</th><th className="e8-num">Haber</th></tr></thead>
                <tbody>
                  {filasFactura.map((l, i) => (
                    <tr key={`f${i}`} data-e8-cambio={l.antes ? 'si' : undefined}>
                      <td className="e8-grupo">{i === 0 ? `Factura · ${se.asiento.numero ?? ''}` : ''}</td><td className="e8-cod">{l.cuenta}</td>
                      <td>{l.nombre}{l.antes && <span className="e8-antes-t">antes {l.antes}</span>}</td><td>{l.concepto}</td>
                      <td className="e8-num">{l.debe ? cifra(l.debe) : ''}</td><td className="e8-num">{l.haber ? cifra(l.haber) : ''}</td></tr>))}
                  {filasCobros.map((l, i) => (
                    <tr key={`c${i}`} data-e8-cambio={l.antes ? 'si' : undefined}>
                      <td className="e8-grupo">{i === 0 || filasCobros[i - 1].grupo !== l.grupo ? l.grupo : ''}</td><td className="e8-cod">{l.cuenta}</td>
                      <td>{l.nombre}{l.antes && <span className="e8-antes-t">antes {l.antes}</span>}</td><td>{l.concepto}</td>
                      <td className="e8-num">{l.debe ? cifra(l.debe) : ''}</td><td className="e8-num">{l.haber ? cifra(l.haber) : ''}</td></tr>))}
                </tbody>
              </table>
              <div className="e8-asiento-pie"><span>{fecha(e.fecha)} · {filasFactura.length} apuntes{se.cobros.length ? ` · ${se.cobros.length} cobros aparte, enlazados` : ''}</span>
                <span>Total debe <b>{cifra(debe)}</b></span><span>Total haber <b>{cifra(haber)}</b></span>
                <span className="e8-cuadre" data-tono={debe === haber ? 'bien' : 'mal'}>Descuadre {cifra(redondear(debe - haber))}</span></div>
            </div>
          </div>

          <div className="e8-der-panel">
            <div className="e8-vtabs" role="tablist">
              <button type="button" role="tab" aria-selected={pestana === 'documento'} onClick={() => setPestana('documento')}>Documento</button>
              <button type="button" role="tab" aria-selected={pestana === 'historial'} onClick={() => setPestana('historial')} data-boton="historial">Historial</button>
            </div>
            {pestana === 'documento' ? (
              <div className="e8-doc" data-prueba="e8-documento">
                <p className="e8-doc-nota"><Info aria-hidden="true" />Vista previa con los cambios: así quedará el PDF al guardar.</p>
                <div className="e8-papel">
                  <div className="e8-emisor"><b>{empresa.nombre}</b>{empresa.nif ? <><br />NIF: {empresa.nif}</> : null}</div>
                  <h4>Factura {antes.numero}</h4>
                  <div>Fecha <b>{fecha(e.fecha)}</b>{e.formaCobroId ? <> · Forma de pago <b>{nombreForma(e.formaCobroId)}</b></> : null}</div>
                  <div className="e8-to" data-e8-cambio={cambiaCliente ? 'si' : undefined}><b>Cliente</b><br />{e.cliente.nombre}<br />{e.cliente.calle}<br />{[e.cliente.cp, e.cliente.ciudad].filter(Boolean).join(' ')}<br />NIF: {e.cliente.nif}</div>
                  <table><thead><tr><th>Concepto</th><th>IVA</th><th>Importe</th></tr></thead>
                    <tbody>{e.lineas.map((l, i) => <tr key={i}><td>{l.concepto}</td><td>{l.pct} %</td><td>{euros(importeLinea(l))}</td></tr>)}</tbody></table>
                  <div className="e8-totales"><div><span>Base imponible</span><span>{euros(c.base)}</span></div>
                    {c.porTipo.filter((t) => !t.exento).map((t) => <div key={t.pct}><span>IVA {t.pct} %</span><span>{euros(t.iva)}</span></div>)}
                    {c.retencion ? <div><span>Retención</span><span>−{euros(c.retencion)}</span></div> : null}
                    {c.suplidos ? <div><span>Suplidos</span><span>{euros(c.suplidos)}</span></div> : null}
                    <div><span>Total</span><span>{euros(c.total)}</span></div></div>
                </div>
              </div>
            ) : <HistorialEmitida accountId={accountId} facturaId={facturaId} vuelta={0} quien={quien} alCambiar={() => undefined} />}
          </div>
        </div>
      </Ventana>

      {confirmar && (
        <div className="e8-velo" role="presentation" onKeyDown={(k) => { if (k.key === 'Escape') { k.stopPropagation(); setConfirmar(false) } }}>
          <div className="e8-dlg" role="dialog" aria-modal="true" aria-labelledby="e8-dlg-t" data-prueba="e8-confirmar">
            <header><FileText aria-hidden="true" /><h2 id="e8-dlg-t">Guardar los cambios de la factura {antes.numero}</h2><span className="e8-nchip">El número no cambia</span></header>
            <div className="e8-dlg-c">
              <h3>Lo que cambia</h3>
              <table className="e8-ad"><thead><tr><th /><th>Antes</th><th /><th>Después</th></tr></thead>
                <tbody>{cambios.map((k) => (
                  <tr key={k.campo}><td>{k.rotulo}</td><td className="e8-viejo">{k.antes}{k.antesDetalle ? <small>{k.antesDetalle}</small> : null}</td>
                    <td className="e8-fl"><ArrowRight size={14} aria-hidden="true" /></td><td className="e8-nuevo">{k.despues}{k.despuesDetalle ? <small>{k.despuesDetalle}</small> : null}</td></tr>))}</tbody></table>
              <p className="e8-igual"><CheckCircle2 size={12} aria-hidden="true" />Queda igual: el número {antes.numero}, la serie{cambios.some((k) => k.campo === 'fecha') ? '' : ', la fecha'}{cambios.some((k) => k.campo === 'total') ? '' : ' y el total'}.</p>
              <h3>Lo que hará Sumied</h3>
              <ul className="e8-hara">
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer su asiento con el <b>mismo número</b>{se.asiento.numero ? ` (${se.asiento.serie ?? 1} / ${se.asiento.numero})` : ''}{cambiaCliente ? <>, con la <b>{cuenta430}</b> del cliente nuevo</> : null}.</span></li>
                {cambiaCliente && se.cobros.length > 0 && <li><CheckCircle2 aria-hidden="true" /><span>Los {se.cobros.length} cobros siguen enlazados y sus apuntes pasan a la <b>{cuenta430}</b>.</span></li>}
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer la huella de la factura{cambios.some((k) => k.campo === 'fecha' || k.campo === 'total') ? ' y la de las que van detrás' : ''} y volver a encadenar los asientos.</span></li>
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer el PDF y apuntarlo todo en su historial.</span></li>
                {(se.erp10 || se.diez) && <li data-aviso="si" data-prueba="e8-aviso-erp10"><AlertTriangle aria-hidden="true" /><span>Esta factura ya salió a {se.erp10 ? 'ERP10' : 'Diez'}: <b>cámbiala también allí</b>. La conexión solo da de alta; no puede cambiarla sola.</span></li>}
              </ul>
              {cambiaCliente && se.pagador.length > 0 && (
                <label className="e8-casilla" data-prueba="e8-pagador"><input type="checkbox" checked={pagador} onChange={(x) => setPagador(x.target.checked)} />
                  <span>Pasar el pagador de GoCardless «{pagadorNombre}» a <b>{e.cliente.nombre}</b> para los próximos meses<small>Así sus próximos cobros ya van a este cliente.</small></span></label>
              )}
              {fallo && <p className="e8-error" role="alert">{fallo}</p>}
            </div>
            <footer>
              <Boton data-boton="volver" onClick={() => setConfirmar(false)}>Volver</Boton>
              <Boton tipo="primario" data-boton="guardar-los-cambios" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar los cambios'}</Boton>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Los apuntes de antes: el de la factura y los de sus cobros ──────────────────────────────────────────────────────
type ApunteLeido = Apunte & { pct: number | null }
async function apuntesDe(accountId: string, ids: string[]): Promise<{ factura: ApunteLeido[]; cobros: { grupo: string; lineas: Apunte[] }[] }> {
  if (!ids.length) return { factura: [], cobros: [] }
  const [{ data, error }, cab] = await Promise.all([
    tabla('journal_line').select('entry_id, position, debit, credit, concept, company_account:company_account_id(code, name), tax_rate:tax_rate_id(rate)')
      .eq('account_id', accountId).in('entry_id', ids).order('position'),
    tabla('journal_entry').select('id, entry_date').eq('account_id', accountId).in('id', ids),
  ])
  if (error || cab.error) throw new Error('No he podido leer los apuntes de la factura y sus cobros.')
  const fechas = new Map(((cab.data ?? []) as Record<string, unknown>[]).map((x) => [String(x.id), String(x.entry_date)]))
  const de = (id: string): ApunteLeido[] => ((data ?? []) as Record<string, unknown>[]).filter((x) => x.entry_id === id).map((x) => {
    const a = (x.company_account ?? {}) as Record<string, unknown>
    return { cuenta: String(a.code ?? ''), nombre: String(a.name ?? ''), concepto: String(x.concept ?? ''), debe: Number(x.debit ?? 0), haber: Number(x.credit ?? 0),
      pct: x.tax_rate ? Number((x.tax_rate as Record<string, unknown>).rate) : null }
  })
  return { factura: de(ids[0]), cobros: ids.slice(1).map((id) => ({ grupo: `Cobro · ${fecha(fechas.get(id)).slice(0, 5)}`, lineas: de(id) })) }
}

