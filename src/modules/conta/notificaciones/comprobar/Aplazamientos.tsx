// src/modules/conta/notificaciones/comprobar/Aplazamientos.tsx
//
// CMP1 · Los aplazamientos de todos los clientes, con el saldo del banco: qué cuota no llega, cuál no se ve pagada y qué falta por saber. Se
// mira al abrir el buzón (el número va en su botón). No avisa a nadie y no mueve dinero.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AvisoHecho, Boton, Chip, Dialogo } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import type { Hacer } from '../api'
import { apuntarTarea, leerAplazamientos } from './api'
import { CUOTA, estadoCuota, euros, falta, urgentes, type Aplazamientos as Datos, type Cuota } from './modelo'
import './comprobar.css'

export function Aplazamientos({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const [ver, setVer] = useState(false)
  const q = useQuery({ queryKey: ['cyn-aplazamientos', cuenta], queryFn: () => leerAplazamientos(cuenta), staleTime: 60_000 })
  const n = q.data ? urgentes(q.data) : 0
  return (
    <>
      <Boton onClick={() => setVer(true)}>{n ? `Aplazamientos · ${n}` : 'Aplazamientos'}</Boton>
      {ver && <Dialogo lateral titulo="Aplazamientos" alCerrar={() => setVer(false)}>
        {q.isError && <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>}
        {!q.data && !q.isError && <p>Leyendo los aplazamientos…</p>}
        {q.data && <Lista a={q.data} apuntar={(c, detalle) => void hacer(() => apuntarTarea(cuenta, c.party_id, `Cuota aplazada del ${fecha(c.fecha)} · ${c.nombre} · ${c.cliente}`, detalle, [], q.data!.hoy))} ocupado={ocupado} />}
      </Dialogo>}
    </>
  )
}

function queDice(c: Cuota, hoy: string): string {
  const e = estadoCuota(c, hoy), saldo = c.saldo_el ? `Saldo de ${euros(c.saldo)} el ${fecha(c.saldo_el)}${c.antes > 0 ? `, y antes salen otras cuotas por ${euros(c.antes)}` : ''}.` : ''
  switch (e) {
    case 'pagada': return `Cargo visto en el banco el ${fecha(c.cargo!)}.`
    case 'sin_cargo': return `Venció el ${fecha(c.fecha)} y no se ve ningún cargo de ese importe. Si no se pagó, se puede perder el aplazamiento.`
    case 'sin_mirar': return 'El extracto del banco todavía no llega a esos días.'
    case 'sin_banco': return 'No hay saldo del banco en Sumied: no se puede saber si llega.'
    case 'sin_saldo': return `Faltan ${euros(falta(c))}. ${saldo}`
    case 'antiguo': return `${saldo} Es de hace más de una semana: actualiza el banco.`
    default: return saldo
  }
}

function Lista({ a, apuntar, ocupado }: { a: Datos; apuntar: (c: Cuota, detalle: string) => void; ocupado: boolean }) {
  const n = urgentes(a)
  if (!a.cuotas.length && !a.sin_cuadro.length) return <p>Ningún cliente tiene un aplazamiento apuntado con cuotas de los últimos 45 días o los próximos 60. Se apunta en la contabilidad del cliente, en Bancos › Préstamos, subiendo el cuadro.</p>
  return (
    <>
      <p><strong>{n === 0 ? 'Ninguna cuota pide nada hoy.' : n === 1 ? 'Una cuota pide que la mires.' : `${n} cuotas piden que las mires.`}</strong> Las de los últimos 45 días y los próximos 60.</p>
      <ul className="cmp-lista">{a.cuotas.map((c, i) => { const e = estadoCuota(c, a.hoy); return (
        <li key={`${c.contrato}-${c.fecha}-${i}`}>
          <span className="cmp-linea"><strong>{c.cliente}</strong><Chip tono={CUOTA[e].tono}>{CUOTA[e].nombre}</Chip></span>
          <span className="cmp-linea"><span>{fecha(c.fecha)} · {c.nombre}</span><b className="cmp-num">{euros(c.importe)}</b></span>
          <small>{queDice(c, a.hoy)}</small>
          {(e === 'sin_saldo' || e === 'sin_cargo') && <span><Boton variante="enlace" disabled={ocupado} onClick={() => apuntar(c, `Cuota de ${euros(c.importe)}. ${queDice(c, a.hoy)}`)}>Apuntarme la tarea</Boton></span>}
        </li>) })}</ul>
      {a.sin_cuadro.length > 0 && <div className="nbz-bloque"><h3>Sin cuadro de cuotas</h3><p>{a.sin_cuadro.map((s) => `${s.cliente} · ${s.nombre}`).join('\n')}</p><p>Sube su cuadro en Bancos › Préstamos y se vigilan aquí.</p></div>}
    </>
  )
}
