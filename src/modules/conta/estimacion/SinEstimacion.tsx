// src/modules/conta/estimacion/SinEstimacion.tsx
//
// AUT1 · Las dos caras del régimen, para quien llega por la dirección:
//   · SinEstimacion: una pantalla de autónomos en una empresa con plan general («esta empresa lleva plan general»).
//   · SoloPlanGeneral: el plan de cuentas o los asientos de una empresa con estimación. No se enseñan (como ERP10): se
//     dice por qué, cuántos asientos de antes siguen guardados (no se borran) y a dónde ir. Regla 7: no se esconde que
//     existen.

import { useNavigate } from 'react-router-dom'
import { CONTA, rutaAjustes, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { contarAsientos, leerRegimen } from '@/modules/conta/services/estimacionService'
import { esEstimacion, textoRegimen } from './regimen'
import './estimacion.css'

export function SinEstimacion({ que }: { que: string }) {
  const navegar = useNavigate()
  return (
    <div className="au">
      <section className="au-ventana" aria-label={que}>
        <header className="au-cab"><h1>{que}</h1></header>
        <div className="au-caja au-error" data-tono="info" role="status"><span className="au-ic">i</span>
          <div>Esta empresa lleva <b>plan general</b>: su contabilidad son los asientos y el plan de cuentas, no los libros de ingresos y gastos.
            Si es un autónomo en estimación, cambia su «Tipo de régimen» en la ficha de la empresa.</div>
        </div>
        <div className="au-pie"><button type="button" className="au-hb" data-tipo="pri" onClick={() => navegar(rutaAjustes('empresa'))}>Ir a la ficha de la empresa</button></div>
      </section>
    </div>
  )
}

export function SoloPlanGeneral({ que, children }: { que: string; children: React.ReactNode }) {
  const navegar = useNavigate()
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const r = useLeer(accountId && activa ? async () => {
    const regimen = await leerRegimen(accountId, activa.id)
    return { regimen, asientos: esEstimacion(regimen) ? await contarAsientos(accountId, activa.id) : 0 }
  } : null, `${accountId}:${activa?.id}:solo-plan`)
  // Mientras no se sabe, o si no se puede leer, la pantalla de siempre (como antes del AUT1).
  if (!r.datos || !esEstimacion(r.datos.regimen)) return <>{children}</>
  const n = r.datos.asientos
  return (
    <div className="au" data-prueba="solo-plan-general">
      <section className="au-ventana" aria-label={que}>
        <header className="au-cab"><h1>{que}</h1></header>
        <div className="au-caja au-error" data-tono="info" role="status"><span className="au-ic">i</span>
          <div>Esta empresa lleva <b>{textoRegimen(r.datos.regimen)}</b>: su contabilidad son los libros de ingresos y de gastos, como en ERP10, sin plan de cuentas ni asientos.
            {n > 0 && <> Tiene <b>{n} {n === 1 ? 'asiento' : 'asientos'}</b> de antes de cambiar el régimen: siguen guardados, no se han borrado, y no se ven mientras lleve estimación.</>}</div>
        </div>
        <div className="au-pie">
          <button type="button" className="au-hb" data-tipo="pri" onClick={() => navegar(rutaConta(CONTA.rutas.estLibroIngresos))}>Ver el libro de ingresos</button>
          <button type="button" className="au-hb" onClick={() => navegar(rutaConta(CONTA.rutas.estExpedidas))}>Facturas expedidas</button>
          <button type="button" className="au-hb" onClick={() => navegar(rutaAjustes('empresa'))}>Ficha de la empresa</button>
        </div>
      </section>
    </div>
  )
}
