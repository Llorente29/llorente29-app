// src/modules/conta/libros/CobrosDelMes.tsx
//
// X36 (29/11) · Los cobros del mes que no son de GoCardless, en «Qué mirar antes de sacarlo» de «Salida a ERP10», al
// lado de los de GoCardless (X33) y con las mismas palabras: el cobro por el banco (57200000 / 430 del cliente), con
// tarjeta (57200003 / 430), el abono del TPV en el banco y lo que paga una factura de antes. «Preparar» los deja por
// revisar (no sube nada). El cobro sin cliente o sin factura no lleva asiento: va a «Pendiente de revisar» con su motivo,
// arriba (regla 7), y no para el resto. Solo sale en un mes con algo que preparar.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaAsiento } from '@/config/navegacion'
import { importe } from '@/modules/conta/erp10/salida'
import { fraseDePreparar } from '@/modules/conta/erp10/qbo'
import { cobrosEnOrden, comoEstaCobro, queEsCobro, resumenCobros, type DelMesX36 } from '@/modules/conta/erp10/x36'
import { prepararCobrosX36 } from '@/modules/conta/services/erp10Service'
import { ValidarCobros } from '@/modules/conta/libros/ValidarCobros'

const dia = (f: string) => (/^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')

export function CobrosDelMes({ companyId, mes, mesTexto, quien, datos, preparado }: {
  companyId: string; mes: string; mesTexto: string; quien: string | null; datos: DelMesX36; preparado: () => void
}) {
  const [haciendo, setHaciendo] = useState(false)
  const [dicho, setDicho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [ver, setVer] = useState(false)

  const resumen = resumenCobros(datos, mesTexto)
  if (!resumen) return null
  const filas = cobrosEnOrden(datos.filas)
  const pendientes = filas.filter((f) => f.pendiente.length).length

  async function preparar() {
    setHaciendo(true); setDicho(null); setFallo(null)
    try {
      setDicho(fraseDePreparar(await prepararCobrosX36(companyId, mes, quien)))
      preparado()
    } catch (e) {
      setFallo(`No se han preparado: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setHaciendo(false)
    }
  }

  return (
    <div className={pendientes ? 'cxe-aviso' : 'cxe-nota'} role="note" data-prueba="cobros-del-mes">
      <p><strong>{resumen.fuerte}</strong> {resumen.resto}</p>
      <div className="cxe-aviso-botones">
        <button type="button" className={pendientes ? 'cxe-ambar' : 'cxe-enlace'} disabled={haciendo} onClick={() => { void preparar() }}>
          {haciendo ? 'Preparando…' : `Preparar los cobros de ${mesTexto}`}
        </button>
        {!pendientes && filas.length > 0 && <ValidarCobros companyId={companyId} mes={mes} que={'banco'} quien={quien} alAcabar={() => { preparado() }} />}
        {filas.length > 0 && <button type="button" className={pendientes ? 'cxe-ambar-sec' : 'cxe-enlace'} aria-expanded={ver} onClick={() => setVer((v) => !v)}>
          {ver ? 'Ocultar la lista' : `Ver la lista${pendientes ? ` · ${pendientes} pendientes de revisar` : ''}`}
        </button>}
      </div>
      {dicho && <p role="status" data-prueba="cobros-preparados">{dicho}</p>}
      {fallo && <p role="alert">{fallo}</p>}
      {ver && (
        <table className="cxe-hoy-tabla" aria-label="Cobros por el banco y con tarjeta">
          <thead><tr><th>Qué</th><th>Día</th><th>Cliente</th><th className="cxe-num">Importe</th><th>Cómo está</th></tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave} data-tono={f.pendiente.length ? 'ambar' : 'gris'}>
                <td>{queEsCobro(f.clase)}</td>
                <td className="cxe-num">{dia(f.fecha)}</td>
                <td title={f.concepto}>{f.nombre ?? '—'}</td>
                <td className="cxe-num">{importe(f.importe)}</td>
                <td className="cxe-hoy-estado" title={f.pendiente.join(' · ') || f.nota || undefined}>
                  {f.entryId && !f.pendiente.length && !f.nota ? <Link className="cx-enlace" to={rutaAsiento(f.entryId)}>{comoEstaCobro(f)}</Link> : comoEstaCobro(f)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
