// src/modules/conta/facturacion/recibos/PlazosDialogo.tsx
//
// RS4 (Julio, 19/12) · «Pago a plazos» del recibo elegido: dar un plan (2 o 3 pagos que sumen lo que debe), apuntar lo que va
// pagando y cerrarlo. No manda ni cobra nada; el cobro se registra donde siempre.
import { useEffect, useState } from 'react'
import { AlertTriangle, CircleCheck, Info } from 'lucide-react'
import { apuntarPagoPlan, cerrarPlan, crearPlan, leerTotalPlan, quitarPagoPlan, type Plazos, type PlanPlazos } from '@/modules/conta/services/cobrosService'
import { aCentimos, enEuros, frenoDelPlan, repartir } from './plazos'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const ESTADO: Readonly<Record<PlanPlazos['estado'], string>> = { al_dia: 'Al día: el recobro espera', fallado: 'Incumplido', pagado: 'Pagado, falta registrar el cobro', saldado: 'Saldado', cerrado: 'Cerrado' }

export default function PlazosDialogo({ reciboId, nombre, hoy, ajuste, plan, cerrar }: {
  reciboId: string; nombre: string; hoy: string; ajuste: Plazos; plan: PlanPlazos | undefined; cerrar: (frase: string | null) => void
}) {
  // También el cerrado que aún frena (pago a cuenta sin registrar): desde aquí se ve y se corrige.
  const abierto = plan && plan.estado !== 'saldado' && (plan.estado !== 'cerrado' || plan.freno) ? plan : null
  const vivo = abierto?.estado === 'al_dia' || abierto?.estado === 'fallado' || abierto?.estado === 'cerrado'
  const [total, setTotal] = useState<number | null>(null)
  const [n, setN] = useState(2)
  // Null: el reparto propuesto; con algo escrito, lo escrito (cambiar el número de pagos vuelve al propuesto).
  const [escritas, setFilas] = useState<{ fecha: string; texto: string }[] | null>(null)
  const [nota, setNota] = useState('')
  const [pago, setPago] = useState({ texto: '', fecha: hoy })
  const [motivo, setMotivo] = useState('')
  const [ajeno, setAjeno] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  useEffect(() => {
    if (abierto) return
    let vivo = true
    leerTotalPlan(reciboId).then((t) => { if (vivo) setTotal(t) }, (e: unknown) => { if (vivo) setFallo(msg(e)) })
    return () => { vivo = false }
  }, [reciboId, abierto])
  const filas = escritas ?? (total ? repartir(total, n, hoy).map((p) => ({ fecha: p.fecha, texto: enEuros(p.cent) })) : [])

  const plazos = filas.map((f) => ({ fecha: f.fecha, cent: aCentimos(f.texto) }))
  const freno = total === null ? 'Leyendo lo que debe…' : total <= 0 ? 'Ya no debe nada.' : frenoDelPlan(plazos, total, ajuste.min_cent, hoy)
  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true); setFallo(null)
    try { cerrar(await f()) } catch (e) { setFallo(msg(e)); setOcupado(false) }
  }
  const pagoCent = aCentimos(pago.texto)

  return (
    <>
      <div className="velo" onClick={() => !ocupado && cerrar(null)} />
      <div className="dlg dlg-op" role="dialog" aria-modal="true" aria-label="Pago a plazos">
        <header>
          <h2>Pago a plazos · {nombre}</h2>
          <span className="nchip">{abierto ? `Plan de ${enEuros(abierto.total_cent)} €` : total === null ? 'Leyendo…' : `Debe ${enEuros(total)} €`}</span>
        </header>
        <div className="dlg-c">
          {abierto ? (
            <>
              <p className="otro">{ESTADO[abierto.estado]} · lleva {enEuros(abierto.cubierto_cent)} € de {enEuros(abierto.total_cent)} € · dado por {abierto.creado_por ?? 'alguien del despacho'} el {ddmm(abierto.creado_el)}{abierto.nota ? ` · «${abierto.nota}»` : ''}</p>
              <ul className="hara">
                {abierto.plazos.map((p) => (
                  <li key={p.fecha}>{p.cubierto ? <CircleCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}<span>{ddmm(p.fecha)} · {enEuros(p.cent)} € · {p.cubierto ? 'cubierto' : p.fecha < hoy ? 'sin ver' : 'pendiente'}</span></li>
                ))}
              </ul>
              {abierto.freno && <p className="nota2"><Info aria-hidden="true" />{abierto.freno}</p>}
              {!!abierto.pagos.length && (
                <>
                  <h3>Apuntado en el plan</h3>
                  <ul className="hara">
                    {abierto.pagos.map((p) => (
                      <li key={p.id}><CircleCheck aria-hidden="true" /><span>{ddmm(p.fecha)} · {enEuros(p.cent)} € <button type="button" className="btn" disabled={ocupado} onClick={() => void hacer(() => quitarPagoPlan(p.id))}>Quitar</button></span></li>
                    ))}
                  </ul>
                </>
              )}
              {!!abierto.entradas.length && (
                <p className="nota2"><Info aria-hidden="true" />Dinero suyo visto desde el plan: {abierto.entradas.map((e) => `${enEuros(e.cent)} € el ${ddmm(e.fecha)} (${e.via})`).join(' · ')}. Si es de este plan, apúntalo.</p>
              )}
              {vivo && (<>
              <h3>Apuntar un pago del plan</h3>
              <div className="dg">
                <label className="campo"><span>Importe (€)</span><input type="text" inputMode="decimal" value={pago.texto} disabled={ocupado} onChange={(e) => setPago({ ...pago, texto: e.target.value })} /></label>
                <label className="campo"><span>Fecha</span><input type="date" value={pago.fecha} max={hoy} disabled={ocupado} onChange={(e) => setPago({ ...pago, fecha: e.target.value })} /></label>
              </div>
              <button type="button" className="btn" disabled={ocupado || !pagoCent || !pago.fecha} onClick={() => void hacer(() => apuntarPagoPlan(abierto.id, pagoCent!, pago.fecha))}>Apuntar en el plan</button>
              <h3>Cerrar el plan</h3>
              <label className="campo ancho"><span>Motivo (el recobro sigue donde estaba)</span><input type="text" value={motivo} maxLength={500} disabled={ocupado} onChange={(e) => setMotivo(e.target.value)} /></label>
              {!!abierto.entradas.length && !abierto.cubierto_cent && (
                <label className="nota2"><input type="checkbox" checked={ajeno} disabled={ocupado} onChange={(e) => setAjeno(e.target.checked)} /> El dinero visto no es de este plan</label>
              )}
              <button type="button" className="btn" disabled={ocupado || motivo.trim().length < 5} onClick={() => void hacer(() => cerrarPlan(abierto.id, motivo.trim(), ajeno))}>Cerrar el plan</button>
              </>)}
            </>
          ) : (
            <>
              {plan && <p className="otro">Plan anterior: {ESTADO[plan.estado].toLowerCase()}, dado el {ddmm(plan.creado_el)}{plan.cerrado_motivo ? ` («${plan.cerrado_motivo}»)` : ''}.</p>}
              <div className="dg">
                <label className="campo"><span>En cuántos pagos</span>
                  <select value={n} disabled={ocupado} onChange={(e) => { setN(Number(e.target.value)); setFilas(null) }}>
                    {Array.from({ length: Math.max(ajuste.max - 1, 1) }, (_, i) => i + 2).map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </label>
              </div>
              {filas.map((f, i) => (
                <div className="dg" key={i}>
                  <label className="campo"><span>Fecha del pago {i + 1}</span><input type="date" value={f.fecha} min={hoy} disabled={ocupado} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, fecha: e.target.value } : x)))} /></label>
                  <label className="campo"><span>Importe del pago {i + 1} (€)</span><input type="text" inputMode="decimal" value={f.texto} disabled={ocupado} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))} /></label>
                </div>
              ))}
              <label className="campo ancho"><span>Nota (opcional)</span><input type="text" value={nota} maxLength={500} disabled={ocupado} onChange={(e) => setNota(e.target.value)} /></label>
              {freno && <p className="nota2" role="alert"><AlertTriangle aria-hidden="true" />{freno}</p>}
              <p className="nota2"><Info aria-hidden="true" />Mientras lo cumpla (3 días de margen) no salen avisos ni suspensión. Cada pago se apunta aquí, y el cobro se registra donde siempre.</p>
            </>
          )}
          {fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />No se ha guardado: {fallo}</p>}
        </div>
        <footer>
          <span className="izq"><Info aria-hidden="true" />No se manda ni se cobra nada.</span>
          <button type="button" className="btn" onClick={() => cerrar(null)} disabled={ocupado}>{abierto ? 'Cerrar ventana' : 'Cancelar'}</button>
          {!abierto && (
            <button type="button" className="prim" disabled={ocupado || !!freno} onClick={() => void hacer(() => crearPlan(reciboId, plazos.map((p) => ({ fecha: p.fecha, cent: p.cent! })), nota.trim()))}>
              {ocupado ? 'Guardando…' : 'Guardar el plan'}
            </button>
          )}
        </footer>
      </div>
    </>
  )
}
