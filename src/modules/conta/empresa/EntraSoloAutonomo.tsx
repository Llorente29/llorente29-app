// src/modules/conta/empresa/EntraSoloAutonomo.tsx
//
// TLA1 · «Lo que se mete en ERP10 entra solo en Sumied», para los autónomos, en Ajustes › Salida a ERP10. Un interruptor para todos los del despacho; debajo,
// cómo va este y lo que no puede entrar solo, con su porqué y su importe (la cifra de arriba es lo que suma la lista).

import { useState } from 'react'
import { Resultado } from '@/modules/conta/empresa/campos'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { importe } from '@/modules/conta/erp10/salida'
import { comoVaLibros, type TraidaLibros } from '@/modules/conta/erp10/traidaLibros'
import { ponerTraidaLibros } from '@/modules/conta/services/traidaLibrosService'

export function EntraSoloAutonomo({ companyId, nombre, t, alCambiar }: { companyId: string; nombre: string | null; t: TraidaLibros; alCambiar: () => void }) {
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  async function cambiar(encender: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await ponerTraidaLibros(companyId, encender ? 'encendido' : 'apagado', nombre))
      alCambiar()
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  const total = Math.round(t.retenidos.reduce((s, r) => s + r.importe * 100, 0)) / 100
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }} data-prueba="entra-solo-autonomos">
      <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" role="switch" checked={t.modo === 'encendido'} disabled={ocupado} aria-describedby="entra-solo-autonomos-ayuda" onChange={(e) => { void cambiar(e.target.checked) }} />
        <span className="cx-etiqueta" style={{ margin: 0 }}>Lo que se mete en ERP10 entra solo en Sumied, en todos los autónomos ({t.cuantos})</span>
      </label>
      <p className="cx-ayuda" id="entra-solo-autonomos-ayuda" style={{ margin: 0 }}>
        Encendido, Sumied mira los libros de ERP10 durante el día y mete lo que no tenía, sin repetir lo que salió de aquí. Lo de un trimestre ya presentado,
        o lo que se parece a algo que ya está, no entra: avisa por correo y sale aquí. Se guarda al pulsarlo. {comoVaLibros(t)}
      </p>
      {t.modo !== 'apagado' && t.retenidos.length > 0 && (
        <>
          <p className="cx-ayuda" style={{ margin: 0 }}>
            <strong>{t.retenidos.length === 1 ? 'Hay 1 documento de ERP10 que no puede entrar solo' : `Hay ${t.retenidos.length} documentos de ERP10 que no pueden entrar solos`}: {importe(total)} €.</strong>{' '}
            Si tienen que entrar, se meten con «Traer de ERP10».
          </p>
          <div className="cxe-nuevo-rueda">
            <table className="cxe-tabla cxe-sub" aria-label="Lo que no puede entrar solo">
              <thead><tr><th>Fecha</th><th>N.º en ERP10</th><th>Qué es</th><th>Por qué no ha entrado</th><th className="cxe-num">Importe</th></tr></thead>
              <tbody>
                {t.retenidos.map((r) => (
                  <tr key={r.clave} data-prueba="entra-solo-retenido">
                    <td>{r.fecha ? fechaLarga(r.fecha) : 'Sin fecha'}</td>
                    <td>{r.numero}</td>
                    <td>{r.que}{r.tercero ? <span className="cxe-pie-gris"> · {r.tercero}</span> : null}</td>
                    <td>{r.motivo}</td>
                    <td className="cxe-num">{importe(r.importe)} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}
