// src/modules/conta/libros/TraidaSolaErp10.tsx
//
// ESP6 · Cómo va «Lo que se mete en ERP10 entra solo en Sumied», en el paso 3 de «Salida a ERP10»: cuándo ha mirado, y lo que no ha entrado solo, con
// su porqué y su importe (la cifra de arriba es lo que suma la lista). Con la traída sola apagada no enseña nada. Se enciende en Ajustes.

import { useEffect, useState } from 'react'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { importe } from '@/modules/conta/erp10/salida'
import { queEsTexto } from '@/modules/conta/lib/traer/loNuevo'
import { comoVa, tituloRetenidos, type TraidaSola } from '@/modules/conta/erp10/traidaSola'
import { leerTraidaSola } from '@/modules/conta/services/traidaSolaService'

export function TraidaSolaErp10({ companyId }: { companyId: string }) {
  const [t, setT] = useState<TraidaSola | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    leerTraidaSola(companyId).then((x) => { if (vivo) { setT(x); setFallo(null) } }, (e: unknown) => { if (vivo) { setT(null); setFallo(e instanceof Error ? e.message : String(e)) } })
    return () => { vivo = false }
  }, [companyId])

  if (fallo) return <p className="cxe-pie-gris" role="note">No he podido leer si lo de ERP10 entra solo: {fallo}</p>
  if (!t?.encendida) return null
  const { titulo, total } = tituloRetenidos(t.retenidos)
  return (
    <div className={`cxe-nuevo${t.error || t.retenidos.length ? ' cxe-nuevo-mal' : ''} cxe-nuevo-lista`} role="region" aria-label="Lo que entra solo de ERP10" data-prueba="traida-sola">
      <p className="cxe-nuevo-titulo"><strong>Lo que se mete en ERP10 entra solo en Sumied.</strong> <span className="cxe-pie-gris">{comoVa(t)}</span></p>
      {t.retenidos.length > 0 && (
        <>
          <p className="cxe-nuevo-nota"><strong>{titulo}: {importe(total)} €.</strong> Si es nuevo de verdad, se mete abajo con «Traer lo nuevo de ERP10».</p>
          <div className="cxe-nuevo-rueda">
            <table className="cxe-tabla cxe-sub" aria-label="Lo que no ha entrado solo">
              <thead><tr><th>Fecha</th><th>En ERP10</th><th>Qué es</th><th>Por qué no ha entrado</th><th className="cxe-num">Importe</th></tr></thead>
              <tbody>
                {t.retenidos.map((r) => (
                  <tr key={r.clave} data-prueba="traida-sola-retenido">
                    <td>{fechaLarga(r.fecha)}</td>
                    <td>{r.numero}</td>
                    <td>{r.que ? queEsTexto[r.que] : 'Asiento'}{r.factura ? ` ${r.factura}` : ''}{r.tercero ? <span className="cxe-pie-gris"> · {r.tercero}</span> : null}</td>
                    <td>{r.motivo}</td>
                    <td className="cxe-num">{importe(r.importe)} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
