// src/modules/conta/estimacion/Ajustes130Page.tsx
//
// ENT1 (19/12) · Ficheros › Generales › «Existencias» y Obligaciones › Modelos › Pagos fraccionados › «Ajustes del 130».
// Es el bloque «Modelo 130» que vivía al fondo de Ajustes › Tu empresa (debajo de todas las actividades, donde nadie lo
// encontraba): la amortización del año, las existencias iniciales y finales (EXI1), el rendimiento de 2025 y la Renta de
// referencia. Mismo componente, ahora con su pantalla y su botón (regla 50). Solo con estimación directa: en módulos no hay 130.

import { Ajustes130 } from './Ajustes130'
import { esEstimacion } from './regimen'
import { SinEstimacion } from './SinEstimacion'
import { useEstimacion } from './useEstimacion'
import './estimacion.css'

export default function Ajustes130Page() {
  const e = useEstimacion('gastos')
  if (e.error) return <div className="au"><div className="au-caja au-error" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{e.error}</div></div></div>
  if (e.datos && !esEstimacion(e.datos.regimen)) return <SinEstimacion que="Existencias y ajustes del 130" />
  if (!e.datos || !e.accountId || !e.companyId) return <div className="au"><p className="au-nota">Leyendo…</p></div>
  if (e.datos.regimen === 'objetiva') {
    return <div className="au"><div className="au-caja" data-tono="info" role="status"><span className="au-ic">i</span><div>Esta empresa tributa por <b>módulos</b>: no tiene 130, y las existencias no entran en su cálculo.</div></div></div>
  }
  return (
    <div className="au">
      <section className="au-ventana" aria-label="Existencias y ajustes del 130">
        <header className="au-cab"><h1>Existencias y ajustes del 130</h1></header>
        <div style={{ padding: '10px 16px 14px' }}>
          <Ajustes130 accountId={e.accountId} companyId={e.companyId} actividades={e.datos.actividades} />
        </div>
      </section>
    </div>
  )
}
