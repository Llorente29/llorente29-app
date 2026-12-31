// src/modules/conta/gestoria/proximo/ProximoCobro.tsx
//
// PCO1 · «Próximo cobro» (maqueta aprobada por Julio el 31/12): cuánto se va a cobrar, a quién, qué pagó el mes anterior y por qué cambia. Solo pinta
// y solo lee: lo que lee está en datos.ts y la cuenta, en modelo.ts.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { diaEnPalabras, mesEnPalabras, nombreDelMes } from '../../../../../supabase/functions/_shared/cobro/recibo'
import type { EstadoDeLaAprobacion } from '../cuotas/datos'
import { diasDelCobro, filasVistas, type ClavePuente, type FilaCobro, type ProximoCobro as Modelo, type Ver } from './modelo'
import './proximoCobro.css'

const clientes = (n: number) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`
const conSigno = (c: number) => (c > 0 ? `+${euros(c)}` : euros(c))
/** El importe no se separa de su símbolo al partir la línea. */
const junto = (t: string) => t.replace(/ €/g, '\u00a0€')
const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const momento = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

export interface Props {
  modelo: Modelo
  empresaId: string
  empresas: readonly { id: string; nombre: string }[]
  /** null: todavía se está leyendo (llega después de las cifras). */
  aprobacion: Pick<EstadoDeLaAprobacion, 'aprobacion' | 'cambios'> | null
  errorAprobacion?: string | null
  /** Cuándo se leyó GoCardless por última vez. */
  leidoAt: string | null
  alCambiarEmpresa: (id: string) => void
  alCambiarMes: (mes: string) => void
  /** Devuelve lo que ha hecho, para decirlo en pantalla (regla 8). */
  alDescargar: () => string
  rutaFicha: (partyId: string) => string
  /** Donde se aprueba hoy («Lo previsto del mes»). */
  rutaAprobar: string
}

const TITULO: Record<Exclude<ClavePuente, 'antes' | 'ahora'>, string> = { altas: 'Altas y bajas', cuotas: 'Cuotas que cambian', puntuales: 'Cobros puntuales' }

function Fila({ f, ruta, mixto }: { f: FilaCobro; ruta: string | null; mixto: boolean }) {
  const aviso = f.avisos.length > 0
  // Quién cobra solo se dice cuando en el mes cobran los dos.
  return (
    <tr data-aviso={aviso || undefined}>
      <th scope="row">
        {ruta ? <Link to={ruta}>{f.cliente}</Link> : f.cliente}
        <span className="pco-sub">{[f.nif, mixto && f.por ? `Lo cobra ${f.por}` : null, f.dia ? diaEnPalabras(f.dia) : null].filter(Boolean).join(' · ')}</span>
      </th>
      <td className="pco-num pco-tenue pco-antes">{f.antesCent ? euros(f.antesCent) : '—'}</td>
      <td className="pco-num pco-ancha">{f.cuotaCent ? euros(f.cuotaCent) : '—'}</td>
      <td className="pco-num pco-ancha">{f.puntualCent ? euros(f.puntualCent) : '—'}</td>
      <td className="pco-num pco-fuerte">{euros(f.ahoraCent)}</td>
      <td className="pco-num pco-dif">{f.difCent ? conSigno(f.difCent) : '—'}</td>
      <td className="pco-motivo">
        {f.avisos.map((a) => <p key={a.tipo} className="pco-aviso">{junto(a.texto)}</p>)}
        {(!aviso || f.difCent !== 0) && <p>{junto(f.motivo)}</p>}
      </td>
    </tr>
  )
}

export function ProximoCobro({ modelo: p, empresaId, empresas, aprobacion, errorAprobacion, leidoAt, alCambiarEmpresa, alCambiarMes, alDescargar, rutaFicha, rutaAprobar }: Props) {
  const [ver, setVer] = useState<Ver>('todos')
  const [q, setQ] = useState('')
  const [hecho, setHecho] = useState<string | null>(null)
  const filas = filasVistas(p, ver, q)
  const cambian = p.filas.filter((f) => f.difCent !== 0).length
  const a = aprobacion?.aprobacion ?? null
  const despues = a ? aprobacion?.cambios.length ?? 0 : 0
  const mes = nombreDelMes(p.mes)
  const elegir = (v: Ver) => setVer(ver === v ? 'todos' : v)
  const filtro = (v: Ver, t: string, n: number) => <button type="button" aria-pressed={ver === v} onClick={() => setVer(v)}>{t} {n}</button>
  return (
    <div className="pco" data-pantalla="cobros-despacho">
      <header className="pco-cabeza">
        <h1>Cobro de {mesEnPalabras(p.mes)}</h1>
        <div className="pco-mandos">
          {empresas.length > 1 && (
            <label>Empresa
              <select value={empresaId} onChange={(e) => alCambiarEmpresa(e.target.value)}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
            </label>
          )}
          <label>Mes<input type="month" value={p.mes} onChange={(e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) alCambiarMes(e.target.value) }} /></label>
        </div>
      </header>
      <div className="pco-cuerpo">
        <main className="pco-centro">
          <section className="pco-total" aria-label={`Lo que se cobra en ${mesEnPalabras(p.mes)}`}>
            <div>
              <p>{diasDelCobro(p)}</p>
              <strong data-prueba="total">{euros(p.totalCent)}</strong>
              <p>{clientes(p.recibos)}, IVA incluido</p>
            </div>
            <div className="pco-acciones">
              <button type="button" className="s-boton s-boton-secundario" onClick={() => setHecho(alDescargar())}>Descargar Excel</button>
              <Link className="s-boton s-boton-principal" to={rutaAprobar}>{a ? 'Ver la aprobación' : 'Ir a aprobar'}</Link>
            </div>
          </section>
          {hecho && <p className="pco-hecho" role="status">{hecho}</p>}
          <ul className="pco-puente" aria-label="De un mes al otro">
            {p.puente.map((x) => (
              <li key={x.clave}>
                {x.clave === 'altas'
                  ? <button type="button" aria-pressed={ver === 'altas'} onClick={() => elegir('altas')}><span>{TITULO.altas}</span><b>{conSigno(x.cent)}</b><span>{clientes(x.n)}</span></button>
                  : <div><span>{x.clave === 'antes' ? mayus(nombreDelMes(p.mesAntes)) : x.clave === 'ahora' ? mayus(mes) : TITULO[x.clave]}</span><b>{x.clave === 'antes' || x.clave === 'ahora' ? euros(x.cent) : conSigno(x.cent)}</b><span>{clientes(x.n)}</span></div>}
              </li>
            ))}
          </ul>
          <div className="pco-filtros">
            <div role="group" aria-label="Qué clientes se ven">
              {filtro('todos', 'Todos', p.filas.length)}{filtro('cambian', 'Cambian', cambian)}{filtro('resolver', 'Por resolver', p.porResolver.length)}
            </div>
            <input type="search" aria-label="Buscar un cliente" placeholder="Buscar por nombre o NIF" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="pco-caja">
            <table>
              <thead><tr>
                <th scope="col">Cliente</th><th scope="col" className="pco-num">{mayus(nombreDelMes(p.mesAntes))}</th><th scope="col" className="pco-num pco-ancha">Cuota</th><th scope="col" className="pco-num pco-ancha">Puntuales</th>
                <th scope="col" className="pco-num">{mayus(mes)}</th><th scope="col" className="pco-num">Diferencia</th><th scope="col">Por qué</th>
              </tr></thead>
              <tbody>{filas.map((f) => <Fila key={f.clave} f={f} mixto={p.gocardlessCent > 0 && p.sumiedCent > 0} ruta={f.partyId ? rutaFicha(f.partyId) : null} />)}</tbody>
            </table>
            {!filas.length && <p className="pco-vacio">{p.filas.length ? 'Ningún cliente coincide con lo que buscas.' : `No hay ningún cobro previsto para ${mesEnPalabras(p.mes)}.`}</p>}
          </div>
        </main>
        <aside className="pco-lado">
          <section>
            <h2>Estado del cobro</h2>
            <dl>
              <dt>Por resolver</dt><dd data-tono={p.porResolver.length ? 'aviso' : 'bien'}>{p.porResolver.length ? clientes(p.porResolver.length) : 'Nada pendiente'}</dd>
              <dt>Aprobación</dt><dd>{a ? `${euros(a.total_cent)}, ${a.por ?? 'alguien del despacho'}, ${momento(a.aprobada_at)}` : errorAprobacion ? `No se ha podido leer: ${errorAprobacion}` : aprobacion ? 'Sin aprobar' : 'Leyendo…'}</dd>
              {despues > 0 && <><dt>Después de aprobar</dt><dd data-tono="aviso">{despues === 1 ? 'Hay 1 cambio' : `Hay ${despues} cambios`}</dd></>}
              <dt>Lo cobra GoCardless</dt><dd>{euros(p.gocardlessCent)}</dd>
              <dt>Lo cobra Sumied</dt><dd>{euros(p.sumiedCent)}</dd>
              <dt>Datos de GoCardless</dt><dd>{leidoAt ? `Leídos el ${momento(leidoAt)}` : 'Sin leer todavía'}</dd>
            </dl>
          </section>
          {p.porResolver.length > 0 && (
            <section>
              <h2>Por resolver</h2>
              <ul>{p.porResolver.map((f) => <li key={f.clave}>{f.partyId ? <Link to={rutaFicha(f.partyId)}>{f.cliente}</Link> : <b>{f.cliente}</b>}{f.avisos.map((x) => <p key={x.tipo}>{junto(x.texto)}</p>)}</li>)}</ul>
            </section>
          )}
          {p.noSeCobran.length > 0 && (
            <section>
              <h2>No entran en este cobro</h2>
              <ul>{p.noSeCobran.map((f) => <li key={f.partyId}><Link to={rutaFicha(f.partyId)}>{f.cliente}</Link><p>{junto(f.texto)}</p></li>)}</ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
