// src/modules/conta/crm/informes/InformesPage.tsx
//
// CRM04 · La pantalla mínima de los informes del CRM, en /conta/crm/informes (encargo 3). Los 5 de serie en un solo
// tablero: embudo, origen, tiempo de respuesta, ingresos y carga de trabajo. Cada número se abre y enseña las fichas
// (o tareas) que lo forman, con los permisos de quien mira. Arriba dice cuándo se calcularon (cada 2 minutos) y un
// administrador puede recalcular en el momento: el botón dice cuántas fichas ha recalculado o por qué no (regla 8).
// Estilo de la maqueta aprobada (tarjetas blancas, tinta #172443, acción #1E63C9); no es aún la pantalla final.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { diaYHora } from '@/lib/fechas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useAtributos, useEmbudos, useObjetos } from '@/modules/conta/crm/useCrm'
import * as api from '@/modules/conta/crm/informes/api'
import { AlarmClock, BarChart3, Euro, MessageCircleReply, Sparkles, Trophy } from 'lucide-react'
import { Cabecera, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import {
  PERIODOS, dondeMasSePierden, duracion, euros, fechasDelPeriodo, haceCuanto, nombreDeClave, nombreDelMes, pasosConConversion,
  porcentaje, totalesPorMes, type Filtro, type Periodo,
} from '@/modules/conta/crm/informes/modelo'

const TINTA = 'var(--s-tinta)'
const GRIS = 'var(--s-apoyo)'
const ACCION = 'var(--s-accion)'
const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16, minWidth: 0, overflowX: 'auto' }
const th: CSSProperties = { textAlign: 'left', fontWeight: 500, color: GRIS, fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--s-borde-decorativo)' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--crm-suave-2)', fontSize: 13, color: TINTA }
const tdN: CSSProperties = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

type Abierto = { titulo: string; filtro: Filtro } | null

/** Un número que se abre: enseña las fichas que lo forman. */
function Numero({ n, onAbrir, children }: { n: number; onAbrir: () => void; children?: ReactNode }) {
  if (!n) return <span style={{ color: 'var(--crm-tenue)' }}>{children ?? 0}</span>
  return (
    <button type="button" onClick={onAbrir} title="Ver las fichas"
      style={{ background: 'none', border: 0, padding: 0, color: ACCION, cursor: 'pointer', font: 'inherit', textDecoration: 'underline dotted' }}>
      {children ?? n.toLocaleString('es-ES')}
    </button>
  )
}

function Tarjeta({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: ReactNode }) {
  return (
    <section style={caja}>
      <h2 style={{ fontSize: 15, margin: 0, color: TINTA }}>{titulo}</h2>
      <p style={{ fontSize: 12, color: GRIS, margin: '2px 0 12px' }}>{ayuda}</p>
      {children}
    </section>
  )
}

function Estado({ q }: { q: { isLoading: boolean; isError: boolean; error: unknown } }) {
  if (q.isLoading) return <p style={{ fontSize: 13, color: GRIS }}>Cargando…</p>
  if (q.isError) return <p role="alert" style={{ fontSize: 13, color: 'var(--crm-mal-tinta)' }}>{(q.error as Error).message}</p>
  return null
}

export default function InformesPage() {
  const { accountId: cuenta, esAdmin } = useCuentaConta()
  const qc = useQueryClient()
  const objetos = useObjetos(cuenta)
  const [objetoSel, setObjetoSel] = useState<string | null>(null)
  const objeto = objetos.data?.find((o) => o.id === objetoSel) ?? objetos.data?.[0] ?? null
  const embudos = useEmbudos(cuenta, objeto?.id ?? null)
  const [embudoSel, setEmbudoSel] = useState<string | null>(null)
  const embudo = embudos.data?.find((e) => e.id === embudoSel) ?? embudos.data?.[0] ?? null
  const atributos = useAtributos(cuenta, objeto?.id ?? null)
  const [periodo, setPeriodo] = useState<Periodo>('90d')
  const rango = useMemo(() => fechasDelPeriodo(periodo, new Date()), [periodo])
  const [abierto, setAbierto] = useState<Abierto>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [recalculando, setRecalculando] = useState(false)

  const c = cuenta ?? ''
  const o = objeto?.id ?? ''
  const e = embudo?.id ?? ''
  const k = ['crm', c, 'informes']
  const qEmbudo = useQuery({ queryKey: [...k, 'embudo', e, rango], queryFn: () => api.leerEmbudo(c, e, rango), enabled: !!c && !!e })
  const qOrigen = useQuery({ queryKey: [...k, 'origen', o, rango], queryFn: () => api.leerOrigen(c, o, rango), enabled: !!c && !!o })
  const qResp = useQuery({ queryKey: [...k, 'respuesta', rango], queryFn: () => api.leerRespuesta(c, rango), enabled: !!c })
  const qIngresos = useQuery({ queryKey: [...k, 'ingresos', o, rango], queryFn: () => api.leerIngresos(c, o, rango), enabled: !!c && !!o })
  const qCarga = useQuery({ queryKey: [...k, 'carga'], queryFn: () => api.leerCarga(c), enabled: !!c })

  const opciones = (clave: string) =>
    ((atributos.data?.find((a) => a.clave === clave)?.opciones as { opciones?: { clave: string; nombre: string }[] } | undefined)?.opciones) ?? []
  const nombres = { ...(qResp.data?.nombres ?? {}), ...(qCarga.data?.nombres ?? {}) }
  const persona = (id: string | null) => (id ? nombres[id] ?? 'Persona del despacho' : 'Sin responsable')
  const abrir = (titulo: string, filtro: Filtro) => setAbierto({ titulo, filtro: { ...filtro, desde: rango.desde, hasta: rango.hasta } })
  const abrirSinPeriodo = (titulo: string, filtro: Filtro) => setAbierto({ titulo, filtro })

  async function recalcularAhora() {
    if (!c) return
    setRecalculando(true)
    try {
      const n = await api.recalcular(c)
      await qc.invalidateQueries({ queryKey: k })
      setAviso({ ok: true, texto: `Recalculados los informes: ${n.toLocaleString('es-ES')} fichas.` })
    } catch (err) {
      setAviso({ ok: false, texto: err instanceof Error ? err.message : String(err) })
    } finally {
      setRecalculando(false)
    }
  }

  if (!cuenta) return <p style={{ padding: 24 }}>Cargando la cuenta…</p>
  if (objetos.isError) return <p role="alert" style={{ padding: 24, color: 'var(--crm-mal-tinta)' }}>{(objetos.error as Error).message}</p>
  if (objetos.data && objetos.data.length === 0) {
    return (
      <MarcoCrm actual="informes">
        <Cabecera titulo="Informes" />
        <div className="crm-cuerpo"><Vacio icono={BarChart3} titulo="Aún no hay Nexo en este despacho">Pon una plantilla en «Fichas y reglas» y vuelve aquí.</Vacio></div>
      </MarcoCrm>
    )
  }

  const pasos = pasosConConversion(qEmbudo.data?.pasos ?? [])
  const maxLlegaron = Math.max(1, ...pasos.map((p) => p.llegaron))
  const peor = dondeMasSePierden(qEmbudo.data?.pasos ?? [])
  const cobradoTotal = (qIngresos.data?.filas ?? []).reduce((s, f) => s + Number(f.cobrado), 0)
  const vencidas = (qCarga.data?.filas ?? []).reduce((s, f) => s + f.vencidas, 0)
  const sel: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 8, padding: '7px 10px', background: 'var(--s-superficie)', color: TINTA }

  return (
    <MarcoCrm actual="informes">
      <Cabecera titulo="Informes" sub={haceCuanto(qEmbudo.data?.calculado_at ?? qOrigen.data?.calculado_at ?? null, new Date())}
        derecha={(
          <>
          {objetos.data && objetos.data.length > 1 && (
            <select aria-label="Tipo de ficha" style={sel} value={objeto?.id ?? ''} onChange={(ev) => { setObjetoSel(ev.target.value); setEmbudoSel(null) }}>
              {objetos.data.map((x) => <option key={x.id} value={x.id}>{x.nombre_plural}</option>)}
            </select>
          )}
          {embudos.data && embudos.data.length > 1 && (
            <select aria-label="Embudo" style={sel} value={embudo?.id ?? ''} onChange={(ev) => setEmbudoSel(ev.target.value)}>
              {embudos.data.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          )}
          <select aria-label="Periodo" style={sel} value={periodo} onChange={(ev) => setPeriodo(ev.target.value as Periodo)}>
            {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          {esAdmin && (
            <button type="button" onClick={recalcularAhora} disabled={recalculando}
              style={{ ...sel, background: ACCION, color: '#fff', borderColor: ACCION, cursor: 'pointer' }}>
              {recalculando ? 'Recalculando…' : 'Recalcular ahora'}
            </button>
          )}
        </>
        )} />
    <div className="crm-cuerpo" style={{ color: TINTA, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      {aviso && (
        <div role="status" style={{ ...caja, padding: 10, borderColor: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)', color: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)' }}>
          {aviso.texto}
        </div>
      )}

      {/* Las cifras de arriba */}
      <div className="crm-totales">
        <Total icono={Sparkles} color="azul" etiqueta="Fichas nuevas"
          cifra={<Numero n={qEmbudo.data?.total ?? 0} onAbrir={() => abrir('Fichas nuevas', { informe: 'embudo', embudo_id: e, que: 'todas' })} />} />
        <Total icono={Trophy} color="verde" etiqueta="Ganadas"
          cifra={<Numero n={qEmbudo.data?.ganadas ?? 0} onAbrir={() => abrir('Ganadas', { informe: 'embudo', embudo_id: e, que: 'ganadas' })} />}
          sub={`${porcentaje(qEmbudo.data?.ganadas ?? 0, qEmbudo.data?.total ?? 0) ?? '—'} % de las nuevas`} />
        <Total icono={Euro} color="violeta" etiqueta="Cobrado" cifra={euros(cobradoTotal)} />
        <Total icono={MessageCircleReply} color="ambar" etiqueta="Respuesta (mediana)" cifra={duracion(qResp.data?.mediana_min ?? null)} />
        <Total icono={AlarmClock} color={vencidas ? 'rosa' : 'gris'} etiqueta="Tareas vencidas"
          cifra={<Numero n={vencidas} onAbrir={() => abrirSinPeriodo('Tareas vencidas', { informe: 'carga', que: 'vencidas' })} />} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 16 }}>
        <Tarjeta titulo={`Embudo${embudo ? ` · ${embudo.nombre}` : ''}`}
          ayuda={peor ? `Donde más se pierden: «${peor.nombre}» (${peor.perdidas_desde}).` : 'Cuántas fichas creadas en el periodo llegaron a cada paso.'}>
          <Estado q={qEmbudo} />
          {pasos.map((p) => (
            <div key={p.paso_id} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px, 130px) minmax(40px, 1fr) minmax(70px, 150px)', gap: 8, alignItems: 'center', marginBottom: 6, fontSize: 13 }}>
              <div style={{ color: TINTA }}>{p.nombre}</div>
              <div style={{ background: 'var(--crm-suave-2)', borderRadius: 4, height: 18 }}>
                <div style={{ width: `${(p.llegaron / maxLlegaron) * 100}%`, height: '100%', borderRadius: 4,
                  background: p.cierre === 'perdido' ? 'var(--crm-mal-tinta)' : p.cierre === 'ganado' ? 'var(--crm-bien)' : p.color ?? ACCION }} />
              </div>
              <div style={{ textAlign: 'right', color: GRIS }}>
                <Numero n={p.llegaron} onAbrir={() => abrir(`Llegaron a «${p.nombre}»`, { informe: 'embudo', embudo_id: e, paso_id: p.paso_id, que: 'llegaron' })} />
                {p.desdeAnterior != null && <span> · {p.desdeAnterior} %</span>}
                {p.perdidas_desde > 0 && <span> · <Numero n={p.perdidas_desde}
                  onAbrir={() => abrir(`Perdidas desde «${p.nombre}»`, { informe: 'embudo', embudo_id: e, paso_id: p.paso_id, que: 'perdidas_desde' })}>
                  {`−${p.perdidas_desde}`}</Numero></span>}
                {p.atascadas > 0 && <span> · <Numero n={p.atascadas}
                  onAbrir={() => abrir(`Atascadas en «${p.nombre}»`, { informe: 'embudo', embudo_id: e, paso_id: p.paso_id, que: 'atascadas' })}>
                  {`${p.atascadas} atasc.`}</Numero></span>}
              </div>
            </div>
          ))}
        </Tarjeta>

        <Tarjeta titulo="Origen" ayuda="Qué canal trae fichas y cuáles acaban pagando.">
          <Estado q={qOrigen} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Canal</th><th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={{ ...th, textAlign: 'right' }}>Ganadas</th>
              <th style={{ ...th, textAlign: 'right' }}>Conversión</th><th style={{ ...th, textAlign: 'right' }}>Cobrado</th></tr></thead>
            <tbody>
              {(qOrigen.data?.filas ?? []).map((f) => (
                <tr key={f.origen}>
                  <td style={td}>{nombreDeClave(f.origen, opciones('canal'))}</td>
                  <td style={tdN}><Numero n={f.fichas} onAbrir={() => abrir(`Origen: ${nombreDeClave(f.origen, opciones('canal'))}`, { informe: 'origen', origen: f.origen, objeto_id: o, que: 'fichas' })} /></td>
                  <td style={tdN}><Numero n={f.ganadas} onAbrir={() => abrir(`Ganadas de ${nombreDeClave(f.origen, opciones('canal'))}`, { informe: 'origen', origen: f.origen, objeto_id: o, que: 'ganadas' })} /></td>
                  <td style={tdN}>{porcentaje(f.ganadas, f.fichas) ?? '—'} %</td>
                  <td style={tdN}>{euros(f.cobrado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>

        <Tarjeta titulo="Tiempo de respuesta" ayuda="Desde que el cliente escribe hasta que le contesta una persona (las respuestas automáticas no cuentan).">
          <Estado q={qResp} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Persona</th><th style={{ ...th, textAlign: 'right' }}>Esperas</th><th style={{ ...th, textAlign: 'right' }}>Mediana</th>
              <th style={{ ...th, textAlign: 'right' }}>En 1 h</th><th style={{ ...th, textAlign: 'right' }}>Sin responder</th></tr></thead>
            <tbody>
              {(qResp.data?.personas ?? []).map((f) => (
                <tr key={f.persona ?? 'ninguna'}>
                  <td style={td}>{persona(f.persona)}</td>
                  <td style={tdN}><Numero n={f.esperas} onAbrir={() => abrir(`Esperas de ${persona(f.persona)}`, { informe: 'respuesta', persona: f.persona ?? 'ninguna', que: 'esperas' })} /></td>
                  <td style={tdN}>{duracion(f.mediana_min)}</td>
                  <td style={tdN}>{porcentaje(f.en_una_hora, f.esperas) ?? '—'} %</td>
                  <td style={tdN}><Numero n={f.sin_responder} onAbrir={() => abrir(`Sin responder de ${persona(f.persona)}`, { informe: 'respuesta', persona: f.persona ?? 'ninguna', que: 'sin_responder' })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {(qResp.data?.horas.length ?? 0) > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, 1fr)', gap: 2, marginTop: 12, alignItems: 'end', height: 60 }}
              aria-label="Mediana de respuesta por hora en que escribe el cliente">
              {Array.from({ length: 24 }, (_, h) => {
                const x = qResp.data?.horas.find((y) => y.hora === h)
                const max = Math.max(1, ...(qResp.data?.horas ?? []).map((y) => y.mediana_min ?? 0))
                return (
                  <button key={h} type="button" disabled={!x}
                    title={x ? `${h}:00 · ${x.esperas} esperas · mediana ${duracion(x.mediana_min)}` : `${h}:00 · sin mensajes`}
                    onClick={() => x && abrir(`Esperas a las ${h}:00`, { informe: 'respuesta', hora: h, que: 'esperas' })}
                    style={{ border: 0, padding: 0, cursor: x ? 'pointer' : 'default', borderRadius: 2,
                      height: x ? `${Math.max(8, ((x.mediana_min ?? 0) / max) * 100)}%` : 4,
                      background: x ? (x.sin_responder ? '#D97706' : ACCION) : 'var(--crm-suave-2)' }} />
                )
              })}
            </div>
          )}
          {(qResp.data?.horas.length ?? 0) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: GRIS }}><span>0 h</span><span>12 h</span><span>23 h</span></div>}
        </Tarjeta>

        <Tarjeta titulo="Ingresos" ayuda="Propuestas enviadas (con precio), cobradas y pendientes, por mes y servicio.">
          <Estado q={qIngresos} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Mes · servicio</th><th style={{ ...th, textAlign: 'right' }}>Enviadas</th><th style={{ ...th, textAlign: 'right' }}>Cobradas</th>
              <th style={{ ...th, textAlign: 'right' }}>Pendientes</th></tr></thead>
            <tbody>
              {totalesPorMes(qIngresos.data?.filas ?? []).map((m) => [
                <tr key={m.mes} style={{ background: 'var(--s-suave)' }}>
                  <td style={{ ...td, fontWeight: 600 }}>{nombreDelMes(m.mes)}</td>
                  <td style={tdN}>{m.enviadas} · {euros(m.enviado)}</td>
                  <td style={tdN}>{m.cobradas} · {euros(m.cobrado)}</td>
                  <td style={tdN}>{m.pendientes} · {euros(m.pendiente)}</td>
                </tr>,
                ...(qIngresos.data?.filas ?? []).filter((f) => f.mes === m.mes).map((f) => {
                  const nom = nombreDeClave(f.servicio, opciones('servicio'))
                  const base = { informe: 'ingresos', mes: f.mes, servicio: f.servicio ?? '', objeto_id: o }
                  return (
                    <tr key={`${f.mes}-${f.servicio ?? ''}`}>
                      <td style={{ ...td, paddingLeft: 20 }}>{nom}</td>
                      <td style={tdN}><Numero n={f.enviadas} onAbrir={() => abrirSinPeriodo(`${nom} · enviadas en ${nombreDelMes(f.mes)}`, { ...base, que: 'enviadas' })} /> · {euros(f.enviado)}</td>
                      <td style={tdN}><Numero n={f.cobradas} onAbrir={() => abrirSinPeriodo(`${nom} · cobradas en ${nombreDelMes(f.mes)}`, { ...base, que: 'cobradas' })} /> · {euros(f.cobrado)}</td>
                      <td style={tdN}><Numero n={f.pendientes} onAbrir={() => abrirSinPeriodo(`${nom} · pendientes de ${nombreDelMes(f.mes)}`, { ...base, que: 'pendientes' })} /> · {euros(f.pendiente)}</td>
                    </tr>
                  )
                }),
              ])}
            </tbody>
          </table>
        </Tarjeta>

        <Tarjeta titulo="Carga de trabajo" ayuda="Ahora mismo: tareas abiertas y vencidas, y fichas abiertas y atascadas (más días en su paso de los que dice el paso).">
          <Estado q={qCarga} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Persona</th><th style={{ ...th, textAlign: 'right' }}>Tareas</th><th style={{ ...th, textAlign: 'right' }}>Vencidas</th>
              <th style={{ ...th, textAlign: 'right' }}>Para hoy</th><th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={{ ...th, textAlign: 'right' }}>Atascadas</th></tr></thead>
            <tbody>
              {(qCarga.data?.filas ?? []).map((f) => {
                const p = f.persona ?? 'ninguna'
                const nom = persona(f.persona)
                return (
                  <tr key={p}>
                    <td style={td}>{nom}</td>
                    <td style={tdN}><Numero n={f.tareas} onAbrir={() => abrirSinPeriodo(`Tareas de ${nom}`, { informe: 'carga', persona: p, que: 'tareas' })} /></td>
                    <td style={{ ...tdN, color: f.vencidas ? 'var(--crm-mal-tinta)' : undefined }}><Numero n={f.vencidas} onAbrir={() => abrirSinPeriodo(`Vencidas de ${nom}`, { informe: 'carga', persona: p, que: 'vencidas' })} /></td>
                    <td style={tdN}><Numero n={f.hoy} onAbrir={() => abrirSinPeriodo(`Para hoy de ${nom}`, { informe: 'carga', persona: p, que: 'hoy' })} /></td>
                    <td style={tdN}><Numero n={f.fichas} onAbrir={() => abrirSinPeriodo(`Fichas abiertas de ${nom}`, { informe: 'carga', persona: p, que: 'fichas' })} /></td>
                    <td style={tdN}><Numero n={f.atascadas} onAbrir={() => abrirSinPeriodo(`Atascadas de ${nom}`, { informe: 'carga', persona: p, que: 'atascadas' })} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Tarjeta>
      </div>

      {abierto && <Panel cuenta={c} abierto={abierto} persona={persona} cerrar={() => setAbierto(null)} />}
    </div>
    </MarcoCrm>
  )
}

/** El panel lateral con las fichas (o tareas) de un número. Si hay más de las que caben, lo dice. */
function Panel({ cuenta, abierto, persona, cerrar }: {
  cuenta: string; abierto: NonNullable<Abierto>; persona: (id: string | null) => string; cerrar: () => void
}) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'informes', 'detalle', abierto.filtro], queryFn: () => api.leerDetalle(cuenta, abierto.filtro) })
  const d = q.data
  return (
    <aside role="dialog" aria-modal="true" aria-label={abierto.titulo}
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(480px, 100vw)', background: 'var(--s-superficie)', borderLeft: '1px solid var(--s-borde-decorativo)',
        boxShadow: '-8px 0 24px rgba(23,36,67,0.08)', padding: 20, overflowY: 'auto', zIndex: 50 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h2 style={{ fontSize: 16, margin: 0, color: TINTA }}>{abierto.titulo}</h2>
        <button type="button" onClick={cerrar} style={{ border: '1px solid var(--s-borde-decorativo)', borderRadius: 6, background: 'var(--s-superficie)', padding: '4px 10px', cursor: 'pointer' }}>Cerrar</button>
      </div>
      <Estado q={q} />
      {d?.tipo === 'fichas' && (
        <>
          <p style={{ fontSize: 12, color: GRIS }}>
            {d.total === d.filas.length ? `${d.total} fichas.` : `${d.total} fichas; aquí, las ${d.filas.length} con actividad más reciente.`}
          </p>
          {d.filas.map((f) => (
            <div key={f.id} style={{ borderBottom: '1px solid var(--crm-suave-2)', padding: '8px 0', fontSize: 13 }}>
              <div style={{ color: TINTA, fontWeight: 500 }}>{f.titulo}</div>
              <div style={{ color: GRIS, fontSize: 12 }}>
                {[f.paso, persona(f.responsable_id), f.importe != null ? euros(Number(f.importe)) : null, `últ. actividad ${diaYHora(f.ultima_actividad_at)}`]
                  .filter(Boolean).join(' · ')}
              </div>
            </div>
          ))}
        </>
      )}
      {d?.tipo === 'tareas' && (
        <>
          <p style={{ fontSize: 12, color: GRIS }}>{d.filas.length} tareas.</p>
          {d.filas.map((t) => (
            <div key={t.id} style={{ borderBottom: '1px solid var(--crm-suave-2)', padding: '8px 0', fontSize: 13 }}>
              <div style={{ color: TINTA, fontWeight: 500 }}>{t.titulo}</div>
              <div style={{ color: GRIS, fontSize: 12 }}>
                {[t.ficha, persona(t.responsable_id), t.vence_at ? `vence ${diaYHora(t.vence_at)}` : 'sin fecha'].filter(Boolean).join(' · ')}
              </div>
            </div>
          ))}
        </>
      )}
    </aside>
  )
}
