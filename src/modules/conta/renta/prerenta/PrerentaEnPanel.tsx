// src/modules/conta/renta/prerenta/PrerentaEnPanel.tsx
//
// REN4 · La pre-renta en el panel de una renta: lo que saldría, de dónde viene, qué falta y qué se ha supuesto.
import { diaYHora } from '@/lib/fechas'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import type { Prerenta } from './api'
import { textoAproximado } from './modelo'
import { textoResultado } from '@/modules/conta/renta/mesa/modelo'

export default function PrerentaEnPanel({ p, ocupado, alCalcular }: { p: Prerenta | null; ocupado: boolean; alCalcular: () => void }) {
  const d = p?.detalle, m = d?.modelo ?? '130'
  return (
    <section className="mesa-pre" aria-label="Pre-renta">
      <h3>Pre-renta</h3>
      {!p || !d ? <p className="tar-gris">Un resultado aproximado, con sus libros y lo que se apunte en «Ingresos», «Deducciones» y su familia.</p> : <>
        {p.vieja && <div className="tar-aviso" data-tono="duda" role="status">Algo ha cambiado en esta renta después de calcularla. Vuelve a calcularla.</div>}
        {p.resultado_cents == null ? <p>{d.porque}</p> : <p className="mesa-pre-cifra">{textoAproximado(p.resultado_cents, d.sin130, m, d.completa)}</p>}
        <dl className="tp-hechos">
          {!!d.trabajo && <><dt>Sueldos y pensiones</dt><dd>{euros(d.trabajo)}</dd></>}
          {(d.rendimiento !== 0 || !d.trabajo) && <><dt>Rendimiento neto</dt><dd>{euros(d.rendimiento)}</dd></>}
          {!!d.alquileres && <><dt>Alquileres</dt><dd>{euros(d.alquileres)}</dd></>}
          {!!d.imputado && <><dt>Otras casas</dt><dd>{euros(d.imputado)}</dd></>}
          {!!d.ahorro && <><dt>Bancos y ventas</dt><dd>{euros(d.ahorro)}</dd></>}
          {d.cuota != null && <><dt>Lo que le toca</dt><dd>{euros(d.cuota)}</dd></>}
          <dt>Retenciones</dt><dd>{euros(d.retenciones)}</dd>
          {(d.pagado > 0 || (!d.estimado && (d.rendimiento !== 0 || !d.trabajo))) && <><dt>Pagado con los {m}</dt><dd>{euros(d.pagado)}</dd></>}
          {!!d.estimado && <><dt>130 según sus libros</dt><dd>{euros(d.estimado)}</dd></>}
          {d.previsto4T != null && <><dt>130 del 4T, previsto</dt><dd>{euros(d.previsto4T)}</dd></>}
        </dl>
        {d.comparacion && <><h4>Individual o conjunta</h4>
          <dl className="tp-hechos">
            <dt>{d.comparacion.conyuge != null ? 'Cada uno la suya' : 'Individual'}</dt><dd>{textoResultado(d.comparacion.individual)}</dd>
            {d.comparacion.conyuge != null && <><dt>De ellas, la de su cónyuge</dt><dd>{textoResultado(d.comparacion.conyuge)}</dd></>}
            <dt>Conjunta</dt><dd>{textoResultado(d.comparacion.conjunta)}</dd>
          </dl></>}
        {d.faltan.length > 0 && <><h4>Falta</h4><ul>{d.faltan.map((x) => <li key={x}>{x}</li>)}</ul></>}
        {d.notas.length > 0 && <><h4>Cómo se ha calculado</h4><ul>{d.notas.map((x) => <li key={x}>{x}</li>)}</ul></>}
        <small>Calculada el {diaYHora(p.calculado_at)}</small>
      </>}
      <button type="button" className="tar-boton" disabled={ocupado} onClick={alCalcular}>{ocupado ? 'Calculando…' : p ? 'Volver a calcular' : 'Calcular la pre-renta'}</button>
    </section>
  )
}
