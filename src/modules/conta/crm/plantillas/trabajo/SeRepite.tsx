// src/modules/conta/crm/plantillas/trabajo/SeRepite.tsx
//
// TRR1 · «CRM › Plantillas › Se repite»: el trabajo de cada mes y de cada trimestre, cliente a cliente. Cada fila es una plantilla de tarea con a quién le
// toca; se abre para ver la lista, crear las que tocan o dejar que se creen solas. Regla 7: salen todos los trabajos y todos los clientes. Regla 8:
// crear, deshacer y cambiar dicen en pantalla lo que han hecho, con números.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Lock, Plus, Repeat, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { Chip, Vacio } from '@/modules/conta/crm/piel/Piel'
import * as api from '@/modules/conta/crm/plantillas/trabajo/api'
import PanelTrabajo from '@/modules/conta/crm/plantillas/trabajo/PanelTrabajo'
import {
  MODOS, aQuien, cuandoVence, cuantas, diaLargo, fraseDeshecha, habitualesPorPoner, resumenDe, type Datos, type Modo, type Trabajo,
} from '@/modules/conta/crm/plantillas/trabajo/modelo'
import './trabajo.css'

type Aviso = { tono: 'ok' | 'mal'; texto: string; lote?: string }
const TONO: Record<Modo, 'azul' | 'verde' | 'gris'> = { propone: 'azul', sola: 'verde', parada: 'gris' }

export default function SeRepite({ cuenta, puede }: { cuenta: string; puede: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'trabajo-que-se-repite'], enabled: puede, queryFn: () => api.leerTrabajos(cuenta) })
  const [abierto, setAbierto] = useState<string | 'nuevo' | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: ['crm', cuenta, 'trabajo-que-se-repite'] }), qc.invalidateQueries({ queryKey: ['crm', cuenta, 'plantillas-tarea'] }),
    qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })])
  const hacer = useMutation({
    mutationFn: (f: () => Promise<Aviso>) => f(),
    onSuccess: async (a) => { await refrescar(); setAviso(a) },
    onError: (e: Error) => setAviso({ tono: 'mal', texto: e.message }),
  })
  if (!puede) return <p className="pt-nota"><Lock size={12} aria-hidden /> El trabajo que se repite lo preparan los administradores y los encargados.</p>
  if (q.isError) return <p className="pt-nota pt-mal" role="alert">{(q.error as Error).message}</p>
  if (!q.data) return <p className="pt-nota" role="status">Mirando qué le toca a cada cliente…</p>

  const d: Datos = q.data, faltan = habitualesPorPoner(d)
  const reglas = d.reglas.map((t) => ({ t, r: resumenDe(t, d.filas, d.hoy) })).sort((a, b) => b.r.tocan.length - a.r.tocan.length || (a.r.proxima?.nace ?? '9').localeCompare(b.r.proxima?.nace ?? '9') || a.t.nombre.localeCompare(b.t.nombre, 'es'))
  const poner = () => hacer.mutate(async () => {
    const { puestos, no } = await api.ponerHabituales(cuenta, faltan)
    return { tono: no.length ? 'mal' : 'ok', texto: `${puestos === 1 ? 'Puesto 1 trabajo' : `Puestos ${puestos} trabajos`}. Aún no se ha creado ninguna tarea: ábrelos y decide.${no.length ? ` No se han podido poner: ${no.join('; ')}.` : ''}` }
  })
  return (
    <>
      {aviso && (
        <div className="pt-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}><span>{aviso.texto}</span>
          {aviso.lote && <button type="button" className="trr-deshacer" disabled={hacer.isPending} onClick={() => hacer.mutate(async () => ({ tono: 'ok', texto: fraseDeshecha(await api.deshacer(cuenta, aviso.lote!)) }))}>Deshacer</button>}
          <button type="button" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}><X size={14} aria-hidden /></button>
        </div>
      )}
      {d.sin_modelos > 0 && (
        <p className="trr-ojo"><AlertTriangle size={14} aria-hidden /><span>{d.sin_modelos === d.clientes ? 'Ningún cliente activo tiene apuntado' : `${cuantas(d.sin_modelos, 'cliente activo', 'clientes activos')} de ${d.clientes.toLocaleString('es-ES')} no ${d.sin_modelos === 1 ? 'tiene' : 'tienen'} apuntado`}
          {' '}qué modelos hay que presentar, y sin eso no se crea nada de Hacienda. Se apunta en <Link to={rutaConta('crm/clientes')}>su ficha</Link>, en «Obligaciones».</span></p>
      )}
      {faltan.length > 0 && (
        <section className="pt-empezar" aria-label="Para empezar">
          <div><h2>{d.reglas.length ? `Hay ${cuantas(faltan.length, 'trabajo habitual', 'trabajos habituales')} que aún no se ${faltan.length === 1 ? 'repite' : 'repiten'}` : 'Pon a repetirse el trabajo de cada mes y de cada trimestre'}</h2>
            <p>{faltan.map((f) => f.nombre.replace(/: .*$/, '')).join(', ')}. Salen de lo que cada cliente tiene apuntado o contratado, y no se crea nada hasta que tú lo digas.</p></div>
          <button type="button" className="pt-btn pt-btn-prim" disabled={hacer.isPending} onClick={poner}>{hacer.isPending ? 'Poniéndolos…' : faltan.length === 1 ? 'Ponerlo' : `Poner los ${faltan.length}`}</button>
        </section>
      )}
      <section className="pt-bloque" aria-label="Trabajo que se repite">
        <div className="pt-bloque-cab"><span className="pt-nota">{d.reglas.length ? cuantas(d.reglas.length, 'trabajo', 'trabajos') : 'Nada se repite todavía'}</span>
          <button type="button" className="pt-btn" onClick={() => { setAviso(null); setAbierto('nuevo') }}><Plus size={14} aria-hidden /> Añadir otro</button></div>
        {!reglas.length ? <Vacio icono={Repeat} titulo="Aún no hay trabajo que se repita">{faltan.length ? 'Pon los habituales de arriba o añade el tuyo desde una plantilla.' : 'Añade el primero desde una de tus plantillas.'}</Vacio>
          : <ul className="trr-lista">{reglas.map(({ t, r }) => (
            <li key={t.id}><button type="button" onClick={() => { setAviso(null); setAbierto(t.id) }} aria-label={`Abrir ${t.nombre}`}>
              <span className="trr-que"><b>{t.nombre}</b><span>{aQuien(t, d.servicios)}; {cuandoVence(t)}</span>
                {t.plantilla_archivada && <span className="pt-mal">Su plantilla está archivada: no se crea ninguna.</span>}
                {t.ultimo_error && <span className="pt-mal">La última vez falló alguna: {t.ultimo_error}</span>}</span>
              <span className="trr-estado">{estado(t, r, d.hoy)}</span>
              <Chip tono={TONO[t.modo]}>{MODOS.find((m) => m.v === t.modo)!.et}</Chip>
            </button></li>))}</ul>}
      </section>
      {abierto && (abierto === 'nuevo' || d.reglas.some((t) => t.id === abierto)) && (
        <PanelTrabajo key={abierto} cuenta={cuenta} d={d} t={d.reglas.find((t) => t.id === abierto) ?? null} cerrar={() => setAbierto(null)}
          refrescar={refrescar} hecho={(a) => { setAbierto(null); setAviso(a) }} creado={setAbierto} />
      )}
    </>
  )
}

function estado(t: Trabajo, r: ReturnType<typeof resumenDe>, hoy: string) {
  const abiertas = t.abiertas > 0 && `${cuantas(t.abiertas, 'abierta', 'abiertas')}${t.vencidas ? `, ${cuantas(t.vencidas, 'pasada', 'pasadas')} de fecha` : ''}`
  const cabeza = r.tocan.length ? <b>{cuantas(r.tocan.length, 'por crear', 'por crear')}</b> : t.modo !== 'parada' && r.proxima ? <>{cuantas(r.proxima.n, 'tarea', 'tareas')} el {diaLargo(r.proxima.nace, hoy)}</> : null
  return cabeza ? <>{cabeza}{abiertas && <small>{abiertas}</small>}</> : abiertas ? <>{abiertas}</> : <span className="trr-tenue">Nada en los próximos 45 días</span>
}
