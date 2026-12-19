// src/modules/conta/gestoria/r21/ListoFacturar.tsx
//
// QF1 · La bandeja «Listo para facturar» de Facturar el mes: por cada cobro de GoCardless del mes (leído o previsto por su suscripción),
// si la factura saldría sola o por qué no, y cómo se arregla. SOLO LEE (conta-qbo-listo-facturar, la misma regla que apunta lo cobrado).
// Plegada y sin leer nada hasta que se pulsa: no suma peso a la pantalla.

import { useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { leerListoFacturar, type RespuestaListo } from './datosListo'

const ETIQUETA: Record<string, string> = {
  sin_ficha: 'Sin ficha', dos_fichas: 'Cliente en dos fichas', sin_numero: 'Ficha sin número', sin_nif: 'Sin NIF', sin_direccion: 'Sin dirección',
  sin_concepto: 'Sin concepto', sin_texto: 'Sin texto', no_cuadra: 'No cuadra con el 21 %', no_cobrado: 'No cobrado', retencion: 'Retención distinta', sin_correo: 'Sin correo', otro: 'Otro',
}

export function ListoFacturar({ company, mes }: { company: string; mes: string }) {
  const [r, setR] = useState<RespuestaListo | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pulsar = async () => {
    setOcupado(true); setError(null)
    try { setR(await leerListoFacturar(company, mes)) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const bloqueados = r?.items.filter((i) => !i.entra) ?? []
  return (
    <section aria-label="Listo para facturar" style={{ margin: '12px 0', padding: 12, border: '1px solid var(--borde, #ddd)', borderRadius: 8 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Listo para facturar</strong>
        <button type="button" onClick={() => void pulsar()} disabled={ocupado}>{ocupado ? 'Comprobando…' : r ? 'Volver a comprobar' : 'Comprobar si todo entra solo'}</button>
        {r && (
          <span>
            {r.resumen.bloqueados === 0
              ? `Todo en orden: ${r.resumen.entran} cobros entrarían solos (${euros(r.resumen.totalCentEntran)}).`
              : `${r.resumen.bloqueados} sin entrar (${euros(r.resumen.totalCentBloqueados)}); ${r.resumen.entran} entran solos (${euros(r.resumen.totalCentEntran)}).`}
          </span>
        )}
      </div>
      {error && <p role="alert" style={{ color: '#b00020' }}>{error}</p>}
      {r && bloqueados.length > 0 && (
        <table style={{ width: '100%', marginTop: 8, borderCollapse: 'collapse' }}>
          <thead><tr><th align="left">Cliente</th><th align="left">Concepto</th><th align="right">Importe</th><th align="left">Qué pasa</th><th align="left">Cómo se arregla</th></tr></thead>
          <tbody>
            {bloqueados.map((i) => (
              <tr key={i.clave}>
                <td>{i.nombre ?? 'Sin ficha'}{i.origen === 'prevista' ? ' (previsto)' : ''}</td><td>{i.concepto ?? ''}</td><td align="right">{euros(i.totalCent)}</td>
                <td><strong>{ETIQUETA[i.categoria ?? 'otro']}</strong> · {i.motivo}</td><td>{i.arreglo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
