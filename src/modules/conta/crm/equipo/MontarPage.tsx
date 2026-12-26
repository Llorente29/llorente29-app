// src/modules/conta/crm/equipo/MontarPage.tsx
//
// CRMORG5 · «Montar el organigrama» (crm/equipo/empezar): tres pasos, sin Bitrix24 por defecto. Un solo concepto en
// pantalla, «Área». Lo que propone sale del núcleo puro (montar.ts); el botón final llama a conta_crm_montar, que lo
// monta todo en una transacción y se puede deshacer. Se abre desde Equipo › Organigrama («Montar el organigrama») y
// desde Ctrl K. Los departamentos y su «Corresponde a» quedan en Organigrama › Ajustes avanzados.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Crown, Plus, Undo2, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { deshacerMontaje, leerMontar, montarOrganigrama } from '@/modules/conta/crm/equipo/api'
import { leerPersonas } from '@/modules/conta/crm/reparto/api'
import { repetidos } from '@/modules/conta/crm/equipo/repetidos'
import PasoRepetidos from '@/modules/conta/crm/equipo/PasoRepetidos'
import {
  AREAS_ASESORIA, alternarArea, alternarJefe, alternarPersonaArea, capacidadDe, capacidadSugerida, gentePorArea, jefeDe,
  nombreArea, planDe, ponerAreaBitrix, ponerCapacidad, proponer, resumenBorrador,
  type Borrador, type DatosMontar, type ResultadoMontar,
} from '@/modules/conta/crm/equipo/montar'
import { esArea, type Area } from '@/modules/conta/crm/equipo/organigrama'
import { iniciales } from '@/modules/conta/crm/equipo/modelo'
import './organigrama.css'
import './montar.css'

type Paso = 0 | 1 | 2 | 3
const PASOS: { n: Paso; titulo: string }[] = [
  { n: 0, titulo: 'Repetidos' },
  { n: 1, titulo: 'Tus áreas' },
  { n: 2, titulo: 'Quién está en cada área' },
  { n: 3, titulo: 'Capacidad' },
]

export default function MontarPage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'montar'], enabled: !!cuenta, queryFn: () => leerMontar(cuenta!), staleTime: 0 })
  // Lo elegido a mano; mientras no se toca nada, lo propuesto (proponer, del núcleo puro).
  const [mio, setB] = useState<Borrador | null>(null)
  // CRMORG5 B · Lo de Reparto y usuarios (los usuarios repetidos y los de Bitrix24 sin usuario), para el paso «Repetidos».
  const qr = useQuery({ queryKey: ['crm', cuenta, 'reparto-personas'], enabled: !!cuenta, queryFn: () => leerPersonas(cuenta!), staleTime: 0 })
  const [pasoElegido, setPaso] = useState<Paso | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<ResultadoMontar | null>(null)
  const [deshecho, setDeshecho] = useState<string | null>(null)

  const d = q.data
  const propuesto = useMemo(() => (d ? proponer(d) : null), [d])
  const b = mio ?? propuesto
  const repes = useMemo(() => (qr.data && d ? repetidos(qr.data, d.personas, yo) : []), [qr.data, d, yo])
  // El paso extra solo sale si hay repetidos al abrir (y se queda mientras se unen, para leer lo hecho).
  const [conRepetidos, setConRepetidos] = useState<boolean | null>(null)
  if (conRepetidos === null && qr.data && d) setConRepetidos(repes.length > 0)
  const paso: Paso = pasoElegido ?? (conRepetidos ? 0 : 1)
  const pasos = PASOS.filter((p) => p.n > 0 || conRepetidos)

  const montar = async () => {
    if (!cuenta || !d || !b) return
    setEnviando(true); setError(null)
    try {
      const r = await montarOrganigrama(cuenta, planDe(d, b))
      setHecho(r)
      void qc.invalidateQueries({ queryKey: ['crm', cuenta] })
    } catch (e) { setError((e as Error).message) } finally { setEnviando(false) }
  }
  const deshacer = async () => {
    if (!cuenta || !hecho?.id) return
    setEnviando(true); setError(null)
    try {
      const r = await deshacerMontaje(cuenta, hecho.id)
      setHecho(null); setDeshecho(r.frase); setB(null); setPaso(1)
      void qc.invalidateQueries({ queryKey: ['crm', cuenta] })
    } catch (e) { setError((e as Error).message) } finally { setEnviando(false) }
  }

  return (
    <MarcoCrm actual="equipo">
      <Cabecera titulo="Montar el organigrama"
        sub={conRepetidos
          ? 'Cuatro pasos: unir lo repetido, tus áreas, quién está en cada una y cuántos clientes puede llevar. Montar se puede deshacer; de lo unido, se separan las fichas sueltas.'
          : d?.con_bitrix ? 'Tres pasos, ya rellenos con lo que trae Bitrix24. Cambia lo que no esté bien y monta.' : 'Tres pasos: tus áreas, quién está en cada una y cuántos clientes puede llevar. Se puede deshacer.'}
        derecha={<Link className="eq-boton" to={`${rutaConta('crm/equipo')}?pestana=organigrama`}><X size={15} aria-hidden />Salir sin montar</Link>} />
      <div className="crm-cuerpo org mnt">
        {q.isError && <p className="eq-error" role="alert">No se ha podido leer el equipo: {(q.error as Error).message}</p>}
        {error && <p className="eq-error" role="alert">No se ha montado: {error}</p>}
        {deshecho && <p className="eq-hecho" role="status"><Undo2 size={16} aria-hidden /><span>{deshecho}</span></p>}
        {q.isLoading && <p className="mnt-cargando">Cargando el equipo…</p>}
        {hecho ? <Listo r={hecho} enviando={enviando} alDeshacer={deshacer} /> : d && b && (
          <>
            <ol className="mnt-pasos" aria-label="Pasos">
              {pasos.map((p) => (
                <li key={p.n} aria-current={paso === p.n ? 'step' : undefined} className={paso > p.n ? 'mnt-paso-hecho' : ''}>
                  <button type="button" onClick={() => setPaso(p.n)}><span className="mnt-num">{paso > p.n ? <Check size={13} aria-hidden /> : conRepetidos ? p.n + 1 : p.n}</span>{p.titulo}</button>
                </li>
              ))}
            </ol>
            {paso === 0 && cuenta && <PasoRepetidos cuenta={cuenta} lista={repes} alCambiar={() => { setB(null); void qc.invalidateQueries({ queryKey: ['crm', cuenta] }) }} />}
            {paso === 1 && <PasoAreas d={d} b={b} setB={setB} />}
            {paso === 2 && <PasoGente d={d} b={b} setB={setB} />}
            {paso === 3 && <PasoCapacidad d={d} b={b} setB={setB} />}
            <Pie d={d} b={b} paso={paso} setPaso={setPaso} conRepetidos={!!conRepetidos} enviando={enviando} alMontar={montar} />
          </>
        )}
      </div>
    </MarcoCrm>
  )
}

// ── Paso 1 · Tus áreas ───────────────────────────────────────────────────────────────────────────────────────────

function PasoAreas({ d, b, setB }: { d: DatosMontar; b: Borrador; setB: (b: Borrador) => void }) {
  const fuera = AREAS_ASESORIA.filter((a) => !b.areas.includes(a))
  return (
    <section className="mnt-seccion" aria-labelledby="mnt-t1">
      <h2 id="mnt-t1">Tus áreas</h2>
      <p className="mnt-ayuda">Las de una asesoría, ya marcadas. Pulsa una para quitarla; las quitadas se vuelven a añadir abajo.</p>
      <div className="mnt-areas">
        {b.areas.map((a) => (
          <button key={a} type="button" className={`mnt-area org-a-${a}`} aria-pressed onClick={() => setB(alternarArea(b, a))}>
            <Check size={15} aria-hidden />{nombreArea(a)}<X size={14} className="mnt-quitar" aria-label={`Quitar ${nombreArea(a)}`} />
          </button>
        ))}
      </div>
      {fuera.length > 0 && (
        <div className="mnt-areas mnt-areas-fuera">
          {fuera.map((a) => (
            <button key={a} type="button" className="mnt-area mnt-area-fuera" aria-pressed={false} onClick={() => setB(alternarArea(b, a))}>
              <Plus size={15} aria-hidden />Añadir {nombreArea(a)}
            </button>
          ))}
        </div>
      )}
      {d.con_bitrix && d.bitrix.length > 0 && (
        <>
          <h3>Tus departamentos de Bitrix24</h3>
          <p className="mnt-ayuda">Cada uno, al área que le toca por su nombre. Cambia el que no esté bien; «Fuera» lo deja sin área.</p>
          <ul className="mnt-bitrix">
            {d.bitrix.map((x) => (
              <li key={x.bitrix_id}>
                <span><b>{x.nombre}</b><small>{x.gente === 1 ? '1 persona' : `${x.gente} personas`}</small></span>
                <select aria-label={`Área de ${x.nombre}`} value={b.bitrix[x.bitrix_id] ?? ''}
                  onChange={(e) => setB(ponerAreaBitrix(b, x.bitrix_id, esArea(e.target.value) ? e.target.value : null))}>
                  <option value="">Fuera</option>
                  {b.areas.map((a) => <option key={a} value={a}>{nombreArea(a)}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// ── Paso 2 · Quién está en cada área ─────────────────────────────────────────────────────────────────────────────

function PasoGente({ d, b, setB }: { d: DatosMontar; b: Borrador; setB: (b: Borrador) => void }) {
  const r = resumenBorrador(d, b)
  if (d.personas.length === 0) return <p className="mnt-ayuda">Aún no hay nadie en el equipo. Da de alta a tu gente en Equipo › Personas y vuelve.</p>
  return (
    <section className="mnt-seccion" aria-labelledby="mnt-t2">
      <h2 id="mnt-t2">Quién está en cada área</h2>
      <p className="mnt-ayuda">Pulsa el área (o las áreas) de cada persona, y la corona <Crown size={13} aria-label="corona" /> de quien la dirige: un jefe por área.</p>
      <p className="mnt-cuenta" role="status">{r.colocadas} de {d.personas.length} {d.personas.length === 1 ? 'persona colocada' : 'personas colocadas'}
        {r.sinJefe.length > 0 && <> · sin jefe: {r.sinJefe.map(nombreArea).join(', ')}</>}</p>
      <ul className="mnt-tarjetas">
        {d.personas.map((p) => {
          const g = b.gente[p.clave] ?? { areas: [], jefe_de: [] }
          const nombre = p.nombre ?? 'Sin nombre'
          return (
            <li key={p.clave} className={`mnt-tarjeta${g.areas.length ? '' : ' mnt-tarjeta-sin'}`} aria-label={nombre}>
              <div className="mnt-quien">
                <span className={`org-av${g.areas[0] ? ` org-a-${g.areas[0]}` : ''}`} aria-hidden>{iniciales(p.nombre)}<span className={`org-u${p.con_acceso ? ' org-u-si' : ''}`} /></span>
                <span><b>{nombre}</b><small>{p.cargo ?? (p.con_acceso ? 'Con usuario de Sumied' : 'Sin usuario de Sumied')}</small></span>
              </div>
              <div className="mnt-chips">
                {b.areas.map((a) => {
                  const esta = g.areas.includes(a); const jefe = g.jefe_de.includes(a)
                  return (
                    <span key={a} className={`mnt-chip org-a-${a}${esta ? ' mnt-chip-si' : ''}`}>
                      <button type="button" aria-pressed={esta} onClick={() => setB(alternarPersonaArea(b, p.clave, a))}>{nombreArea(a)}</button>
                      {esta && (
                        <button type="button" className={`mnt-corona${jefe ? ' mnt-corona-si' : ''}`} aria-pressed={jefe}
                          aria-label={`${nombre}, jefe de ${nombreArea(a)}`} title={jefe ? `Dirige ${nombreArea(a)}` : `Hacer jefe de ${nombreArea(a)}`}
                          onClick={() => setB(alternarJefe(b, p.clave, a))}><Crown size={13} aria-hidden /></button>
                      )}
                    </span>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Paso 3 · Capacidad ───────────────────────────────────────────────────────────────────────────────────────────

function PasoCapacidad({ d, b, setB }: { d: DatosMontar; b: Borrador; setB: (b: Borrador) => void }) {
  const porClave = useMemo(() => new Map(d.personas.map((p) => [p.clave, p])), [d.personas])
  return (
    <section className="mnt-seccion" aria-labelledby="mnt-t3">
      <h2 id="mnt-t3">Capacidad</h2>
      <p className="mnt-ayuda">Cuántos clientes puede llevar cada uno en su área. Ya va propuesta: {d.con_bitrix ? 'lo que llevaba en Bitrix24' : 'los clientes del área repartidos entre su gente'} × 1,15, a la decena. Déjala o cámbiala.</p>
      {b.areas.map((a: Area) => {
        const gente = gentePorArea(b, a)
        const jefe = jefeDe(b, a)
        return (
          <div key={a} className={`mnt-cap org-a-${a}`}>
            <h3><span className="mnt-punto" aria-hidden />{nombreArea(a)}<small>{d.clientes_por_area[a] ?? 0} clientes · {gente.length === 1 ? '1 persona' : `${gente.length} personas`}</small></h3>
            {gente.length === 0 ? <p className="mnt-ayuda">Nadie en esta área. Vuelve al paso 2 o quítala en el 1.</p> : (
              <ul>
                {gente.map((k) => {
                  const p = porClave.get(k); const s = capacidadSugerida(d, b, k, a); const v = capacidadDe(d, b, k, a)
                  const nombre = p?.nombre ?? 'Sin nombre'
                  return (
                    <li key={k}>
                      <span className="mnt-cap-quien">{nombre}{jefe === k && <Crown size={13} aria-label="jefe" />}</span>
                      <label><span className="mnt-oculto">Capacidad de {nombre} en {nombreArea(a)}</span>
                        <input type="number" min={1} max={99999} inputMode="numeric" value={v ?? ''} placeholder="—"
                          aria-label={`Capacidad de ${nombre} en ${nombreArea(a)}`}
                          onChange={(e) => setB(ponerCapacidad(b, k, a, e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value)))))} />
                        clientes</label>
                      <small className="mnt-sug">{s.n != null ? `Sugerida ${s.n} (${s.como})` : s.como}</small>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}
    </section>
  )
}

// ── El pie: atrás, siguiente y montar ────────────────────────────────────────────────────────────────────────────

function Pie({ d, b, paso, setPaso, conRepetidos, enviando, alMontar }: { d: DatosMontar; b: Borrador; paso: Paso; setPaso: (p: Paso) => void; conRepetidos: boolean; enviando: boolean; alMontar: () => void }) {
  const r = resumenBorrador(d, b)
  const falta = b.areas.length === 0 ? 'Elige al menos un área.' : null
  return (
    <div className="mnt-pie">
      {paso > 0 && (paso > 1 || conRepetidos) && <button type="button" className="org-btn" onClick={() => setPaso((paso - 1) as Paso)}><ArrowLeft size={15} aria-hidden />Atrás</button>}
      {paso > 0 && <span className="mnt-pie-resumen">{falta ?? `${r.areas} ${r.areas === 1 ? 'área' : 'áreas'} · ${r.colocadas} ${r.colocadas === 1 ? 'persona colocada' : 'personas colocadas'}`}</span>}
      {paso < 3
        ? <button type="button" className="org-btn org-btn-pri" disabled={!!falta} onClick={() => setPaso((paso + 1) as Paso)}>Siguiente<ArrowRight size={15} aria-hidden /></button>
        : <button type="button" className="org-btn org-btn-pri" disabled={!!falta || enviando} onClick={alMontar}><Check size={15} aria-hidden />{enviando ? 'Montando…' : 'Montar el organigrama'}</button>}
    </div>
  )
}

function Listo({ r, enviando, alDeshacer }: { r: ResultadoMontar; enviando: boolean; alDeshacer: () => void }) {
  return (
    <section className="mnt-listo" role="status" aria-live="polite">
      <CheckCircle2 size={36} aria-hidden />
      <h2>{r.frase}</h2>
      <p className="mnt-ayuda">Ya sale en el organigrama, con su jefe en cada área. Lo fino (subequipos y los departamentos de Bitrix24) está en Organigrama › Ajustes avanzados.</p>
      <div className="mnt-pie">
        <button type="button" className="org-btn" disabled={enviando} onClick={alDeshacer}><Undo2 size={15} aria-hidden />Deshacer</button>
        <Link className="org-btn org-btn-pri" to={`${rutaConta('crm/equipo')}?pestana=organigrama`}>Ver el organigrama<ArrowRight size={15} aria-hidden /></Link>
      </div>
    </section>
  )
}
