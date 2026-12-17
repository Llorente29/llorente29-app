// C7b · «Notas de cargo» de la ficha: nota, mes, importe, estado, factura y lo que debe. La marca «Factura pendiente» sale en la
// fila; con más de un día hábil de retraso, también un aviso arriba.
// C7b3 · «Añadir cargo»: un cargo extra contra el mandato que el cliente ya tiene. Va a la nota del primer mes sin nota emitida;
// no cobra nada: la nota se aprueba y sale con los cerrojos de siempre (Revisar el cobro).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { rutaCobroGestoria } from '@/config/navegacion'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, TablaFicha, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useNotasFicha } from '@/modules/conta/crm/clientes/ficha/datosNotasFicha'
import { anadirCargoExtra, quitarCargoExtra, useCargosExtra } from '@/modules/conta/crm/clientes/ficha/datosCargoExtra'
import { cargosVivos, centimosDe, desgloseCargo } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { deudaCent, estadoNota, facturaPendiente, facturaTarde, importeNota, mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionNotasCargo({ ctx }: { ctx: ContextoFicha }) {
  const q = useNotasFicha(ctx.cuenta, ctx.partyId)
  const extrasQ = useCargosExtra(ctx.cuenta, ctx.partyId)
  const qc = useQueryClient()
  const avisar = useAviso()
  const [abierto, setAbierto] = useState(false)
  const [concepto, setConcepto] = useState('')
  const [base, setBase] = useState('')
  const [iva, setIva] = useState('21')
  const [conRet, setConRet] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const hoy = hoyEnMadrid(ctx.ahora)
  const empresa = ctx.paga.data?.fila.empresaId ?? null
  if (q.isLoading) return <Esqueleto filas={3} etiqueta="Cargando las notas de cargo…" />
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  const notas = q.data ?? []
  const tarde = notas.filter((n) => facturaTarde(n, hoy))
  const debe = deudaCent(notas)
  const extras = cargosVivos(extrasQ.data ?? [])
  // Un cargo se puede quitar mientras la nota de su mes no esté emitida (con número).
  const mesesEmitidos = new Set(notas.filter((n) => n.estado !== 'preparado' || n.numero).map((n) => n.mes))

  const baseCent = centimosDe(base)
  const ivaPct = iva.trim() === '' ? null : Number(iva.replace(',', '.'))
  const ivaBien = ivaPct != null && Number.isFinite(ivaPct) && ivaPct >= 0 && ivaPct <= 100
  const previa = baseCent != null && ivaBien ? desgloseCargo(baseCent, ivaPct, 0) : null
  const puede = !!empresa && concepto.trim() !== '' && baseCent != null && ivaBien && !ocupado

  const refrescar = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['ficha-cargos-extra', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['ficha-notas-cargo', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['ficha-conversacion-cobro', ctx.cuenta, ctx.partyId] }),
    ])
  }
  const guardar = async () => {
    if (!puede || !empresa || baseCent == null) return
    setOcupado(true); setFallo(null)
    try {
      const r = await anadirCargoExtra(empresa, ctx.partyId, concepto.trim(), baseCent, ivaPct, conRet)
      avisar(r.frase)
      setConcepto(''); setBase(''); setAbierto(false)
      await refrescar()
    } catch (e) {
      setFallo(`No se ha añadido el cargo: ${(e as Error).message}`)
    } finally {
      setOcupado(false)
    }
  }
  const quitar = async (id: string, texto: string) => {
    if (!window.confirm(`¿Quitar el cargo «${texto}» de la nota?`)) return
    try {
      const r = await quitarCargoExtra(id, null)
      avisar(r.frase)
      await refrescar()
    } catch (e) {
      avisar(`No se ha podido quitar: ${(e as Error).message}`, { mal: true })
    }
  }

  return (
    <>
      <div className="fc-serv-cab">
        <button type="button" className="eq-boton eq-boton-chico" aria-expanded={abierto} disabled={!empresa} onClick={() => setAbierto((a) => !a)}
          title={empresa ? undefined : 'Este cliente aún no tiene una empresa de cobro: no hay contra qué cargar.'}>
          <Plus size={13} aria-hidden /> Añadir cargo
        </button>
      </div>
      {abierto && (
        <form className="crm-tarjeta fc-esc" aria-label="Añadir cargo" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          <p className="fc-tenue">Un cargo extra se suma a la nota del primer mes sin nota emitida, contra el mandato que el cliente ya tiene. No se cobra hasta que apruebas la nota en «Revisar el cobro».</p>
          <input className="fc-esc-caja fc-esc-linea" value={concepto} maxLength={200} onChange={(e) => setConcepto(e.target.value)} aria-label="Concepto del cargo" placeholder="Concepto (sale en la factura)" />
          <label>Base (€) <input className="fc-esc-caja" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} aria-label="Base del cargo en euros" placeholder="50,00" /></label>{' '}
          <label>IVA (%) <input className="fc-esc-caja" inputMode="decimal" value={iva} onChange={(e) => setIva(e.target.value)} aria-label="IVA del cargo" size={4} /></label>{' '}
          <label><input type="checkbox" checked={conRet} onChange={(e) => setConRet(e.target.checked)} /> Con la retención de su ficha (si la tiene)</label>
          {previa && <p className="fc-tenue" role="status">Base {eur2(previa.baseCent)} + IVA {eur2(previa.ivaCent)} = {eur2(previa.totalCent)}{conRet ? ', menos la retención de su ficha si la tiene' : ''}.</p>}
          {fallo && <p className="eq-error" role="alert">{fallo}</p>}
          <button type="submit" className="eq-boton" disabled={!puede}>{ocupado ? 'Añadiendo…' : 'Añadir cargo'}</button>
        </form>
      )}
      {extras.length > 0 && (
        <ul className="fc-serv-detalle" aria-label="Cargos extra">
          {extras.map((x) => (
            <li key={x.id}>
              Cargo extra · {mesLargo(x.mes)} · {x.concepto} · {eur2(x.totalCent)}{' '}
              {mesesEmitidos.has(x.mes)
                ? <Chip tono="cielo">En una nota emitida</Chip>
                : <><Chip tono="ambar">Por aprobar en la nota</Chip>{' '}<button type="button" className="eq-boton eq-boton-chico" onClick={() => void quitar(x.id, x.concepto)}>Quitar</button></>}
            </li>
          ))}
        </ul>
      )}
      {tarde.length > 0 && (
        <p className="eq-error" role="alert">
          {tarde.length === 1 ? `La nota ${tarde[0].numero} está cobrada y lleva más de un día hábil sin factura.` : `${tarde.length} notas cobradas llevan más de un día hábil sin factura.`}
        </p>
      )}
      {notas.length === 0 ? <p className="fc-tenue">Este cliente no tiene notas de cargo emitidas.</p> : (
        <>
          <TablaFicha etiqueta="Notas de cargo" filas={notas} clave={(n) => n.id} baja={(n) => n.estado === 'cancelado'}
            columnas={[
              { id: 'nota', titulo: 'Nota', tipo: 'texto', valor: (n) => n.numero },
              { id: 'mes', titulo: 'Mes', tipo: 'texto', valor: (n) => mesLargo(n.mes) },
              { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (n) => eur2(importeNota(n)) },
              { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (n) => estadoNota(n).texto, tono: (n) => estadoNota(n).tono },
              { id: 'factura', titulo: 'Factura', tipo: 'texto', valor: (n) => n.invoiceId ? 'Emitida' : facturaPendiente(n) ? <Chip tono={facturaTarde(n, hoy) ? 'rojo' : 'ambar'}>Factura pendiente</Chip> : '—' },
            ]} />
          <p className="fc-serv-detalle">
            {debe > 0 ? `Debe ahora ${eur2(debe)} en notas devueltas. ` : 'No debe nada en notas. '}
            <Link to={rutaCobroGestoria()}>Ver el Cuadre del cobro</Link>
          </p>
        </>
      )}
    </>
  )
}
