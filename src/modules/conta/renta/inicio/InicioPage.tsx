// src/modules/conta/renta/inicio/InicioPage.tsx
//
// REN5 · El inicio de Renta (/conta/renta): antes de ponerse, cuánto queda de campaña, por dónde van las rentas, qué toca ahora, quién lleva
// qué y qué ha salido. Cada cifra lleva a la mesa con eso ya elegido. Solo lee: abrir, mover y repartir se hace en la mesa.
import { useCallback, useMemo } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Calculator, CheckCircle2, CircleAlert, ClipboardList, FileCheck2, FolderPlus, Hourglass, Inbox, PencilLine, Plus, UserPlus, type LucideIcon } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import * as api from '@/modules/conta/renta/mesa/api'
import { diaMes } from '@/modules/conta/lib/formato'
import { ejerciciosParaElegir, hoyEnMadrid, leerEjercicio } from '@/modules/conta/renta/mesa/modelo'
import { tonoDelPaso } from '@/modules/conta/renta/mesa/pasos'
import SoloQuienLlevaRenta from '@/modules/conta/renta/mesa/SoloQuienLlevaRenta'
import { claveRenta, useMesa } from '@/modules/conta/renta/mesa/useMesa'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import { PRIMER_EJERCICIO } from '@/modules/conta/renta/prerenta/modelo'
import { campania, loPresentado, loQueToca, porCiento, reparto, type ClaveToca } from './modelo'
import './inicio.css'

const ICONO: Readonly<Record<ClaveToca, LucideIcon>> = {
  tareas: ClipboardList, paradas: CircleAlert, presentar: FileCheck2, repartir: UserPlus, aprobar: Hourglass, preparar: PencilLine, por_pedir: Inbox, abrir: FolderPlus,
}

export default function InicioPage() {
  const { accountId: cuenta, userId: yo, userName } = useCuentaConta()
  const [params] = useSearchParams()
  // Los avisos y las tareas de antes traen la ficha a esta dirección: su sitio es la mesa.
  if (params.has('ficha')) return <Navigate to={`${rutaConta('renta/declaraciones')}?${params}`} replace />
  return (
    <MarcoRenta actual="inicio">
      {cuenta ? <SoloQuienLlevaRenta key={cuenta} cuenta={cuenta}><Inicio cuenta={cuenta} yo={yo ?? null} nombre={userName} /></SoloQuienLlevaRenta> : <p className="mesa-aparte">Cargando la cuenta…</p>}
    </MarcoRenta>
  )
}

function Inicio({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string | null }) {
  const [params, setParams] = useSearchParams()
  const ahora = useMemo(() => new Date(), [])
  const ejercicio = leerEjercicio(params.get('ano'), ahora)
  const M = useMesa(cuenta, ejercicio, true)
  // Si no se puede leer a quién le falta, el inicio sigue con lo demás y lo dice.
  const candidatosQ = useQuery({ queryKey: [...claveRenta(cuenta), 'inicio-candidatos', ejercicio], queryFn: () => api.leerCandidatos(cuenta, ejercicio), staleTime: 60_000 })
  const mesa = useCallback((ver: Record<string, string> = {}) => `${rutaConta('renta/declaraciones')}?${new URLSearchParams({ ano: String(ejercicio), ...ver })}`, [ejercicio])
  const nombreDe = (u: string | null) => (!u ? 'Sin responsable' : u === yo ? 'Tú' : M.personas.find((p) => p.user_id === u)?.nombre ?? 'Otra persona')

  const c = campania(ejercicio, hoyEnMadrid(ahora))
  const toca = useMemo(() => loQueToca(M.cols, candidatosQ.data ?? []), [M.cols, candidatosQ.data])
  const cargas = useMemo(() => reparto(M.cols), [M.cols])
  const p = useMemo(() => loPresentado(M.rentas), [M.rentas])
  const enElCamino = M.cols.filter((x) => x.paso.cierre !== 'perdido')
  const total = enElCamino.reduce((s, x) => s + x.tarjetas.length, 0)
  const noSeHacen = M.rentas.length - total
  const mayor = Math.max(1, ...cargas.map((x) => x.vivas))
  const listo = !M.cargando && !M.error
  const saludo = nombre?.trim().split(/\s+/)[0]

  return (
    <div className="rin">
      <section className="rin-cabeza" aria-label="La campaña">
        <div className="rin-hola">
          <p>{saludo ? `Hola, ${saludo}` : 'Hola'}</p>
          <h1>Renta de {ejercicio}</h1>
          <p>{!listo ? 'Leyendo las rentas…' : !total ? 'Aún no hay ninguna renta abierta. Se empieza por elegir a quién se le hace.'
            : c.momento === 'antes' ? `Buen momento para dejar pedidos los papeles: ${M.cifras.vivas === 1 ? 'hay 1 renta' : `hay ${M.cifras.vivas.toLocaleString('es-ES')} rentas`} por presentar.`
              : M.cifras.vivas ? `${M.cifras.vivas === 1 ? 'Queda 1 renta' : `Quedan ${M.cifras.vivas.toLocaleString('es-ES')} rentas`} por presentar.` : 'Están todas presentadas.'}</p>
          <div className="rin-botones">
            <Link className="rin-boton" data-principal="true" to={total ? mesa() : mesa({ abrir: '1' })}>{total ? <>Ir a las declaraciones<ArrowRight size={16} aria-hidden /></> : <><Plus size={16} aria-hidden />Abrir las primeras</>}</Link>
            {total > 0 && <Link className="rin-boton" to={mesa({ abrir: '1' })}><Plus size={16} aria-hidden />Abrir rentas</Link>}
            {ejercicio >= PRIMER_EJERCICIO && <Link className="rin-boton" to={mesa({ preparar: '1' })}><Calculator size={16} aria-hidden />Preparar pre-rentas</Link>}
          </div>
        </div>
        <div className="rin-plazo">
          <label><span className="renta-solo-lector">Ejercicio</span>
            <select value={ejercicio} onChange={(e) => setParams({ ano: e.target.value }, { replace: true })}>
              {ejerciciosParaElegir([...M.ejercicios.map((x) => x.ejercicio), ejercicio], ahora).map((e) => <option key={e} value={e}>Ejercicio {e}</option>)}
            </select>
          </label>
          <p>{c.cifra && <b>{c.cifra}</b>}<span>{c.frase}</span></p>
          {c.hitos.length > 0 && <dl>{c.hitos.map((h) => <div key={h.nombre} data-pasado={h.pasado}><dt>{h.nombre}</dt><dd>{diaMes(h.dia)}</dd></div>)}</dl>}
        </div>
      </section>

      {M.error && <div className="tar-aviso" data-tono="falta" role="alert">{M.error.message}</div>}

      {listo && total > 0 && (
        <section className="rin-caja" aria-labelledby="rin-camino">
          <header><h2 id="rin-camino">Por dónde van</h2><p><b>{porCiento(M.cifras.presentadas, total)}</b> presentadas, {M.cifras.presentadas.toLocaleString('es-ES')} de {total.toLocaleString('es-ES')}{noSeHacen > 0 && `. ${noSeHacen.toLocaleString('es-ES')} no se ${noSeHacen === 1 ? 'hace' : 'hacen'}`}</p></header>
          <div className="rin-barra" aria-hidden>{enElCamino.filter((x) => x.tarjetas.length).map((x) => <i key={x.paso.id} data-tono={tonoDelPaso(x.paso.clave)} style={{ flexGrow: x.tarjetas.length }} />)}</div>
          <ol className="rin-pasos">
            {enElCamino.map((x) => {
              const paradas = x.tarjetas.filter((t) => t.parada).length
              return (
                <li key={x.paso.id} data-tono={tonoDelPaso(x.paso.clave)} data-cero={!x.tarjetas.length}>
                  <Link to={mesa({ paso: x.paso.clave })}><b>{x.tarjetas.length.toLocaleString('es-ES')}</b><span>{x.paso.nombre}</span>{paradas > 0 && <small>{paradas === 1 ? '1 parada' : `${paradas} paradas`}</small>}</Link>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {listo && (
        <div className="rin-dos">
          <section className="rin-caja" aria-labelledby="rin-toca">
            <header><h2 id="rin-toca">Qué toca ahora</h2></header>
            {candidatosQ.isError && <div className="tar-aviso" data-tono="duda" role="status">No se ha podido mirar a quién le falta la renta: {(candidatosQ.error as Error).message}</div>}
            {candidatosQ.isPending && !toca.length && <p className="rin-nada">Mirando a quién le falta la renta…</p>}
            {!toca.length && !candidatosQ.isPending && <p className="rin-nada"><CheckCircle2 size={18} aria-hidden />{total ? 'Nada pendiente en esta campaña.' : 'Abre las primeras rentas y aquí saldrá lo que toca cada día.'}</p>}
            <ul className="rin-toca">
              {toca.map((t) => {
                const I = ICONO[t.clave], mas = t.n - t.quienes.length
                return (
                  <li key={t.clave} data-urgente={t.urgente}>
                    <span className="rin-icono" aria-hidden><I size={18} /></span>
                    <div><h3>{t.titulo}</h3><p>{t.porque}</p>
                      {t.quienes.length > 0 && <p className="rin-quienes">{t.quienes.map((q) => <Link key={q.id} to={mesa({ ficha: q.id })}>{q.nombre}</Link>)}{mas > 0 && <span>y {mas.toLocaleString('es-ES')} más</span>}</p>}
                    </div>
                    <Link className="tar-boton" to={mesa(t.ver)} aria-label={`${t.boton}: ${t.titulo}`}>{t.boton}<ArrowRight size={14} aria-hidden /></Link>
                  </li>
                )
              })}
            </ul>
          </section>

          <div className="rin-lado">
            <section className="rin-caja" aria-labelledby="rin-reparto">
              <header><h2 id="rin-reparto">Quién lleva qué</h2></header>
              {!cargas.length && <p className="rin-nada">Al abrir rentas verás aquí cuántas tiene cada persona.</p>}
              <ul className="rin-reparto">
                {cargas.map((x) => (
                  <li key={x.userId ?? 'nadie'}>
                    <Link to={mesa({ persona: x.userId ?? 'nadie' })}>
                      {x.userId ? <CaraDeUsuario userId={x.userId} nombre={nombreDe(x.userId) === 'Tú' ? nombre : nombreDe(x.userId)} tam={30} /> : <span className="tl-nadie rin-nadie" aria-hidden>?</span>}
                      <span className="rin-persona"><b>{nombreDe(x.userId)}</b><i aria-hidden><i style={{ width: `${(x.vivas / mayor) * 100}%` }} /></i></span>
                      <span className="rin-cuantas"><b>{x.vivas.toLocaleString('es-ES')}</b> por presentar{x.paradas > 0 && <small>{x.paradas === 1 ? '1 parada' : `${x.paradas} paradas`}</small>}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rin-caja" aria-labelledby="rin-salido">
              <header><h2 id="rin-salido">Lo que ha salido</h2></header>
              {p.n === 0 ? <p className="rin-nada">Con la primera renta presentada saldrá aquí lo que se devuelve y lo que se ingresa.</p> : (
                <dl className="rin-salido">
                  <div data-sentido="devolver"><dt>A devolver</dt><dd>{euros(p.devolver.cents)}</dd><small>{p.devolver.n === 1 ? '1 renta' : `${p.devolver.n.toLocaleString('es-ES')} rentas`}</small></div>
                  <div data-sentido="ingresar"><dt>A ingresar</dt><dd>{euros(p.ingresar.cents)}</dd><small>{p.ingresar.n === 1 ? '1 renta' : `${p.ingresar.n.toLocaleString('es-ES')} rentas`}</small></div>
                </dl>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
