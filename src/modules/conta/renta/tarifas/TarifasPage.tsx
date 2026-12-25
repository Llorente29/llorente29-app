// src/modules/conta/renta/tarifas/TarifasPage.tsx
//
// REN15 · Las tarifas de Renta (/conta/renta/tarifas): lo que cuesta cada renta, con IVA, hasta el día de reservar y después. Se cambian aquí; el precio de una
// renta suelta se cambia en su panel. No cobra ni avisa a nadie.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { ejerciciosParaElegir, leerEjercicio } from '@/modules/conta/renta/mesa/modelo'
import SoloQuienLlevaRenta from '@/modules/conta/renta/mesa/SoloQuienLlevaRenta'
import { useHacer } from '@/modules/conta/renta/mesa/useHacer'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import * as api from './api'
import { aBorrador, CLASES, cuantasDe, diaLargo, leerBorrador, PRIMERO_CON_TARIFAS, sonIguales, type Borrador, type Clase, type Cuando, type PrecioRenta, type TarifaLeida } from './modelo'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/renta/inicio/inicio.css'
import './tarifas.css'

export default function TarifasPage() {
  const { accountId: cuenta } = useCuentaConta()
  return <MarcoRenta actual="tarifas">{cuenta ? <SoloQuienLlevaRenta key={cuenta} cuenta={cuenta}><Tarifas cuenta={cuenta} /></SoloQuienLlevaRenta> : <p className="mesa-aparte">Cargando la cuenta…</p>}</MarcoRenta>
}

function Tarifas({ cuenta }: { cuenta: string }) {
  const [params, setParams] = useSearchParams()
  const ahora = useMemo(() => new Date(), [])
  const ejercicio = Math.max(leerEjercicio(params.get('ano'), ahora), PRIMERO_CON_TARIFAS)
  const { hacer, ocupado, tostada, callar } = useHacer(cuenta)
  const tarifaQ = useQuery({ queryKey: [...claveRenta(cuenta), 'tarifa', ejercicio], queryFn: () => api.leerTarifa(cuenta, ejercicio) })
  const preciosQ = useQuery({ queryKey: [...claveRenta(cuenta), 'precios', ejercicio], queryFn: () => api.leerPrecios(cuenta, ejercicio) })
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000 })
  const t = tarifaQ.data, quien = t?.guardada_por ? personasQ.data?.find((p) => p.user_id === t.guardada_por)?.nombre : null
  const error = (tarifaQ.error ?? preciosQ.error) as Error | null

  return (
    <div className="rin rtf">
      <header className="rtf-cabeza">
        <div><h1>Tarifas de la Renta {ejercicio}</h1>
          <p>Precios con IVA. {!t ? '' : t.de === 'guardada' ? `Cambiados el ${diaLargo(t.guardada_at!.slice(0, 10))}${quien ? ` por ${quien}` : ''}.` : t.de === 'anterior' ? 'Son los del año anterior: revísalos y guárdalos.' : 'Son los de partida: nadie los ha cambiado aún.'}</p></div>
        <select className="tar-select" aria-label="Ejercicio" value={ejercicio} onChange={(e) => setParams((p) => { const x = new URLSearchParams(p); x.set('ano', e.target.value); return x }, { replace: true })}>
          {ejerciciosParaElegir([ejercicio], ahora).filter((e) => e >= PRIMERO_CON_TARIFAS).map((e) => <option key={e} value={e}>Ejercicio {e}</option>)}
        </select>
      </header>
      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error.message}</div>}
      {tarifaQ.isPending && <p className="rin-nada">Cargando las tarifas…</p>}
      {t && <Tabla key={`${ejercicio}-${t.guardada_at ?? t.de}`} t={t} ejercicio={ejercicio} precios={preciosQ.data ?? null} ocupado={ocupado}
        alGuardar={(x) => hacer(async () => { await api.guardarTarifa(cuenta, ejercicio, x, t.guardada_at ?? null); return `Guardadas las tarifas de la Renta ${ejercicio}.` })} />}
      <div className="tar tar3-encima">{tostada && <Tostada tostada={tostada} cerrar={callar} />}</div>
    </div>
  )
}

function Tabla({ t, ejercicio, precios, ocupado, alGuardar }: { t: TarifaLeida; ejercicio: number; precios: PrecioRenta[] | null; ocupado: boolean; alGuardar: (x: Parameters<typeof api.guardarTarifa>[2]) => Promise<boolean> }) {
  const [b, setB] = useState<Borrador>(() => aBorrador(t))
  const [error, setError] = useState<string | null>(null)
  const leido = leerBorrador(b, ejercicio), cambiado = 'error' in leido || !sonIguales(leido.tarifa, t)
  const n = precios && cuantasDe(precios)
  const poner = (x: Partial<Borrador>) => { setB({ ...b, ...x }); setError(null) }
  const precio = (c: Clase, k: Cuando, v: string) => poner({ precios: { ...b.precios, [c]: { ...b.precios[c], [k]: v } } })
  const enviar = () => {
    if (ocupado) return
    if ('error' in leido) return setError(leido.error)
    void alGuardar(leido.tarifa)
  }
  const cuadro = (c: Clase, nombre: string, k: Cuando) => (
    <label className="rtf-euros"><input className="tar-input" inputMode="decimal" autoComplete="off" aria-label={`${nombre}, ${k === 'reserva' ? 'reservando' : 'después'}`} value={b.precios[c][k]} onChange={(e) => precio(c, k, e.target.value)} /><span aria-hidden>€</span></label>
  )
  return (
    <form className="rin-caja rtf-caja" aria-label="Tarifas" onSubmit={(e) => { e.preventDefault(); enviar() }}>
      <label className="rtf-dia"><span>Último día para reservar</span><input className="tar-input" type="date" value={b.reservaHasta} onChange={(e) => poner({ reservaHasta: e.target.value })} /><small>Cuenta el día en que el cliente queda confirmado.</small></label>
      <table className="rtf-tabla">
        <thead><tr><th scope="col">Quién</th><th scope="col">Reservando</th><th scope="col">Después</th><th scope="col">Rentas</th></tr></thead>
        <tbody>
          {CLASES.map((c) => (
            <tr key={c.clave}><th scope="row">{c.nombre}<small>{c.ayuda}</small></th><td data-que="Reservando">{cuadro(c.clave, c.nombre, 'reserva')}</td><td data-que="Después">{cuadro(c.clave, c.nombre, 'despues')}</td><td data-que="Rentas">{n ? (n.por[c.clave] ?? 0).toLocaleString('es-ES') : '…'}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="tar-gris">Quien cumple dos casos paga el precio más alto.</p>
      <div className="rtf-mas">
        <label><span>Si es conjunta, se suman</span><span className="rtf-euros"><input className="tar-input" inputMode="decimal" autoComplete="off" value={b.conjunta} onChange={(e) => poner({ conjunta: e.target.value })} /><span aria-hidden>€</span></span></label>
        <label><span>Descuento de la segunda renta de la familia y las siguientes</span><span className="rtf-euros"><input className="tar-input" inputMode="numeric" autoComplete="off" value={b.familia} onChange={(e) => poner({ familia: e.target.value })} /><span aria-hidden>%</span></span></label>
      </div>
      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
      <footer>
        <button type="submit" className="tar-boton ren-boton principal" disabled={ocupado || (!cambiado && t.de === 'guardada')}>{ocupado ? 'Guardando…' : 'Guardar las tarifas'}</button>
        {cambiado && <button type="button" className="tar-boton ren-boton" disabled={ocupado} onClick={() => { setB(aBorrador(t)); setError(null) }}>Dejarlas como estaban</button>}
        <p className="tar-gris">El cambio vale para las rentas sin precio a mano.{n && n.fijas > 0 && ` ${n.fijas === 1 ? 'Hay 1 con precio a mano, que no se mueve' : `Hay ${n.fijas.toLocaleString('es-ES')} con precio a mano, que no se mueven`}.`}{n && n.sinPrecio > 0 && ` ${n.sinPrecio === 1 ? 'A 1 renta le falta el precio: se pone en su panel' : `A ${n.sinPrecio.toLocaleString('es-ES')} rentas les falta el precio: se pone en su panel`}.`}</p>
      </footer>
    </form>
  )
}
