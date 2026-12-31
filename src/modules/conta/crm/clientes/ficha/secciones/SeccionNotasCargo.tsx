// C7b · «Notas de cargo» de la ficha: nota, mes, importe, estado, factura y lo que debe. La marca «Factura pendiente» sale en la
// fila; si ya pasó el día en que debía salir, también un aviso arriba.
// C7b3 · «Añadir cargo»: un cargo extra contra el mandato que el cliente ya tiene. Se elige el mes en que entra
// (la misma regla que «Trabajo extra»: useMesDelCobro); no cobra nada: la nota se aprueba y sale con los cerrojos de siempre (Revisar el cobro).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { rutaCobroGestoria } from '@/config/navegacion'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, TablaFicha, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import ElegirMes from '@/modules/conta/crm/clientes/ficha/ElegirMes'
import { useMesDelCobro } from '@/modules/conta/crm/clientes/ficha/useMesDelCobro'
import { useNotasFicha } from '@/modules/conta/crm/clientes/ficha/datosNotasFicha'
import { anadirCargoExtra, quitarCargoExtra, useCargosExtra } from '@/modules/conta/crm/clientes/ficha/datosCargoExtra'
import { useMediosExtra } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { pideVistoBueno } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { cargosVivos, centimosDe, desgloseCargo, estadoCargo } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { deudaCent, estadoNota, facturaPendiente, facturaTarde, importeNota, mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import '@/modules/conta/crm/clientes/ficha/trabajoExtra.css'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export default function SeccionNotasCargo({ ctx }: { ctx: ContextoFicha }) {
  const q = useNotasFicha(ctx.cuenta, ctx.partyId)
  const extrasQ = useCargosExtra(ctx.cuenta, ctx.partyId)
  const qc = useQueryClient()
  const avisar = useAviso()
  const [abierto, setAbierto] = useState(false)
  const [concepto, setConcepto] = useState('')
  const [base, setBase] = useState('')
  const [conRet, setConRet] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const hoy = hoyEnMadrid(ctx.ahora)
  const empresa = ctx.paga.data?.fila.empresaId ?? null
  const mes = useMesDelCobro({ cuenta: ctx.cuenta, empresa, partyId: ctx.partyId, abierto, medio: 'domiciliacion', plazos: 1 })
  const medios = useMediosExtra(empresa, ctx.partyId)
  if (q.isLoading) return <Esqueleto filas={3} etiqueta="Cargando las notas de cargo…" />
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  const notas = q.data ?? []
  const tarde = notas.filter((n) => facturaTarde(n, hoy))
  const debe = deudaCent(notas)
  const extras = cargosVivos(extrasQ.data ?? [])
  // Un cargo se puede quitar mientras la nota de su mes no esté emitida (con número).
  const mesesEmitidos = new Set(notas.filter((n) => n.estado !== 'preparado' || n.numero).map((n) => n.mes))

  const baseCent = centimosDe(base)
  // El IVA es el de la empresa (lo pone el servidor); la vista previa usa el 21 % solo como referencia.
  const previa = baseCent != null ? desgloseCargo(baseCent, 21, 0) : null
  // No lleva servicio del catálogo: donde hay autorizados, siempre pide su visto bueno (lo decide el servidor).
  const visto = !!medios.data && pideVistoBueno(null, 0, medios.data.umbral_visto_bueno_cent, medios.data.hay_aprobadores)
  const puede = !!empresa && concepto.trim() !== '' && baseCent != null && mes.vale && !ocupado

  const refrescar = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['ficha-cargos-extra', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['ficha-notas-cargo', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['ficha-conversacion-cobro', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['ficha-trabajos-extra', ctx.cuenta, ctx.partyId] }),
      qc.invalidateQueries({ queryKey: ['trabajos-extra-por-aprobar'] }),
      qc.invalidateQueries({ queryKey: ['ficha-calendario-cobro', ctx.cuenta, empresa, ctx.partyId] }),
    ])
  }
  const guardar = async () => {
    if (!puede || !empresa || baseCent == null || !mes.primerMes) return
    const yaNo = mes.yaNoVale()
    if (yaNo) { setFallo(`No se ha añadido el cargo: ${yaNo}`); return }
    setOcupado(true); setFallo(null)
    try {
      const r = await anadirCargoExtra(empresa, ctx.partyId, concepto.trim(), baseCent, null, conRet, mes.primerMes)
      avisar(r.estado_aprobacion === 'pendiente' ? `${r.frase} Cuando se apruebe, entra en ${mesLargo(r.mes)} o, si ya no llega, en el siguiente mes sin cobrar.` : r.frase)
      setConcepto(''); setBase(''); mes.elegir(null); setAbierto(false)
      await refrescar()
    } catch (e) {
      // Si se cortó la respuesta, la base pudo guardarlo: se vuelve a leer la lista para no añadirlo dos veces.
      setFallo(`No consta que se haya añadido: ${(e as Error).message} Antes de repetirlo, mira si ya sale en la lista de abajo.`)
      await refrescar()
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
        <div className="fc-trabajo-extra">
        <form className="crm-tarjeta fc-esc" aria-label="Añadir cargo" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          <p className="fc-tenue">Un cargo extra se suma a la nota del mes que elijas, contra el mandato que el cliente ya tiene. No se cobra hasta que apruebas la nota en «Revisar el cobro».</p>
          <input className="fc-esc-caja fc-esc-linea" value={concepto} maxLength={200} onChange={(e) => setConcepto(e.target.value)} aria-label="Concepto del cargo" placeholder="Concepto (sale en la factura)" />
          <label>Base (€) <input className="fc-esc-caja" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} aria-label="Base del cargo en euros" placeholder="50,00" /></label>{' '}
          <label><input type="checkbox" checked={conRet} onChange={(e) => setConRet(e.target.checked)} /> Con la retención de su ficha (si la tiene)</label>
          <ElegirMes mes={mes} />
          {previa && <p className="fc-tenue" role="status">Base {eur2(previa.baseCent)} + el IVA de la empresa (por ejemplo, {eur2(previa.ivaCent)} al 21 %){conRet ? ', menos la retención de su ficha si la tiene' : ''}.</p>}
          {mes.vale && (
            <p className="fc-tenue" role="status">
              {!medios.data ? 'Entra (si hay autorizados, antes pide su visto bueno)' : visto ? 'Pide el visto bueno de un autorizado; con él, entra' : 'Entra'} en la nota de {mesLargo(mes.suyos.meses[0].mes)}, que se carga el {diaMes(mes.suyos.meses[0].cargoEl)}.{visto ? ' Si lo da tarde, pasa al siguiente mes sin cobrar.' : ''}
              {mes.reaprobar.length > 0 ? ` El cobro de ${mesLargo(mes.reaprobar[0].mes)} ya está aprobado: al añadirlo, hay que volver a aprobarlo.` : ''}
            </p>
          )}
          {fallo && <p className="eq-error" role="alert">{fallo}</p>}
          <button type="submit" className="eq-boton" disabled={!puede}>{ocupado ? 'Añadiendo…' : 'Añadir cargo'}</button>
        </form>
        </div>
      )}
      {extras.length > 0 && (
        <ul className="fc-serv-detalle" aria-label="Cargos extra">
          {extras.map((x) => (
            <li key={x.id}>
              Cargo extra · {mesLargo(x.mes)} · {x.concepto} · {eur2(x.totalCent)}{' '}
              <Chip tono={estadoCargo(x, mesesEmitidos).tono}>{estadoCargo(x, mesesEmitidos).texto}</Chip>
              {!mesesEmitidos.has(x.mes) && <>{' '}<button type="button" className="eq-boton eq-boton-chico" onClick={() => void quitar(x.id, x.concepto)}>Quitar</button></>}
            </li>
          ))}
        </ul>
      )}
      {tarde.length > 0 && (
        <p className="eq-error" role="alert">
          {tarde.length === 1 ? `La nota ${tarde[0].numero} está cobrada y ya pasó el día en que debía salir su factura.` : `${tarde.length} notas cobradas ya pasaron el día en que debía salir su factura.`}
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
