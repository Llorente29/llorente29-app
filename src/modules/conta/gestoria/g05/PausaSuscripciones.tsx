// src/modules/conta/gestoria/g05/PausaSuscripciones.tsx
//
// C4 (16/12/2026) · «Pasar las suscripciones a Sumied», en la tarjeta de GoCardless de cada empresa (Ajustes › Cobros).
// Plan «Enero de Anny desde Sumied»: desde enero el cargo de cada cliente lo crea Sumied (C3), así que las suscripciones
// de GoCardless se pausan antes de que GoCardless cree los cargos del mes.
//
//   1. El aviso del cambio (Julio, 16/12: «Avisar antes y pausar»): «Mandarme una prueba» a quien pulsa; a los clientes,
//      solo Julio y con cuántos correos salen.
//   2. Las suscripciones activas y pausadas, para marcar una tanda (de 2 para la prueba, o todas).
//   3. «Comprobar en GoCardless»: lee en vivo cada una y dice qué se hará y qué se salta, con su porqué. Luego «Sí,
//      pausar N (X € al mes)»: el servidor no toca nada si ya no es lo mismo. En real, solo Julio.
//   4. «Reanudar» (la vuelta atrás): solo las que pausó Sumied, y nunca si el cliente ya tiene su cargo de Sumied en el mes.
//   5. El registro de cada tanda.
// Sin ventanas del navegador: todo se confirma en la propia tarjeta. Cada botón dice lo que ha hecho (regla 8).

import { useEffect, useMemo, useState } from 'react'
import { Boton } from '@/modules/conta/diseno'
import { avisoDelCambio, comprobarPausa, hacerPausa, leerPausas, type ListaPausa, type PlanPausa, type SuscripcionPausable } from '@/modules/conta/services/gestoriaService'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { estadoDeSuscripcion, pausadaPorSumied } from './pausaVista'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const fechaHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '')

export function PausaSuscripciones({ emisor, nombre }: { emisor: string; nombre: string }) {
  const [lista, setLista] = useState<{ de: string; v: ListaPausa | null } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [plan, setPlan] = useState<{ accion: 'pausar' | 'reanudar'; ids: string[]; p: PlanPausa } | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [cambio, setCambio] = useState<{ texto: string; pendientes: number; confirmando: boolean } | null>(null)
  const [verRegistro, setVerRegistro] = useState(false)

  useEffect(() => {
    let vivo = true
    leerPausas(emisor).then((v) => { if (vivo) setLista({ de: emisor, v }) }).catch((x) => { if (vivo) { setLista({ de: emisor, v: null }); setAviso({ ok: false, texto: msg(x) }) } })
    return () => { vivo = false }
  }, [emisor, vuelta])
  const v = lista?.de === emisor ? lista.v : null
  const subs = useMemo(() => v?.suscripciones ?? [], [v])
  const activas = subs.filter((s) => s.estado === 'active')
  const deSumied = subs.filter(pausadaPorSumied)
  if (!v) return aviso ? <p className="cxg-nota">{aviso.texto}</p> : null
  if (!subs.length && !v.registro.length) return null

  const real = v.entorno === 'real'
  const ids = [...marcadas]
  const marcar = (xs: SuscripcionPausable[]) => { setMarcadas(new Set(xs.map((s) => s.gcId))); setPlan(null) }
  const alternar = (id: string) => { const n = new Set(marcadas); if (n.has(id)) n.delete(id); else n.add(id); setMarcadas(n); setPlan(null) }
  const hacer = async (que: string, f: () => Promise<void>) => {
    setOcupado(que); setAviso(null)
    try { await f() } catch (x) { setAviso({ ok: false, texto: msg(x) }) } finally { setOcupado(null) }
  }
  const comprobar = (accion: 'pausar' | 'reanudar') => hacer(`comprobar-${accion}`, async () => {
    const p = await comprobarPausa(emisor, accion, ids)
    setPlan({ accion, ids, p }); setAviso({ ok: true, texto: p.frase })
  })
  const confirmar = () => plan && hacer('hacer', async () => {
    const f = await hacerPausa(emisor, plan.accion, plan.ids, { n: plan.p.resumen.n, cent: plan.p.resumen.cent })
    setAviso({ ok: true, texto: f }); setPlan(null); setMarcadas(new Set()); setVuelta((n) => n + 1)
  })
  const sumaActivas = activas.reduce((s, x) => s + x.importeCent, 0)

  return (
    <div className="pg-dialogo-campos" data-prueba="pausa-suscripciones">
      <div>
        <strong>Pasar las suscripciones a Sumied</strong>
        <p className="cxg-apoyo">
          Desde enero el cargo de cada cliente de {nombre} lo crea Sumied. Antes, las suscripciones de GoCardless se pausan
          (GoCardless crea sus cargos unos dos días hábiles antes del día de cargo; pausar no anula un cargo ya creado).
          Hoy: {activas.length} activas ({euros(sumaActivas)} al mes), {deSumied.length} pausadas por Sumied.
          {real ? ' Pausar o reanudar de verdad lo hace Julio; cualquiera puede comprobar.' : ' Cuenta de pruebas (sandbox): no cobra a nadie.'}
        </p>
      </div>

      <div data-bloque="aviso-cambio">
        <strong>1 · Avisar a los clientes antes</strong>
        <p className="cxg-apoyo">Al pausar, GoCardless manda a cada cliente «Tu suscripción se ha pausado». Este correo, desde el Gmail de {nombre}, le explica antes que el cargo sigue igual: mismo banco y mismo día. {v.avisados ? `Ya lo tienen ${v.avisados} clientes${v.avisadosUltimo ? ` (el último, ${fechaHora(v.avisadosUltimo)})` : ''}.` : 'Aún no lo tiene nadie.'}</p>
        <div className="cxg-fila-botones" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Boton disabled={!!ocupado} onClick={() => void hacer('cambio-prueba', async () => { const r = await avisoDelCambio(emisor, 'prueba'); setCambio({ texto: r.texto, pendientes: r.pendientes, confirmando: false }); setAviso({ ok: r.ok, texto: r.texto }) })}>
            {ocupado === 'cambio-prueba' ? 'Mandando la prueba…' : 'Mandarme una prueba del aviso'}
          </Boton>
          {cambio && cambio.pendientes > 0 && (v.puedeReal || !real) && !cambio.confirmando && (
            <Boton disabled={!!ocupado} onClick={() => setCambio({ ...cambio, confirmando: true })}>Mandar el aviso a {cambio.pendientes} clientes…</Boton>
          )}
          {cambio?.confirmando && (
            <>
              <Boton variante="principal" disabled={!!ocupado} data-prueba="confirmar-aviso-cambio"
                onClick={() => void hacer('cambio-enviar', async () => { const r = await avisoDelCambio(emisor, 'enviar', cambio.pendientes); setAviso({ ok: r.ok, texto: r.texto }); setCambio(null); setVuelta((n) => n + 1) })}>
                {ocupado === 'cambio-enviar' ? 'Mandando…' : `Sí, mandar ${cambio.pendientes} correos`}
              </Boton>
              <Boton disabled={!!ocupado} onClick={() => setCambio({ ...cambio, confirmando: false })}>Todavía no</Boton>
            </>
          )}
        </div>
      </div>

      <div data-bloque="tanda">
        <strong>2 · Pausar por tandas</strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
          <Boton disabled={!!ocupado || !activas.length} onClick={() => marcar(activas.slice(0, 2))}>Marcar 2 para la prueba</Boton>
          <Boton disabled={!!ocupado || !activas.length} onClick={() => marcar(activas)}>Marcar todas las activas ({activas.length})</Boton>
          <Boton disabled={!!ocupado || !deSumied.length} onClick={() => marcar(deSumied)}>Marcar las pausadas por Sumied ({deSumied.length})</Boton>
          {marcadas.size > 0 && <Boton disabled={!!ocupado} onClick={() => marcar([])}>Quitar marcas</Boton>}
        </div>
        <div className="g5-tabla-caja" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table className="g5-tabla" aria-label="Suscripciones de GoCardless">
            <thead><tr><th scope="col"><span className="sr-only">Marcar</span></th><th scope="col">Cliente</th><th scope="col">Suscripción</th><th scope="col" className="g5-num">Al mes</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {subs.map((s) => {
                const e = estadoDeSuscripcion(s)
                return (
                  <tr key={s.gcId} data-estado={s.estado}>
                    <td><input type="checkbox" aria-label={`Marcar ${s.cliente} · ${s.nombre ?? s.gcId}`} checked={marcadas.has(s.gcId)} disabled={!!ocupado} onChange={() => alternar(s.gcId)} /></td>
                    <td>{s.cliente}</td>
                    <td>{s.nombre ?? '—'} <span className="cxg-mono">{s.gcId}</span></td>
                    <td className="g5-num">{euros(s.importeCent)}</td>
                    <td><span className="cxg-estado" data-tono={e.tono === 'gris' ? undefined : e.tono}>{e.texto}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Boton disabled={!!ocupado || !ids.length} onClick={() => void comprobar('pausar')}>{ocupado === 'comprobar-pausar' ? 'Comprobando en GoCardless…' : `Comprobar pausar ${ids.length || ''}`.trim()}</Boton>
          <Boton disabled={!!ocupado || !ids.length} onClick={() => void comprobar('reanudar')}>{ocupado === 'comprobar-reanudar' ? 'Comprobando en GoCardless…' : `Comprobar reanudar ${ids.length || ''}`.trim()}</Boton>
        </div>
        {plan && (
          <div data-prueba="plan-pausa" style={{ marginTop: 8 }}>
            <ul className="cxg-apoyo" style={{ margin: '4px 0', paddingLeft: 18 }}>
              {plan.p.filas.map((f) => (
                <li key={f.id} data-hacer={f.hacer}>{f.cliente} · {euros(f.importeCent)}: {f.hacer ? (plan.accion === 'pausar' ? 'se pausa' : 'se reanuda') : `se salta. ${f.porque ?? ''}`}</li>
              ))}
            </ul>
            {plan.p.resumen.n > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Boton variante="principal" disabled={!!ocupado || (real && !v.puedeReal)} data-prueba="confirmar-pausa" onClick={() => void confirmar()}>
                  {ocupado === 'hacer' ? (plan.accion === 'pausar' ? 'Pausando…' : 'Reanudando…')
                    : `Sí, ${plan.accion} ${plan.p.resumen.n === 1 ? '1 suscripción' : `${plan.p.resumen.n} suscripciones`} (${euros(plan.p.resumen.cent)} al mes)`}
                </Boton>
                <Boton disabled={!!ocupado} onClick={() => setPlan(null)}>Volver</Boton>
              </div>
            )}
            {real && !v.puedeReal && plan.p.resumen.n > 0 && <p className="cxg-apoyo">Lo de verdad lo pulsa Julio.</p>}
          </div>
        )}
      </div>

      {aviso && <p className={aviso.ok ? 'cxg-apoyo' : 'cxg-nota'} role="status" data-prueba="pausa-frase">{aviso.texto}</p>}

      {v.registro.length > 0 && (
        <div data-bloque="registro-pausas">
          <Boton variante="enlace" onClick={() => setVerRegistro(!verRegistro)}>{verRegistro ? 'Ocultar el registro' : `Ver el registro (${v.registro.length})`}</Boton>
          {verRegistro && (
            <div className="g5-tabla-caja" style={{ maxHeight: 300, overflowY: 'auto' }}>
              <table className="g5-tabla" aria-label="Registro de pausas">
                <thead><tr><th scope="col">Cuándo</th><th scope="col">Qué</th><th scope="col">Cliente</th><th scope="col" className="g5-num">Al mes</th><th scope="col">Resultado</th><th scope="col">Quién</th></tr></thead>
                <tbody>
                  {v.registro.map((r, i) => (
                    <tr key={`${r.lote}-${r.gcId}-${i}`}>
                      <td>{fechaHora(r.creadoAt)}</td>
                      <td>{r.accion === 'pausar' ? 'Pausar' : 'Reanudar'}{r.entorno === 'pruebas' ? ' (pruebas)' : ''}</td>
                      <td>{r.cliente ?? r.gcId}</td>
                      <td className="g5-num">{euros(r.importeCent)}</td>
                      <td>{r.estado === 'hecha' ? 'Hecha' : r.estado === 'saltada' ? 'Saltada' : r.estado === 'fallo' ? 'Falló' : r.estado === 'en_curso' ? 'En curso' : 'Sin respuesta'}{r.porque ? ` · ${r.porque}` : ''}</td>
                      <td>{r.quien ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
