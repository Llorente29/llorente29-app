// src/modules/conta/estimacion/SinEstimacion.tsx
//
// AUT1 · Las dos caras del régimen, para quien llega por la dirección:
//   · SinEstimacion: una pantalla de autónomos en una empresa con plan general («esta empresa lleva plan general»).
//   · SoloPlanGeneral: el plan de cuentas o los asientos de una empresa con estimación. No se enseñan (como ERP10): se
//     dice por qué, cuántos asientos de antes siguen guardados (no se borran) y a dónde ir. Regla 7: no se esconde que
//     existen.
//   · AGE1 (Julio, 13/12) · Con `banco`, las pantallas del agente de conciliación (Tesorería y Movimientos, Conciliar,
//     Reglas del banco, Hecho por Sumied): con estimación el agente no actúa, y la pantalla lo dice y lleva a «Revisar el
//     banco». PantallaDelAgente decide por la pestaña de Bancos: «Traer el extracto» (subir), «Cuentas y extractos» y
//     «Préstamos» no son del agente y se quedan como están.

import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { CONTA, rutaAjustes, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'
import { contarPorRevisar } from '@/modules/conta/services/bancoEstimacionService'
import { contarAsientos, leerRegimen } from '@/modules/conta/services/estimacionService'
import { esEstimacion, esPestanaDelAgente, textoRegimen } from './regimen'
import './estimacion.css'

export function SinEstimacion({ que, mensaje, boton }: { que: string; mensaje?: React.ReactNode; boton?: { texto: string; a: string } }) {
  const navegar = useNavigate()
  return (
    <div className="au">
      <section className="au-ventana" aria-label={que}>
        <header className="au-cab"><h1>{que}</h1></header>
        <div className="au-caja au-error" data-tono="info" role="status"><span className="au-ic">i</span>
          <div>{mensaje ?? <>Esta empresa lleva <b>plan general</b>: su contabilidad son los asientos y el plan de cuentas, no los libros de ingresos y gastos.
            Si es un autónomo en estimación, cambia su «Tipo de régimen» en la ficha de la empresa.</>}</div>
        </div>
        <div className="au-pie"><button type="button" className="au-hb" data-tipo="pri" onClick={() => navegar(boton?.a ?? rutaAjustes('empresa'))}>{boton?.texto ?? 'Ir a la ficha de la empresa'}</button></div>
      </section>
    </div>
  )
}

/** AGE1 · Bancos › una pestaña: si es del agente, solo con plan general; si no, la de siempre. */
export function PantallaDelAgente({ children }: { children: React.ReactNode }) {
  const { pestana } = useParams()
  if (!esPestanaDelAgente(pestana)) return <>{children}</>
  return <SoloPlanGeneral que={pestana === 'reglas' ? 'Reglas del banco' : pestana === 'hecho' ? 'Hecho por Sumied' : 'Bancos'} banco>{children}</SoloPlanGeneral>
}

export function SoloPlanGeneral({ que, children, banco = false }: { que: string; children: React.ReactNode; banco?: boolean }) {
  const navegar = useNavigate()
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const enCinta = useNucleoEnCinta()
  const r = useLeer(accountId && activa ? async () => {
    const regimen = await leerRegimen(accountId, activa.id)
    const estimacion = esEstimacion(regimen)
    // Si no se puede contar, el aviso sale igual, sin la cifra.
    const porRevisar = estimacion && banco ? await contarPorRevisar(activa.id).catch((e: unknown) => { console.warn('[bancos] no se pudo contar lo que queda por revisar', e); return null }) : null
    return { regimen, porRevisar, asientos: estimacion ? await contarAsientos(accountId, activa.id) : 0 }
  } : null, `${accountId}:${activa?.id}:solo-plan`)
  // Mientras no se sabe, o si no se puede leer, la pantalla de siempre (como antes del AUT1).
  if (!r.datos || !esEstimacion(r.datos.regimen)) return <>{children}</>
  // Paso 3 de Sumied (21/12) · Con la cinta, el banco de un autónomo va directo a su conciliador, «Revisar el banco»
  // (el de sociedades es Conciliar, el del núcleo): los dos caminos (Hoy, la Bandeja, la barra) llegan al que le toca.
  if (banco && enCinta) return <Navigate to={rutaConta(CONTA.rutas.estBanco)} replace />
  const n = r.datos.asientos
  return (
    <div className="au" data-prueba={banco ? 'solo-plan-general-banco' : 'solo-plan-general'}>
      <section className="au-ventana" aria-label={que}>
        <header className="au-cab"><h1>{que}</h1></header>
        <div className="au-caja au-error" data-tono="info" role="status"><span className="au-ic">i</span>
          <div>Esta empresa lleva <b>{textoRegimen(r.datos.regimen)}</b>: su contabilidad son los libros de ingresos y de gastos, como en ERP10, sin plan de cuentas ni asientos.
            {n > 0 && <> Tiene <b>{n} {n === 1 ? 'asiento' : 'asientos'}</b> de antes de cambiar el régimen: siguen guardados, no se han borrado, y no se ven mientras lleve estimación.</>}
            {banco && <> Por eso Sumied <b>no concilia su banco con asientos</b>: los movimientos del banco se revisan en «Revisar el banco», para ver si falta algún gasto o ingreso por meter. Si la empresa pasa a plan general, la conciliación vuelve a funcionar sola.</>}
            {r.datos.porRevisar !== null && <p data-prueba="quedan-por-revisar">Quedan <b>{r.datos.porRevisar}</b> {r.datos.porRevisar === 1 ? 'movimiento' : 'movimientos'} por revisar.</p>}</div>
        </div>
        <div className="au-pie">
          {banco && <button type="button" className="au-hb" data-tipo="pri" data-prueba="ir-revisar-banco" onClick={() => navegar(rutaConta(CONTA.rutas.estBanco))}>Revisar el banco</button>}
          <button type="button" className="au-hb" data-tipo={banco ? undefined : 'pri'} onClick={() => navegar(rutaConta(CONTA.rutas.estLibroIngresos))}>Ver el libro de ingresos</button>
          <button type="button" className="au-hb" onClick={() => navegar(rutaConta(CONTA.rutas.estExpedidas))}>Facturas expedidas</button>
          <button type="button" className="au-hb" onClick={() => navegar(rutaAjustes('empresa'))}>Ficha de la empresa</button>
        </div>
      </section>
    </div>
  )
}
