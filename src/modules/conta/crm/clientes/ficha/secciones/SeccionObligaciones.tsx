// FD12b · Sección «Obligaciones» (§4.9): la rejilla por modelo y periodo, y el ciclo de cada celda. Se ve en la ficha de
// cualquier cliente: /conta/crm/clientes/<cliente> › «Obligaciones» (índice de la izquierda), con «Ver como» Fiscal, Renta o
// Despacho. Arriba, lo vencido (regla 7: ordena, no esconde); la rejilla lo enseña todo. Los plazos los da la base (FD12a).
// Escribe solo en las tablas de FD12a, con conta_crm_obligacion_marcar; Cobros y facturación no se tocan.
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, VacioConAccion, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerEjercicio, leerModelosCliente, marcarObligacion } from '@/modules/conta/crm/clientes/ficha/apiObligaciones'
import {
  CADENCIA, ETIQUETA_ESTADO, diaLargo, etiquetaPeriodo, lineaPlazo, nombreModelo, origenPlazo, cuandoVence,
} from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import {
  ETIQUETA_CELDA, armarRejilla, confirmacion, contarCeldas, etiquetaCorta, faltaAlgo, hoyMadrid, pasosDesde, plazoCorto, vencidas,
  type Celda, type EstadoCelda, type PasoCiclo,
} from '@/modules/conta/crm/clientes/ficha/modeloRejilla'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/tramites.css'
import '@/modules/conta/crm/clientes/ficha/obligaciones.css'

const TONO_ESTADO: Record<EstadoCelda, 'gris' | 'azul' | 'verde' | 'rojo'> = { pendiente: 'gris', en_curso: 'azul', presentada: 'verde', fuera_de_plazo: 'rojo', no_aplica: 'gris' }

function PanelCelda({ c, hoy, ocupado, error, hecho, alCerrar, alPasar }: {
  c: Celda; hoy: string; ocupado: boolean; error: string | null; hecho: string | null
  alCerrar: () => void; alPasar: (p: PasoCiclo, presentadaEl: string, motivo: string) => void
}) {
  const f = c.fila
  const [elegido, setElegido] = useState<PasoCiclo | null>(null)
  const [dia, setDia] = useState(hoy)
  const [nota, setNota] = useState('')
  const [falta, setFalta] = useState<string | null>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [alCerrar])
  const pasos = f ? pasosDesde(f.estado) : []
  const titulo = `${nombreModelo(c.modelo)} · ${etiquetaPeriodo(c.cadencia, c.periodo, c.ejercicio)}`
  const confirmar = () => {
    if (!elegido) return
    const m = faltaAlgo(elegido, dia, nota, hoy)
    setFalta(m)
    if (!m) alPasar(elegido, dia, nota)
  }
  return (
    <>
      <div className="ftr-velo" onClick={alCerrar} aria-hidden />
      <aside className="ftr-panel" role="dialog" aria-label={`Obligación ${titulo}`}>
        <header className="ftr-panel-cab">
          <div><h3>{titulo}</h3><Chip tono={TONO_ESTADO[c.estado]}>{ETIQUETA_CELDA[c.estado]}</Chip></div>
          <button className="eq-boton ftr-panel-cerrar" aria-label="Cerrar el panel" onClick={alCerrar}><X size={16} aria-hidden /></button>
        </header>
        <div className="ftr-panel-cuerpo">
          {!f ? <p className="ftr-nota">Este modelo no contaba este periodo: se apuntó después. No hay nada que presentar.</p> : (
            <>
              <dl className="ftr-datos">
                <dt>Plazo</dt><dd>{lineaPlazo(f)}{c.dias != null && <> · {cuandoVence(c.dias)}</>}</dd>
                <dt>De dónde sale</dt><dd title={f.fuente ?? undefined}>{origenPlazo(f)}</dd>
                <dt>Periodicidad</dt><dd>{CADENCIA[c.cadencia]}</dd>
                {f.hecho_por_nombre && <><dt>Último cambio</dt><dd>{ETIQUETA_ESTADO[f.estado]} por {f.hecho_por_nombre}</dd></>}
                {f.motivo && <><dt>Nota</dt><dd>{f.motivo}</dd></>}
              </dl>
              {hecho && <div className="fob-ok" role="status">{hecho}</div>}
              {!elegido ? (
                <div className="fob-pasos" role="group" aria-label="Qué hacer con este periodo">
                  {pasos.map((p) => (
                    <button key={p.a + p.texto} className={`eq-boton ${p.principal ? "eq-boton-accion" : ""}`} disabled={ocupado}
                      onClick={() => { if (p.pideFecha || p.pideMotivo) { setElegido(p); setFalta(null) } else alPasar(p, dia, nota) }}>{p.texto}</button>
                  ))}
                </div>
              ) : (
                <div className="fob-form">
                  {elegido.pideFecha && <label>Día de presentación<input type="date" value={dia} max={hoy} onChange={(e) => setDia(e.target.value)} /></label>}
                  <label>{elegido.pideMotivo ? 'Motivo' : 'Justificante o nota (opcional)'}
                    <textarea rows={2} value={nota} placeholder={elegido.pideMotivo ? 'Por qué no procede' : 'Nº de justificante, CSV…'} onChange={(e) => setNota(e.target.value)} /></label>
                  {(falta || error) && <div className="fob-error" role="alert">{falta ?? error}</div>}
                  <div className="fob-pasos">
                    <button className="eq-boton eq-boton-accion" disabled={ocupado} onClick={confirmar}>{ocupado ? 'Apuntando…' : `Confirmar: ${elegido.texto.toLowerCase()}`}</button>
                    <button className="eq-boton" disabled={ocupado} onClick={() => setElegido(null)}>Atrás</button>
                  </div>
                </div>
              )}
              {!elegido && error && <div className="fob-error" role="alert">{error}</div>}
            </>
          )}
        </div>
      </aside>
    </>
  )
}

export default function SeccionObligaciones({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const avisar = useAviso()
  const hoy = hoyMadrid(ctx.ahora)
  const anioHoy = Number(hoy.slice(0, 4))
  const [ejercicio, setEjercicio] = useState(anioHoy)
  const [abierta, setAbierta] = useState<{ modeloId: string; periodo: string } | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  const modelosQ = useQuery({ queryKey: ['crm', cuenta, 'obligaciones', partyId, 'modelos'], staleTime: 300_000, queryFn: () => leerModelosCliente(cuenta, partyId) })
  const vivos = useMemo(() => (modelosQ.data ?? []).filter((m) => !m.valid_to), [modelosQ.data])
  const claveEj = ['crm', cuenta, 'obligaciones', partyId, 'ejercicio', ejercicio]
  const ejQ = useQuery({ queryKey: claveEj, enabled: vivos.length > 0, staleTime: 60_000, queryFn: () => leerEjercicio(cuenta, partyId, ejercicio) })
  const rejilla = useMemo(() => armarRejilla(vivos, ejQ.data ?? [], ejercicio, hoy), [vivos, ejQ.data, ejercicio, hoy])
  const atrasadas = useMemo(() => vencidas(rejilla), [rejilla])
  const n = useMemo(() => contarCeldas(rejilla), [rejilla])
  const celda = abierta ? rejilla.find((r) => r.modeloId === abierta.modeloId)?.celdas.find((c) => c.periodo === abierta.periodo) ?? null : null

  const marcar = useMutation({
    mutationFn: (a: { c: Celda; p: PasoCiclo; presentadaEl: string; motivo: string }) => marcarObligacion({
      cuenta, partyId, modelo: a.c.modelo, ejercicio: a.c.ejercicio, periodo: a.c.periodo, estado: a.p.a,
      motivo: a.motivo.trim() || null, presentadaEl: a.presentadaEl || null,
    }),
    onSuccess: async (_r, a) => {
      const frase = confirmacion(a.c, a.p.a, a.presentadaEl)
      setHecho(frase); avisar(frase)
      await ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'obligaciones', partyId] })
    },
  })

  if (modelosQ.isLoading) return <Tarjeta titulo="Calendario fiscal"><Esqueleto filas={3} /></Tarjeta>
  if (modelosQ.isError) return <Tarjeta titulo="Calendario fiscal"><div className="ftr-aviso" role="alert">No se han podido leer sus modelos: {(modelosQ.error as Error).message}</div></Tarjeta>
  if (!vivos.length) {
    return (
      <Tarjeta titulo="Calendario fiscal" sub="Contabilidad general · trimestral">
        <VacioConAccion texto="No hay modelos apuntados. Cuando se apunten los modelos que presenta, aquí sale su calendario con el estado de cada periodo." />
      </Tarjeta>
    )
  }
  const abrir = (c: Celda) => { setHecho(null); marcar.reset(); setAbierta({ modeloId: c.modeloId, periodo: c.periodo }) }
  return (
    <Tarjeta titulo="Calendario fiscal" sub={`Presenta ${[...new Set(vivos.map((m) => m.form_code))].sort().join(', ')}`} sinCuerpo
      pie={(
        <div className="fob-leyenda" aria-label="Leyenda">
          <span className="l-pendiente">Pendiente</span><span className="l-curso">En curso</span><span className="l-hecha">Presentada</span>
          <span className="l-fuera">Fuera de plazo</span><span className="l-noaplica">No aplica</span>
          <span>Fechas en hora de Madrid; si el último día es sábado, domingo o fiesta nacional, pasa al siguiente hábil.</span>
        </div>
      )}>
      <div className="fob-barra">
        <div className="fob-anio" role="tablist" aria-label="Ejercicio">
          {[anioHoy - 1, anioHoy, anioHoy + 1].map((a) => (
            <button key={a} role="tab" aria-selected={ejercicio === a} onClick={() => setEjercicio(a)}>{a}</button>
          ))}
        </div>
        <div className="fob-resumen" aria-label="Resumen del ejercicio">
          {n.fuera_de_plazo > 0 && <Chip tono="rojo">{n.fuera_de_plazo} fuera de plazo</Chip>}
          <Chip tono="azul">{n.en_curso} en curso</Chip><Chip tono="gris">{n.pendiente} pendientes</Chip><Chip tono="verde">{n.presentada} presentadas</Chip>
        </div>
      </div>
      {ejQ.isLoading ? <div style={{ padding: 14 }}><Esqueleto filas={3} /></div>
        : ejQ.isError ? <div className="ftr-aviso" role="alert">No se han podido leer los plazos: {(ejQ.error as Error).message}</div>
          : (
            <>
              {atrasadas.length > 0 && (
                <div className="fob-vencido" role="region" aria-label="Fuera de plazo">
                  <h4>Fuera de plazo · {atrasadas.length}</h4>
                  <ul>
                    {atrasadas.map((c) => (
                      <li key={`${c.modeloId}-${c.periodo}`}>
                        <button onClick={() => abrir(c)}>{c.modelo} {etiquetaPeriodo(c.cadencia, c.periodo, c.ejercicio)} · venció {c.fila?.presentacion ? diaLargo(c.fila.presentacion).replace(/ \d{4}$/, '') : ''}</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="fob-rejilla" role="list" aria-label={`Calendario fiscal ${ejercicio}`}>
                {rejilla.map((r) => (
                  <div className="fob-modelo" role="listitem" key={r.modeloId} data-modelo={r.modelo}>
                    <h4>{nombreModelo(r.modelo)}<small>{CADENCIA[r.cadencia]}{r.vencidas ? ` · ${r.vencidas} fuera de plazo` : ''}</small></h4>
                    <div className="fob-celdas">
                      {r.celdas.map((c) => (
                        <button key={c.periodo} className="fob-celda" data-estado={c.estado} data-periodo={c.periodo}
                          aria-label={`${nombreModelo(c.modelo)} ${etiquetaPeriodo(c.cadencia, c.periodo, c.ejercicio)}: ${ETIQUETA_CELDA[c.estado]}, ${plazoCorto(c)}`}
                          onClick={() => abrir(c)}>
                          <b>{etiquetaCorta(c.cadencia, c.periodo)}</b>
                          <i>{ETIQUETA_CELDA[c.estado]}</i>
                          <span>{plazoCorto(c)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
      {celda && (
        <PanelCelda c={celda} hoy={hoy} ocupado={marcar.isPending} error={marcar.isError ? (marcar.error as Error).message : null} hecho={hecho}
          alCerrar={() => { setAbierta(null); setHecho(null); marcar.reset() }}
          alPasar={(p, presentadaEl, motivo) => marcar.mutate({ c: celda, p, presentadaEl, motivo })} />
      )}
    </Tarjeta>
  )
}
