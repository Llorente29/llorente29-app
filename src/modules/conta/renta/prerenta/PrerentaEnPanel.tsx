// src/modules/conta/renta/prerenta/PrerentaEnPanel.tsx
//
// REN4 · La pre-renta en el panel de una renta: lo que saldría, de dónde viene, qué falta y qué se ha supuesto.
import { diaYHora } from '@/lib/fechas'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import type { Prerenta } from './api'
import { textoAproximado } from './modelo'

export default function PrerentaEnPanel({ p, ocupado, alCalcular }: { p: Prerenta | null; ocupado: boolean; alCalcular: () => void }) {
  const d = p?.detalle, m = d?.modelo ?? '130'
  return (
    <section className="mesa-pre" aria-label="Pre-renta">
      <h3>Pre-renta</h3>
      {!p || !d ? <p className="tar-gris">Un resultado aproximado, con sus libros, sus retenciones y sus pagos del 130 o del 131. Solo para autónomos con libros o módulos en Sumied.</p> : <>
        {p.vieja && <div className="tar-aviso" data-tono="duda" role="status">Algo ha cambiado en esta renta después de calcularla. Vuelve a calcularla.</div>}
        {p.resultado_cents == null ? <p>{d.porque}</p> : <p className="mesa-pre-cifra">{textoAproximado(p.resultado_cents, d.sin130, m)}</p>}
        <dl className="tp-hechos">
          <dt>Rendimiento neto</dt><dd>{euros(d.rendimiento)}</dd>
          {!!d.alquileres && <><dt>Alquileres</dt><dd>{euros(d.alquileres)}</dd></>}
          {!!d.imputado && <><dt>Otras casas</dt><dd>{euros(d.imputado)}</dd></>}
          {d.cuota != null && <><dt>Lo que le toca</dt><dd>{euros(d.cuota)}</dd></>}
          <dt>Retenciones</dt><dd>{euros(d.retenciones)}</dd>
          {(d.pagado > 0 || !d.estimado) && <><dt>Pagado con los {m}</dt><dd>{euros(d.pagado)}</dd></>}
          {!!d.estimado && <><dt>130 según sus libros</dt><dd>{euros(d.estimado)}</dd></>}
          {d.previsto4T != null && <><dt>130 del 4T, previsto</dt><dd>{euros(d.previsto4T)}</dd></>}
        </dl>
        {d.faltan.length > 0 && <><h4>Falta</h4><ul>{d.faltan.map((x) => <li key={x}>{x}</li>)}</ul></>}
        {d.notas.length > 0 && <><h4>Cómo se ha calculado</h4><ul>{d.notas.map((x) => <li key={x}>{x}</li>)}</ul></>}
        <small>Calculada el {diaYHora(p.calculado_at)}</small>
      </>}
      <button type="button" className="tar-boton" disabled={ocupado} onClick={alCalcular}>{ocupado ? 'Calculando…' : p ? 'Volver a calcular' : 'Calcular la pre-renta'}</button>
    </section>
  )
}
