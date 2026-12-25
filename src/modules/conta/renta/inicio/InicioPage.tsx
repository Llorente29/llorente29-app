// src/modules/conta/renta/inicio/InicioPage.tsx
//
// REN6 · El inicio de Renta (/conta/renta): cuánto queda de campaña, el plan con lo que toca ahora, las próximas rentas con su siguiente paso, por dónde
// van, quién lleva qué y qué ha salido. Cada cifra lleva a su pantalla con eso ya elegido. Lo único que escribe es «Completar»: da por bueno lo que ya
// está en la ficha de cada cliente, y se puede deshacer.
import { useCallback, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, CircleAlert, ClipboardList, Hourglass, UserPlus, type LucideIcon } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { completarDesdeLaFicha } from '@/modules/conta/renta/mesa/acciones'
import { cuantos, type PasoPlan } from '@/modules/conta/renta/mesa/guia'
import { diaMes } from '@/modules/conta/lib/formato'
import { ejerciciosParaElegir, hoyEnMadrid, leerEjercicio } from '@/modules/conta/renta/mesa/modelo'
import { tonoDelPaso } from '@/modules/conta/renta/mesa/pasos'
import SoloQuienLlevaRenta from '@/modules/conta/renta/mesa/SoloQuienLlevaRenta'
import { useGuia } from '@/modules/conta/renta/mesa/useGuia'
import { useHacer } from '@/modules/conta/renta/mesa/useHacer'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import { PRIMER_EJERCICIO } from '@/modules/conta/renta/prerenta/modelo'
import { comparar } from '@/modules/conta/crm/embudos/modelo'
import { campania, loPresentado, loQueToca, porCiento, reparto, type ClaveToca } from './modelo'
import '@/modules/conta/crm/tareas/tareas.css'
import './inicio.css'

const ICONO: Readonly<Record<ClaveToca, LucideIcon>> = { tareas: ClipboardList, paradas: CircleAlert, repartir: UserPlus }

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
  const { M, clientes, plan, siguientes, leyendo, error } = useGuia(cuenta, ejercicio, ahora)
  const { hacer, ocupado, tostada, callar } = useHacer(cuenta)
  const [completando, setCompletando] = useState<number | null>(null)
  const mesa = useCallback((ver: Record<string, string> = {}) => `${rutaConta('renta/declaraciones')}?${new URLSearchParams({ ano: String(ejercicio), ...ver })}`, [ejercicio])
  const nombreDe = (u: string | null) => (!u ? 'Sin responsable' : u === yo ? 'Tú' : M.personas.find((p) => p.user_id === u)?.nombre ?? 'Otra persona')

  const c = campania(ejercicio, hoyEnMadrid(ahora))
  const toca = useMemo(() => loQueToca(M.cols), [M.cols])
  const q = useMemo(() => cuantos(clientes), [clientes])
  const proximas = useMemo(() => M.cols.flatMap((x) => x.tarjetas).filter((t) => siguientes.get(t.id)?.s).sort(comparar('urgente')).slice(0, 6), [M.cols, siguientes])
  const cargas = useMemo(() => reparto(M.cols), [M.cols])
  const p = useMemo(() => loPresentado(M.rentas), [M.rentas])
  const enElCamino = M.cols.filter((x) => x.paso.cierre !== 'perdido')
  const total = enElCamino.reduce((s, x) => s + x.tarjetas.length, 0)
  const noSeHacen = M.rentas.length - total
  const mayor = Math.max(1, ...cargas.map((x) => x.vivas))
  const listo = !M.cargando && !M.error
  const saludo = nombre?.trim().split(/\s+/)[0]
  const clientesDeRenta = (ver?: string) => `${rutaConta('renta/clientes')}?${new URLSearchParams({ ano: String(ejercicio), ...(ver ? { ver } : {}) })}`
  const completar = () => {
    const ids = new Set(plan.completables)
    setCompletando(0)
    void hacer(async () => {
      const h = await completarDesdeLaFicha(cuenta, M.rentas.filter((r) => ids.has(r.id)), M.sabe, setCompletando)
      return h.deshacer ? { texto: h.texto, deshacer: h.deshacer } : h.texto
    }).then(() => setCompletando(null))
  }
  /** El botón de un paso del plan: lleva a donde se hace, o completa aquí mismo. */
  const botonDe = (x: PasoPlan, clase: string) => {
    if (!x.boton) return null
    if (x.clave === 'personal' && plan.completables.length) return <button type="button" className={clase} disabled={ocupado} onClick={completar}>{completando != null ? `Completando ${completando} de ${plan.completables.length}…` : x.boton}</button>
    const a = { quien: clientesDeRenta(), calcular: mesa({ preparar: '1' }), personal: mesa(), documentacion: mesa({ paso: 'por_pedir' }), hacienda: rutaConta('despacho/certificados'), presentar: mesa() }[x.clave]
    return <Link className={clase} to={a}>{x.boton}<ArrowRight size={14} aria-hidden /></Link>
  }
  const actual = plan.pasos.find((x) => x.estado === 'ahora') ?? null

  return (
    <div className="rin">
      <section className="rin-cabeza" aria-label="La campaña">
        <div className="rin-hola">
          <p>{saludo ? `Hola, ${saludo}` : 'Hola'}. Renta de {ejercicio}</p>
          {leyendo ? <h1>{error ? 'No se ha podido leer todo' : 'Mirando qué toca…'}</h1> : <>
            <h1>{actual ? <><small>Lo siguiente</small>{actual.titulo}</> : 'No queda nada por adelantar'}</h1>
            <p>{actual ? actual.explica : 'Cuando algo cambie, saldrá aquí.'}</p>
            <div className="rin-botones">{actual && botonDe(actual, 'rin-boton rin-principal')}<Link className="rin-boton" to={mesa()}>Ver las declaraciones</Link>{ejercicio >= PRIMER_EJERCICIO && <Link className="rin-boton" to={mesa({ traer: '1' })}>Traer rentas de {ejercicio - 1}</Link>}</div>
          </>}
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

      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error.message}</div>}

      {!leyendo && (
        <section className="rin-caja" aria-labelledby="rin-plan">
          <header><h2 id="rin-plan">El plan de la campaña</h2>
            <p><Link to={clientesDeRenta('confirmados')}><b>{q.confirmados.toLocaleString('es-ES')}</b> {q.confirmados === 1 ? 'confirmado' : 'confirmados'}</Link> · <Link to={clientesDeRenta()}><b>{(q.casiSeguros + q.posibles).toLocaleString('es-ES')}</b> por confirmar</Link></p></header>
          <ol className="rin-plan">
            {plan.pasos.map((x, i) => (
              <li key={x.clave} data-estado={x.estado} aria-current={x.estado === 'ahora' ? 'step' : undefined}>
                <span className="rin-numero" aria-hidden>{x.estado === 'hecho' ? <Check size={16} /> : x.estado === 'espera' ? <Hourglass size={14} /> : i + 1}</span>
                <div><h3>{x.titulo}{x.estado === 'ahora' && <em>Ahora</em>}</h3><p>{x.explica}</p></div>
                {x.total > 0 && <div className="rin-avance"><span><b>{x.hechas.toLocaleString('es-ES')}</b> de {x.total.toLocaleString('es-ES')}</span><i aria-hidden><i style={{ width: `${(x.hechas / x.total) * 100}%` }} /></i></div>}
                {x.estado !== 'hecho' && (x.total > 0 || x.clave === 'quien') && botonDe(x, 'tar-boton ren-boton')}
              </li>
            ))}
          </ol>
        </section>
      )}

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
          <div className="rin-lado">
          <section className="rin-caja" aria-labelledby="rin-proximas">
            <header><h2 id="rin-proximas">Las próximas rentas</h2>{siguientes.size > proximas.length && <p><Link className="tar-enlace" to={mesa()}>Verlas todas</Link></p>}</header>
            {leyendo ? <p className="rin-nada">Mirando qué le falta a cada una…</p> : !proximas.length && <p className="rin-nada">{total ? 'No queda ninguna por hacer.' : 'Al confirmar clientes, aquí sale lo que hay que hacer con cada uno.'}</p>}
            <ul className="rin-proximas">
              {proximas.map((t) => { const g = siguientes.get(t.id)!; return (
                <li key={t.id}><Link to={mesa({ ficha: t.id })}><span><b>{t.nombre}</b>{g.potencial && <em className="mesa-potencial">Potencial</em>}</span><span>{g.s!.corto}</span><small>{t.importe ?? ''}</small><ArrowRight size={14} aria-hidden /></Link></li>
              ) })}
            </ul>
          </section>
          {toca.length > 0 && <section className="rin-caja" aria-labelledby="rin-toca">
            <header><h2 id="rin-toca">Se está quedando atrás</h2></header>
            <ul className="rin-toca">
              {toca.map((t) => {
                const I = ICONO[t.clave], mas = t.n - t.quienes.length
                return (
                  <li key={t.clave} data-urgente={t.urgente}>
                    <span className="rin-icono" aria-hidden><I size={18} /></span>
                    <div><h3>{t.titulo}</h3><p>{t.porque}</p>
                      {t.quienes.length > 0 && <p className="rin-quienes">{t.quienes.map((q) => <Link key={q.id} to={mesa({ ficha: q.id })}>{q.nombre}</Link>)}{mas > 0 && <span>y {mas.toLocaleString('es-ES')} más</span>}</p>}
                    </div>
                    <Link className="tar-boton ren-boton" to={mesa(t.ver)} aria-label={`${t.boton}: ${t.titulo}`}>{t.boton}<ArrowRight size={14} aria-hidden /></Link>
                  </li>
                )
              })}
            </ul>
          </section>}
          </div>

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
      <div className="tar tar3-encima">{tostada && <Tostada tostada={tostada} cerrar={callar} />}</div>
    </div>
  )
}
