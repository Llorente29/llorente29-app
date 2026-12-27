// src/modules/conta/estimacion/PanelesBanco.tsx
//
// BAN1 · Los paneles de «Revisar el banco» (maqueta aprobada de autónomos, capturas 26, 27, 32, 35 y 36): se abren a la
// derecha, sobre la lista, con su cabecera, su cuerpo y su pie con un solo botón azul.
//   · ResumenProcesar: el resumen antes de procesar lo marcado (cuántos de cada acción, su importe, qué pasa) y uno a uno;
//   · FichaAprobar: «Introducción de otros gastos / ingresos» rellenada desde el banco, con «Aprobar también los próximos
//     iguales» (Igual / ± 5 % / ± 10 %; de serie ± 10 %, decisión de Julio 13/12);
//   · PedirFactura: lo que falta antes de enviar (PED1), cómo funciona y el correo tal cual le llega al autónomo; se envía o se guarda sin enviar;
//   · BuscarFactura: casar con facturas que ya están en el libro;
//   · AprobarPropuesto: la lista de lo que está por aprobar, lo que se sale del margen sin marcar (BAN2: con las comisiones
//     de GoCardless, en la misma lista);
//   · FichaComision (BAN2): la comisión de una remesa de GoCardless, para aprobarla como gasto o apartarla, y por qué no se
//     ofrece «Aprobar también los próximos iguales».

import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Info, Save, Send, X } from 'lucide-react'
import { eur, fechaEs, type Grupo } from './libro'
import {
  claveRegla, correoPedir, proveedorDelConcepto, quePasa, resumir, sumarDias, textoAccion, type Accion, type CargoPedido, type FacturaLibro, type Marcada, type Movimiento, type Revision,
} from './banco'
import { loQueFalta, pasosParaEnviar, type Paso, type PedirComo } from './pedir'
import type { ActividadFicha } from '@/modules/conta/services/estimacionService'
import { SIN_PROXIMOS_COMISION, conFactura, textoRemesa, type Comision, type Remesa } from './remesas'

const imp = (c: number) => `${c < 0 ? '−' : '+'}${eur(Math.abs(c))}`

export function Panel({ titulo, sub, ancho, alCerrar, pie, children, etiqueta }: { titulo: string; sub?: ReactNode; ancho: 'estrecho' | 'medio' | 'ancho'; alCerrar: () => void; pie: ReactNode; children: ReactNode; etiqueta?: string }) {
  // En el cuerpo de la página (portal): dentro de la ventana del marco quedaría por debajo de la franja de arriba.
  return createPortal(
    <div className="bn-velo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <aside className="bn-panel" data-ancho={ancho} role="dialog" aria-modal="true" aria-label={etiqueta ?? titulo} onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }}>
        <header className="bn-panel-cab">
          <div><h2>{titulo}</h2>{sub && <p>{sub}</p>}</div>
          <button type="button" className="au-ib" aria-label="Cerrar" onClick={alCerrar}><X aria-hidden="true" /></button>
        </header>
        <div className="bn-panel-cuerpo">{children}</div>
        <footer className="bn-panel-pie">{pie}</footer>
      </aside>
    </div>,
    document.body,
  )
}

const Concepto = ({ t }: { t: string }) => <span className="bn-mono" title={t}>{t}</span>

// ── El resumen antes de procesar ────────────────────────────────────────────────────────────────────────────────────

/** PED1 · Lo que hay que tener para que el correo salga: lo que está, lo que falta y el botón que lo arregla. */
function AntesDeEnviar({ pasos, puedoEncender, ocupado, alConectar, alEncender }: { pasos: Paso[]; puedoEncender: boolean; ocupado: boolean; alConectar: () => void; alEncender: () => void }) {
  return (
    <section className="bn-antes" aria-label="Antes de enviar">
      <h3>Antes de enviar</h3>
      <ul>
        {pasos.map((x) => (
          <li key={x.clave} data-tono={x.tono}>
            <span className="bn-antes-ic" aria-hidden="true">{x.tono === 'ok' ? '✓' : '!'}</span>
            <div><b>{x.titulo}</b>{x.detalle && <small>{x.detalle}</small>}</div>
            {x.tono === 'falta' && x.clave === 'conectar' && <button type="button" className="au-hb" onClick={alConectar}>Conectarlo</button>}
            {x.tono === 'falta' && x.clave === 'encender' && puedoEncender && <button type="button" className="au-hb" disabled={ocupado} onClick={alEncender}>Encenderlo</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ResumenProcesar({ marcadas, para, ponPara, detalle, ocupado, como, enviar, ponEnviar, alConectar, alEncender, alProcesar, alCerrar }: {
  marcadas: Marcada[]; para: string; ponPara: (v: string) => void; detalle: (m: Marcada) => string; ocupado: boolean; como: PedirComo | null; enviar: boolean; ponEnviar: (v: boolean) => void
  alConectar: () => void; alEncender: () => void; alProcesar: (sale: boolean) => void; alCerrar: () => void
}) {
  const pasos = pasosParaEnviar(como, para, true)
  const falta = loQueFalta(pasos)
  const sale = enviar && !falta
  const r = resumir(marcadas)
  const gastos = r.lineas.filter((l) => l.accion === 'gasto' || l.accion === 'ingreso')
  const piden = marcadas.some((m) => m.accion === 'pedir')
  const orden = [...marcadas].sort((a, b) => ordenAccion(a.accion) - ordenAccion(b.accion) || a.mov.fecha.localeCompare(b.mov.fecha))
  return (
    <Panel titulo={`Procesar ${r.total.cuantos} ${r.total.cuantos === 1 ? 'movimiento' : 'movimientos'}`} sub={piden && sale ? 'Revisa el resumen antes de confirmar. Después se puede deshacer, menos el correo enviado.' : 'Revisa el resumen antes de confirmar. Después se puede deshacer.'} ancho="ancho" alCerrar={alCerrar}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || (piden && !para.trim())} onClick={() => alProcesar(piden && sale)}>{ocupado ? 'Procesando…' : `Procesar ${r.total.cuantos} ${r.total.cuantos === 1 ? 'movimiento' : 'movimientos'}${piden && sale ? ' y enviar el correo' : ''}`}</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Volver a la lista</button>
      </>}>
      <table className="bn-resumen">
        <thead><tr><th>Acción</th><th className="au-num">Cuántos</th><th className="au-num">Importe</th><th>Qué pasa</th></tr></thead>
        <tbody>
          {r.lineas.map((l) => (
            <tr key={l.accion}><td><b>{textoAccion(l.accion)}</b></td><td className="au-num">{l.cuantos}</td><td className="au-num">{eur(l.importe)} €</td><td className="bn-quepasa">{quePasa(l.accion, para.trim() || null, sale)}</td></tr>
          ))}
          <tr className="au-tot"><td>Total</td><td className="au-num">{r.total.cuantos}</td><td className="au-num">{eur(r.total.importe)} €</td><td /></tr>
        </tbody>
      </table>
      {gastos.length > 0 && (
        <div className="au-caja" data-tono="rev"><span className="au-ic">!</span>
          <div>Vas a aprobar <b>{gastos.map((g) => `${g.cuantos} como ${g.accion === 'gasto' ? 'gasto' : 'ingreso'} de la actividad`).join(' y ')}</b> ({eur(gastos.reduce((s, g) => s + g.importe, 0))} €). Aprueba solo lo que sea del negocio: si alguno es de casa, cámbialo a «Es personal».</div>
        </div>
      )}
      {piden && <AntesDeEnviar pasos={pasos} puedoEncender={como?.puedoEncender ?? false} ocupado={ocupado} alConectar={alConectar} alEncender={alEncender} />}
      {piden && (
        <label className="au-check bn-sale"><input type="checkbox" checked={sale} disabled={!!falta} onChange={(e) => ponEnviar(e.target.checked)} /> <span>Enviar el correo al procesar{falta ? ` · ${falta} Si procesas ahora, queda guardado sin enviar.` : ''}</span></label>
      )}
      {piden && (
        <label className="au-campo bn-para"><span>Correo del autónomo (para pedir las facturas)</span>
          <input className="au-control" type="email" value={para} onChange={(e) => ponPara(e.target.value)} placeholder="Correo de su ficha" data-prop={para ? 'si' : undefined} />
        </label>
      )}
      <h3 className="bn-h3">Uno a uno</h3>
      <table className="bn-uno">
        <tbody>
          {orden.map((m) => (
            <tr key={m.mov.id}><td>{fechaEs(m.mov.fecha)}</td><td className="bn-celda-mono"><Concepto t={m.mov.concepto} /></td>
              <td className="au-num" data-signo={m.mov.importe < 0 ? 'cargo' : 'abono'}>{imp(m.mov.importe)}</td><td>{detalle(m)}</td></tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
const ordenAccion = (a: Accion) => ['gasto', 'ingreso', 'aprobar', 'personal', 'no_gasto', 'no_ingreso', 'pedir', 'buscar'].indexOf(a)

// ── La ficha de «Aprobar como gasto / ingreso» ──────────────────────────────────────────────────────────────────────

export interface Aprobacion { grupo: string; concepto: string; actividad: string | null; tercero: string; nif: string; proximos: number | null }

export function FichaAprobar({ mov, rev, cuenta, empresa, quien, hoy, actividades, grupos, inicial, factura, ocupado, alAprobar, alPersonal, alAbrirPantalla, alCerrar }: {
  mov: Movimiento; rev: Revision | undefined; cuenta: string; empresa: { codigo: string; nombre: string }; quien: string; hoy: string
  actividades: ActividadFicha[]; grupos: Grupo[]; inicial: Partial<Aprobacion>; factura: FacturaLibro | null; ocupado: boolean
  alAprobar: (a: Aprobacion) => void; alPersonal: () => void; alAbrirPantalla: () => void; alCerrar: () => void
}) {
  const cargo = mov.importe < 0
  const vivas = actividades.filter((a) => a.viva)
  const [a, setA] = useState<Aprobacion>(() => ({
    grupo: inicial.grupo ?? '', concepto: inicial.concepto ?? '', actividad: inicial.actividad ?? vivas.find((x) => x.principal)?.id ?? vivas[0]?.id ?? null,
    tercero: inicial.tercero ?? '', nif: inicial.nif ?? '', proximos: null,
  }))
  const pon = (c: Partial<Aprobacion>) => setA((x) => ({ ...x, ...c }))
  const prop = (k: keyof Aprobacion) => (inicial[k] && inicial[k] === a[k] ? 'si' : undefined)
  const recibida = !!factura
  const titulo = recibida ? 'Factura recibida que ha llegado' : cargo ? 'Introducción de otros gastos' : 'Introducción de otros ingresos'
  const desde = rev?.estado === 'por_aprobar'
    ? (rev.fuente === 'regla' ? 'rellenado por una regla que solo propone' : 'rellenado por Sumied')
    : 'rellenado por Sumied'
  const clave = claveRegla(mov.concepto, cargo)
  const nombreAprobar = cargo ? 'Aprobar como gasto' : 'Aprobar como ingreso'
  return (
    <Panel titulo={titulo} ancho="medio" alCerrar={alCerrar}
      sub={<>Viene de «Revisar el banco» · {desde} con el {cargo ? 'cargo' : 'abono'} del {fechaEs(mov.fecha)}. <b>Aún no está en el libro: entra al aprobarlo.</b></>}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !a.grupo || (!recibida && !a.concepto.trim())} onClick={() => alAprobar(a)}><Save aria-hidden="true" />{ocupado ? 'Aprobando…' : nombreAprobar}</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="au-hb" disabled={ocupado} onClick={alPersonal}>Es personal</button>
        <span className="au-esp" />
        <button type="button" className="au-hb" onClick={alAbrirPantalla}>Abrir en su pantalla</button>
      </>}>
      <div className="bn-va">
        <span>Va a</span>
        <div className="au-seg" role="group" aria-label="Va a">
          <button type="button" aria-pressed={recibida} disabled={!recibida} title={recibida ? undefined : 'Sin la factura no se mete como recibida: pídela o búscala.'}>{cargo ? 'Facturas recibidas' : 'Facturas expedidas'}</button>
          <button type="button" aria-pressed={!recibida} disabled={recibida}>{cargo ? 'Otros gastos (sin factura)' : 'Otros ingresos (sin factura)'}</button>
        </div>
        <span className="au-chip" data-tono="prop">Lo que cree Sumied</span>
      </div>
      {recibida && factura && (
        <div className="au-caja" data-tono="prop"><span className="au-ic">S</span>
          <div>La factura <b>{factura.numero}</b> de <b>{factura.tercero}</b> ({eur(factura.total)} €), del {fechaEs(factura.fecha)}, completa este cargo: se guarda <b>esa</b> factura en el libro, con su pago. No se crea otro gasto.</div>
        </div>
      )}
      <div className="au-fila">
        <div className="au-campo" style={{ width: 70 }}><span>Año</span><div className="au-cc" data-gris="si">{mov.fecha.slice(0, 4)}</div></div>
        <div className="au-campo" style={{ flex: 1 }}><span>Empresa</span><div className="au-cc" data-gris="si">{empresa.codigo && <span className="au-cod">{empresa.codigo}</span>}<span className="au-nombre">{empresa.nombre}</span></div></div>
        <label className="au-campo" style={{ width: 210 }}><span>Actividad</span>
          <select className="au-control" value={a.actividad ?? ''} onChange={(e) => pon({ actividad: e.target.value || null })} data-prop={prop('actividad')}>
            {vivas.map((x) => <option key={x.id} value={x.id}>{x.numero ?? ''} {x.descripcion}</option>)}
          </select>
        </label>
      </div>
      {!recibida && (
        <div className="au-fila">
          <div className="au-campo" style={{ width: 110 }}><span>Fecha</span><div className="au-cc" data-prop="si">{fechaEs(mov.fecha)}</div></div>
          <label className="au-campo" style={{ flex: 1 }}><span>{cargo ? 'Proveedor' : 'Cliente'}</span>
            <input className="au-control" value={a.tercero} maxLength={40} onChange={(e) => pon({ tercero: e.target.value })} data-prop={prop('tercero')} /></label>
          <label className="au-campo" style={{ width: 120 }}><span>N.I.F.</span>
            <input className="au-control" value={a.nif} maxLength={15} onChange={(e) => pon({ nif: e.target.value })} data-prop={prop('nif')} /></label>
        </div>
      )}
      <section className="au-bloque bn-bloque">
        <h3>{cargo ? 'Gastos' : 'Ingresos'}</h3>
        <label className="au-campo"><span>Grupo de {cargo ? 'gasto' : 'ingreso'}</span>
          <select className="au-control" value={a.grupo} onChange={(e) => pon({ grupo: e.target.value })} data-prop={prop('grupo')} aria-label={`Grupo de ${cargo ? 'gasto' : 'ingreso'}`}>
            <option value="">Elige el grupo…</option>
            {grupos.filter((g) => !g.noComputa).map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo}  {g.descripcion}</option>)}
          </select>
        </label>
        {!recibida && (
          <div className="au-fila bn-fila-concepto">
            <label className="au-campo" style={{ flex: 1 }}><span>Concepto</span>
              <input className="au-control" value={a.concepto} maxLength={40} onChange={(e) => pon({ concepto: e.target.value })} data-prop={prop('concepto')} aria-label="Concepto" /></label>
            <div className="au-campo" style={{ width: 110 }}><span>Importe</span><div className="au-cc" data-num="si" data-prop="si">{eur(Math.abs(mov.importe))}</div></div>
          </div>
        )}
      </section>
      <section className="au-bloque bn-bloque">
        <h3>Datos del {cargo ? 'pago' : 'cobro'}</h3>
        <div className="au-fila">
          <div className="au-campo" style={{ width: 120 }}><span>Fecha {cargo ? 'pago' : 'cobro'}</span><div className="au-cc" data-prop="si">{fechaEs(mov.fecha)}</div></div>
          <div className="au-campo" style={{ width: 170 }}><span>Medio de {cargo ? 'pago' : 'cobro'}</span><div className="au-cc" data-prop="si">{cargo ? 'Cargo en cuenta' : 'Abono en cuenta'}</div></div>
          <div className="au-campo" style={{ width: 110 }}><span>Importe</span><div className="au-cc" data-num="si" data-prop="si">{eur(Math.abs(mov.importe))}</div></div>
        </div>
        <div className="bn-casa"><span className="au-chip" data-tono="ok">Se casa con</span><span>el {cargo ? 'cargo' : 'abono'} del {fechaEs(mov.fecha)} de <b>{imp(mov.importe)} €</b> · {cuenta}<br /><span className="bn-mono">{mov.concepto}</span></span></div>
      </section>
      {!recibida && !clave && (
        <section className="bn-proximos" data-prueba="sin-ordenante">
          <label className="bn-proximos-cab"><input type="checkbox" disabled checked={false} readOnly /> <b>Aprobar también los próximos iguales</b></label>
          <p>Este abono no dice quién lo envía (el ordenante): una regla sin él casaría con todas las transferencias. Se aprueba solo este.</p>
        </section>
      )}
      {!recibida && clave && (
        <section className="bn-proximos" data-on={a.proximos !== null ? 'si' : undefined}>
          <label className="bn-proximos-cab"><input type="checkbox" checked={a.proximos !== null} onChange={(e) => pon({ proximos: e.target.checked ? 10 : null })} /> <b>Aprobar también los próximos iguales</b></label>
          <p>Los próximos {cargo ? 'cargos' : 'abonos'} de <b>{clave}</b> con el mismo concepto saldrán ya aprobados y casados, en «Aprobados por regla». Si el importe se sale del margen, irán a «Por aprobar».</p>
          <div className="bn-proximos-margen"><span>Importe</span>
            <div className="au-seg" role="group" aria-label="Margen del importe">
              {[0, 5, 10].map((p) => <button key={p} type="button" aria-pressed={a.proximos === p} disabled={a.proximos === null} onClick={() => pon({ proximos: p })}>{p === 0 ? `Igual (${eur(Math.abs(mov.importe))} €)` : `± ${p} %`}</button>)}
            </div>
          </div>
          <p className="bn-apoyo">Quedará como aprobada por {quien} el {fechaEs(hoy)}, y se puede quitar en Reglas.</p>
        </section>
      )}
      <span className="au-leyenda"><i />Propuesto por Sumied</span>
    </Panel>
  )
}

// ── Pedir la factura ────────────────────────────────────────────────────────────────────────────────────────────────

export function PedirFactura({ cargos, otras, razonSocial, cuenta, despacho, paraInicial, hoy, ocupado, como, sinCorreo, alConectar, alEncender, alPedir, alCerrar }: {
  cargos: Movimiento[]; otras: { mov: Movimiento; pedidaEl: string | null }[]; razonSocial: string; cuenta: string; despacho: string; paraInicial: string; hoy: string
  ocupado: boolean; como: PedirComo | null; /** Su ficha no tiene correo: se ofrece guardar el que se escriba. */ sinCorreo: boolean; alConectar: () => void; alEncender: () => void
  alPedir: (o: { movimientos: string[]; para: string; asunto: string; cuerpo: string; recordatorio: boolean; enviar: boolean; guardarCorreo: boolean }) => void; alCerrar: () => void
}) {
  const [guardar, setGuardar] = useState(true)
  const [para, setPara] = useState(paraInicial)
  const [recordatorio, setRecordatorio] = useState(true)
  const [extra, setExtra] = useState<Set<string>>(() => new Set(otras.filter((o) => !o.pedidaEl).map((o) => o.mov.id)))
  const todos = useMemo(() => [...cargos, ...otras.filter((o) => extra.has(o.mov.id)).map((o) => o.mov)].sort((a, b) => b.fecha.localeCompare(a.fecha)), [cargos, otras, extra])
  const lista: CargoPedido[] = todos.map((m) => ({ fecha: m.fecha, proveedor: proveedorDelConcepto(m.concepto), importe: m.importe }))
  const correo = correoPedir({ razonSocial, cuenta, despacho, cargos: lista })
  const [asunto, setAsunto] = useState<string | null>(null)
  const dentro7 = sumarDias(hoy, 7)
  const listaPasos = pasosParaEnviar(como, para, recordatorio)
  const falta = loQueFalta(listaPasos)
  const pedir = (enviar: boolean) => alPedir({ movimientos: todos.map((m) => m.id), para: para.trim(), asunto: asunto?.trim() || correo.asunto, cuerpo: correo.cuerpo, recordatorio, enviar, guardarCorreo: sinCorreo && guardar })
  const pasos: [string, ReactNode][] = [
    ['Qué se envía', <>Un correo con la fecha, el proveedor y el importe de cada cargo. Es el de la derecha: lo que ves es lo que le llega.</>],
    ['A quién', <>Directamente al autónomo, a <b>{para || 'el correo de su ficha'}</b>. Sale desde el correo del despacho, con vuestro nombre.</>],
    ['Cuándo', <>Al pulsar <b>«Enviar ahora»</b>. Si en 7 días no ha contestado, sale <b>un recordatorio</b> con lo que siga faltando. Se puede apagar abajo.</>],
    ['Cómo vuelve la factura', <>El autónomo <b>responde al correo con el PDF o una foto</b>.</>],
    ['Qué pasa al llegar', <>Sumied la lee y <b>la casa sola con su cargo</b>. Queda en <b>«Por aprobar»</b>: no entra en el libro hasta que alguien del despacho la apruebe. No se crea otro gasto.</>],
  ]
  return (
    <Panel titulo="Pedir la factura al cliente" sub={`${todos.length} ${todos.length === 1 ? 'cargo' : 'cargos'} sin factura de ${razonSocial}.`} ancho="ancho" alCerrar={alCerrar}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !!falta || todos.length === 0}
          onClick={() => pedir(true)}>
          <Send aria-hidden="true" />{ocupado ? 'Un momento…' : 'Enviar ahora'}</button>
        <button type="button" className="au-hb" disabled={ocupado || !para.trim() || todos.length === 0} onClick={() => pedir(false)}>Guardar sin enviar</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button>
        <span className="au-esp" />
        <span className="au-nota" data-tono={falta ? 'rev' : undefined} role="status">{falta ?? 'Todo listo: puede salir.'}</span>
      </>}>
      <AntesDeEnviar pasos={listaPasos} puedoEncender={como?.puedoEncender ?? false} ocupado={ocupado} alConectar={alConectar} alEncender={alEncender} />
      <div className="bn-pedir">
        <section className="bn-pasos">
          <h3>Cómo funciona, paso a paso</h3>
          <ol>{pasos.map(([t, d], i) => <li key={t}><span className="bn-paso-n">{i + 1}</span><div><b>{t}</b><p>{d}</p></div></li>)}</ol>
        </section>
        <section className="bn-correo">
          <div className="au-campo"><span>De</span><div className="au-cc" data-gris="si">{como?.desde ?? `${despacho} · sin correo conectado`}</div></div>
          <label className="au-campo"><span>Para</span><input className="au-control" type="email" value={para} onChange={(e) => setPara(e.target.value)} data-prop={para && para === paraInicial ? 'si' : undefined} aria-label="Para" /></label>
          {sinCorreo && <label className="au-check"><input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} /> Guardarlo en su ficha, que no tiene correo</label>}
          <label className="au-campo"><span>Asunto</span><input className="au-control" value={asunto ?? correo.asunto} onChange={(e) => setAsunto(e.target.value)} aria-label="Asunto" /></label>
          <div className="bn-carta" aria-label="Vista previa del correo">
            <p>{correo.cuerpo.split('\n')[0]}</p>
            <p>En tu {cuenta} hay {lista.length === 1 ? 'este cargo del que' : 'estos cargos de los que'} no tenemos factura:</p>
            <table><thead><tr><th>Fecha</th><th>Proveedor</th><th className="au-num">Importe</th></tr></thead>
              <tbody>{lista.map((c, i) => <tr key={i}><td>{fechaEs(c.fecha)}</td><td>{c.proveedor}</td><td className="au-num">{eur(Math.abs(c.importe))} €</td></tr>)}</tbody></table>
            <p>Responde a este correo con el PDF o una foto.</p>
            <p>Si alguno no es un gasto del negocio, dínoslo y lo apartamos.</p>
            <p>Un saludo,<br />{despacho}</p>
          </div>
          <label className="bn-interruptor"><input type="checkbox" role="switch" checked={recordatorio} onChange={(e) => setRecordatorio(e.target.checked)} />
            <span><b>Recordatorio a los 7 días</b> · el {fechaEs(dentro7)}, si no ha contestado</span></label>
          {otras.length > 0 && (
            <div className="bn-otras"><h3>Pedir a la vez otras que faltan</h3>
              {otras.map((o) => (
                <label key={o.mov.id} className="au-check"><input type="checkbox" checked={extra.has(o.mov.id)} onChange={(e) => setExtra((s) => { const n = new Set(s); if (e.target.checked) n.add(o.mov.id); else n.delete(o.mov.id); return n })} />
                  {fechaEs(o.mov.fecha)} · {proveedorDelConcepto(o.mov.concepto)} · {eur(Math.abs(o.mov.importe))} € {o.pedidaEl && <span className="au-chip" data-tono="az">Ya pedida el {fechaEs(o.pedidaEl).slice(0, 5)}</span>}</label>
              ))}
            </div>
          )}
        </section>
      </div>
    </Panel>
  )
}

// ── Buscar la factura ───────────────────────────────────────────────────────────────────────────────────────────────

export function BuscarFactura({ mov, facturas, inicial, anio, ocupado, alCasar, alCerrar }: {
  mov: Movimiento; facturas: FacturaLibro[]; inicial: string[]; anio: string; ocupado: boolean; alCasar: (ids: string[]) => void; alCerrar: () => void
}) {
  const doc = mov.importe < 0 ? 'recibida' : 'emitida'
  const [q, setQ] = useState(() => facturas.find((f) => f.id === inicial[0])?.tercero ?? '')
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(inicial))
  const libres = facturas.filter((f) => f.documento === doc && (!f.casada || marcadas.has(f.id)))
  const t = q.trim().toUpperCase()
  const vistas = libres.filter((f) => !t || f.tercero.toUpperCase().includes(t) || f.numero.toUpperCase().includes(t) || eur(f.total).includes(q.trim()) || marcadas.has(f.id))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const suma = libres.filter((f) => marcadas.has(f.id)).reduce((s, f) => s + f.total, 0)
  const cuadra = marcadas.size > 0 && suma === Math.abs(mov.importe)
  const sel = libres.filter((f) => marcadas.has(f.id))
  return (
    <Panel titulo="Buscar la factura" sub={<><span className="bn-mono">{mov.concepto}</span> · {fechaEs(mov.fecha)} · {eur(Math.abs(mov.importe))} €</>} ancho="medio" alCerrar={alCerrar}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !cuadra} onClick={() => alCasar([...marcadas])}>{ocupado ? 'Casando…' : `Casar con ${marcadas.size} ${marcadas.size === 1 ? 'factura' : 'facturas'}`}</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button>
      </>}>
      <label className="au-campo"><span>Buscar por {doc === 'recibida' ? 'proveedor' : 'cliente'}, número o importe</span>
        <input className="au-control" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar la factura" /></label>
      {marcadas.size > 0 && (cuadra
        ? <div className="au-caja" data-tono="ok"><CheckCircle2 className="bn-ic" aria-hidden="true" /><div>{sel.map((f) => eur(f.total)).join(' + ')} = <b>{eur(suma)} €</b>: cuadra con el {doc === 'recibida' ? 'cargo' : 'abono'}. {sel.length === 1 ? 'La factura ya está' : `Las ${sel.length} facturas ya están`} en el libro: casar{sel.length === 1 ? 'la' : 'las'} solo {sel.length === 1 ? 'la' : 'las'} marca como {doc === 'recibida' ? 'pagada' : 'cobrada'}{sel.length === 1 ? '' : 's'}.</div></div>
        : <div className="au-caja" data-tono="rev"><AlertTriangle className="bn-ic" aria-hidden="true" /><div>Las marcadas suman <b>{eur(suma)} €</b> y el {doc === 'recibida' ? 'cargo' : 'abono'} es de <b>{eur(Math.abs(mov.importe))} €</b>: no cuadra.</div></div>)}
      <table className="bn-tabla-panel">
        <thead><tr><th className="au-marca" /><th>Fecha</th><th>{doc === 'recibida' ? 'Proveedor' : 'Cliente'}</th><th>N.º factura</th><th className="au-num">Total</th></tr></thead>
        <tbody>
          {vistas.length === 0 && <tr><td colSpan={5} className="au-vacia">No hay ninguna factura {doc === 'recibida' ? 'recibida guardada' : 'expedida'} sin casar que encaje. Las {doc === 'recibida' ? 'recibidas' : 'expedidas'} se meten en su pantalla.</td></tr>}
          {vistas.map((f) => (
            <tr key={f.id} aria-selected={marcadas.has(f.id)}>
              <td className="au-marca"><input type="checkbox" aria-label={`Marcar ${f.numero}`} checked={marcadas.has(f.id)} onChange={(e) => setMarcadas((s) => { const n = new Set(s); if (e.target.checked) n.add(f.id); else n.delete(f.id); return n })} /></td>
              <td>{fechaEs(f.fecha)}</td><td className="au-corta">{f.tercero}</td><td>{f.numero}</td><td className="au-num">{eur(f.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="au-nota">Salen las facturas {doc === 'recibida' ? 'recibidas guardadas en el libro' : 'expedidas'} de {anio} que aún no tienen su {doc === 'recibida' ? 'pago' : 'cobro'} casado con el banco (hoy, {libres.length}). Se pueden marcar varias.</p>
    </Panel>
  )
}

// ── Aprobar lo propuesto ────────────────────────────────────────────────────────────────────────────────────────────

export function AprobarPropuesto({ filas, comisiones = [], trimestre, vaA, ocupado, alAprobar, alCerrar }: {
  filas: { mov: Movimiento; rev: Revision }[]; comisiones?: Comision[]; trimestre: string; vaA: (r: Revision, m: Movimiento) => string; ocupado: boolean
  alAprobar: (ids: string[], comisiones: string[]) => void; alCerrar: () => void
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set([...filas.filter((f) => !f.rev.fueraMargen).map((f) => f.mov.id), ...comisiones.map((c) => c.id)]))
  const total = filas.filter((f) => marcadas.has(f.mov.id)).reduce((s, f) => s + Math.abs(f.mov.importe), 0) + comisiones.filter((c) => marcadas.has(c.id)).reduce((s, c) => s + c.importe, 0)
  const marcar = (id: string, si: boolean) => setMarcadas((s) => { const n = new Set(s); if (si) n.add(id); else n.delete(id); return n })
  const ids = () => filas.filter((f) => marcadas.has(f.mov.id)).map((f) => f.mov.id)
  const coms = () => comisiones.filter((c) => marcadas.has(c.id)).map((c) => c.id)
  return (
    <Panel titulo="Aprobar lo propuesto" sub={`Revisa la lista. Lo que apruebes entra en el libro y en el 130 del ${trimestre}.`} ancho="medio" alCerrar={alCerrar}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || marcadas.size === 0} onClick={() => alAprobar(ids(), coms())}>{ocupado ? 'Aprobando…' : `Aprobar ${marcadas.size} ${marcadas.size === 1 ? 'movimiento' : 'movimientos'} · ${eur(total)} €`}</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button>
      </>}>
      <table className="bn-tabla-panel">
        <thead><tr><th className="au-marca" /><th>Fecha</th><th>Proveedor</th><th>Va a</th><th className="au-num">Importe</th></tr></thead>
        <tbody>
          {filas.map(({ mov, rev }) => (
            <tr key={mov.id} aria-selected={marcadas.has(mov.id)}>
              <td className="au-marca"><input type="checkbox" aria-label={`Marcar el del ${fechaEs(mov.fecha)}`} checked={marcadas.has(mov.id)} onChange={(e) => setMarcadas((s) => { const n = new Set(s); if (e.target.checked) n.add(mov.id); else n.delete(mov.id); return n })} /></td>
              <td>{fechaEs(mov.fecha)}</td>
              <td className="au-corta">{rev.fueraMargen && <span className="au-chip" data-tono="rev">Fuera del margen</span>} {rev.propuesta?.tercero || proveedorDelConcepto(mov.concepto)}</td>
              <td>{vaA(rev, mov)}</td><td className="au-num">{eur(Math.abs(mov.importe))}</td>
            </tr>
          ))}
          {comisiones.map((c) => (
            <tr key={c.id} aria-selected={marcadas.has(c.id)}>
              <td className="au-marca"><input type="checkbox" aria-label={`Marcar la comisión del ${fechaEs(c.fecha)}`} checked={marcadas.has(c.id)} onChange={(e) => marcar(c.id, e.target.checked)} /></td>
              <td>{fechaEs(c.fecha)}</td><td className="au-corta">GoCardless · comisión de la remesa</td><td>Otros gastos · {c.grupo}</td><td className="au-num">{eur(c.importe)}</td>
            </tr>
          ))}
          <tr className="au-tot"><td /><td colSpan={3}>{marcadas.size} de {filas.length + comisiones.length} marcados</td><td className="au-num">{eur(total)}</td></tr>
        </tbody>
      </table>
      <div className="au-caja" data-tono="rev"><span className="au-ic">!</span>
        <div>Aprueba solo lo que sea <b>gasto de la actividad</b>. Si el autónomo usó la cuenta para algo de casa, desmárcalo y apártalo como «Es personal». Lo que se sale del margen de su regla viene sin marcar: ábrelo y revísalo.</div>
      </div>
      <p className="au-nota"><Info className="bn-ic-peq" aria-hidden="true" /> Cada uno queda en «Aprobados a mano» con tu nombre y la fecha, y se puede deshacer.</p>
    </Panel>
  )
}

// ── BAN2 · La comisión de una remesa de GoCardless ──────────────────────────────────────────────────────────────────

export function FichaComision({ c, remesa, grupos, ocupado, alAprobar, alApartar, alCerrar }: {
  c: Comision; remesa: Remesa | null; grupos: Grupo[]; ocupado: boolean; alAprobar: (grupo: string) => void; alApartar: () => void; alCerrar: () => void
}) {
  const [grupo, setGrupo] = useState(c.grupo)
  return (
    <Panel titulo="Comisión de GoCardless" ancho="medio" alCerrar={alCerrar}
      sub={<>Viene de «Revisar el banco» · rellenado por Sumied con la remesa del {fechaEs(c.fecha)}. <b>Aún no está en el libro: entra al aprobarla.</b></>}
      pie={<>
        <button type="button" className="au-hb" data-tipo="pri" disabled={ocupado || !grupo} onClick={() => alAprobar(grupo)}><Save aria-hidden="true" />{ocupado ? 'Aprobando…' : 'Aprobar como gasto'}</button>
        <button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="au-hb" disabled={ocupado} onClick={alApartar}>No es un gasto</button>
      </>}>
      <table className="bn-tabla-panel">
        <tbody>
          <tr><td>Proveedor</td><td><b>GoCardless</b></td></tr>
          <tr><td>Remesa</td><td>{remesa ? textoRemesa(remesa) : `Remesa de GoCardless del ${fechaEs(c.fecha).slice(0, 5)}`}</td></tr>
          {remesa && <tr><td>Abonado en el banco</td><td className="au-num">{eur(remesa.neto)} €</td></tr>}
          <tr><td>Comisión</td><td className="au-num"><b>{eur(c.importe)} €</b></td></tr>
          {remesa && <tr><td>Cobros de la remesa</td><td>{remesa.cobros.length} ({conFactura(remesa).length} con su factura en el libro)</td></tr>}
        </tbody>
      </table>
      <label className="au-campo"><span>Grupo · Otros gastos</span>
        <select className="au-control" aria-label="Grupo · Otros gastos" value={grupo} onChange={(e) => setGrupo(e.target.value)} data-prop={grupo === c.grupo ? 'si' : undefined}>
          {!grupos.some((g) => g.codigo === c.grupo) && <option value={c.grupo}>{c.grupo} ★</option>}
          {grupos.map((g) => <option key={g.codigo} value={g.codigo}>{g.codigo} {g.descripcion}{g.codigo === c.grupo ? ' ★' : ''}</option>)}
        </select>
      </label>
      <div className="au-caja" data-tono="prop"><span className="au-ic">S</span><div><b>Lo que cree Sumied:</b> {c.porque}</div></div>
      <p className="au-nota"><Info className="bn-ic-peq" aria-hidden="true" /> {SIN_PROXIMOS_COMISION}</p>
    </Panel>
  )
}
