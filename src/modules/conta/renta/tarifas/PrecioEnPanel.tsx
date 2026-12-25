// src/modules/conta/renta/tarifas/PrecioEnPanel.tsx
//
// REN15 · En el panel de una renta: lo que cuesta, de dónde sale y cambiarlo. Uno puesto a mano no se mueve aunque cambien las tarifas.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import { nombreDe, type RentaMesa } from '@/modules/conta/renta/mesa/modelo'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import * as api from './api'
import { aTexto, CLASES, conEuro, desglose, diaLargo, leerPrecio, nombreClase, type Clase, type PrecioRenta } from './modelo'

export default function PrecioEnPanel({ cuenta, r, ejercicio, ocupado, hacer }: { cuenta: string; r: RentaMesa; ejercicio: number; ocupado: boolean; hacer: Hacer }) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'precio', r.id], queryFn: () => api.leerPrecioDe(cuenta, ejercicio, r.id) })
  const [cambiando, setCambiando] = useState(false)
  const p = q.data
  return (
    <section className="mesa-familia mesa-precio" aria-label="Precio">
      <h3>Precio</h3>
      {q.isPending && <p className="tar-gris">Leyendo…</p>}
      {q.isError && <p className="tar-error" role="alert">{(q.error as Error).message}</p>}
      {p && !cambiando && <>
        {p.total_cents === null ? <p>Tiene algo que Sumied no calcula: el precio lo pones tú.</p> : <p className="mesa-total"><b>{conEuro(p.total_cents)}</b> con IVA</p>}
        {p.fijo_cents !== null && <p className="tar-gris">Puesto a mano{p.motivo ? `: ${p.motivo}` : ''}. No se mueve aunque cambien las tarifas.</p>}
        {desglose(p).length > 1 && <dl>{desglose(p).map((l) => <div key={l.que}><dt>{l.que}</dt><dd>{l.cents < 0 ? `−${conEuro(-l.cents)}` : conEuro(l.cents)}</dd></div>)}</dl>}
        {p.fijo_cents === null && !p.a_mano && <p className="tar-gris">{desglose(p).length > 1 ? '' : `${nombreClase(p.clase)}. `}{p.reservada ? 'Precio por reservar pronto' : `Precio normal, por confirmarse el ${diaLargo(p.dia)}`}.</p>}
        <button type="button" className="tar-boton" disabled={ocupado} onClick={() => setCambiando(true)}>{p.total_cents === null ? 'Poner el precio' : 'Cambiar el precio'}</button>
      </>}
      {p && cambiando && <Cambiar p={p} ocupado={ocupado} cerrar={() => setCambiando(false)}
        alGuardar={(x) => hacer(async () => { await api.ponerPrecio(r.id, x); const y = await api.leerPrecioDe(cuenta, ejercicio, r.id); return y?.total_cents == null ? `Guardado el precio de ${nombreDe(r)}.` : `La renta de ${nombreDe(r)} cuesta ${conEuro(y.total_cents)}.` })} />}
    </section>
  )
}

function Cambiar({ p, ocupado, alGuardar, cerrar }: { p: PrecioRenta; ocupado: boolean; alGuardar: (x: Parameters<typeof api.ponerPrecio>[1]) => Promise<boolean>; cerrar: () => void }) {
  const [clase, setClase] = useState<Clase | ''>(p.cambiado_at && p.clase !== p.propuesta ? p.clase : '')
  const [familia, setFamilia] = useState(p.familia)
  const [aMano, setAMano] = useState(p.fijo_cents !== null || p.a_mano)
  const [importe, setImporte] = useState(p.fijo_cents !== null ? aTexto(p.fijo_cents) : '')
  const [motivo, setMotivo] = useState(p.motivo ?? '')
  const [error, setError] = useState<string | null>(null)
  const enviar = async () => {
    if (ocupado) return
    const fijo = aMano ? leerPrecio(importe) : null
    if (aMano && fijo === null) return setError('Escribe el precio, de 0 a 10.000 €, por ejemplo 80 o 80,50.')
    if (await alGuardar({ clase: clase || null, familia, fijo, motivo })) cerrar()
  }
  return (
    <form className="mesa-cambiar" aria-label="Cambiar el precio" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
      <label className="tn-campo"><span>Qué tarifa le toca</span>
        <select className="tar-select" value={clase} onChange={(e) => setClase(e.target.value as Clase | '')} disabled={aMano}>
          <option value="">La que propone Sumied: {nombreClase(p.propuesta).toLowerCase()}</option>
          {CLASES.map((c) => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}
        </select></label>
      <label className="mesa-marca"><input type="checkbox" checked={familia} disabled={aMano} onChange={(e) => setFamilia(e.target.checked)} />Es la segunda renta de su familia, o una más</label>
      <label className="mesa-marca"><input type="checkbox" checked={aMano} onChange={(e) => { setAMano(e.target.checked); setError(null) }} />Poner el precio a mano</label>
      {aMano && <>
        <label className="tn-campo"><span>Precio con IVA, en euros</span><input className="tar-input" inputMode="decimal" autoComplete="off" value={importe} onChange={(e) => { setImporte(e.target.value); setError(null) }} /></label>
        <label className="tn-campo"><span>Por qué (opcional)</span><input className="tar-input" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
      </>}
      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
      <div className="mesa-botones"><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar el precio'}</button><button type="button" className="tar-boton" disabled={ocupado} onClick={cerrar}>Dejarlo como está</button></div>
    </form>
  )
}
