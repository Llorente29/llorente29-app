// src/modules/conta/crm/hoy/Repasar.tsx
//
// HOY2 · Repasar lo atrasado (Hoy, con ?ver=repasar): todo lo que lleva días, en grupos, para cerrarlo de golpe. Nada se cierra solo: lo único
// que viene marcado son los mensajes que parecen no pedir nada («gracias», «recibido»), y también esperan al botón. Se puede deshacer.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Cabecera } from '@/modules/conta/crm/piel/Piel'
import { leerDeBitrix } from '@/modules/conta/crm/hoy/api'
import { dias, diasDesde, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import { desde, DIAS_MUY_ANTIGUO, gruposDeRepaso, type GrupoRepaso, type PorRepasar } from '@/modules/conta/crm/hoy/secciones'

const TEXTO: Record<GrupoRepaso, { titulo: string; sub: string }> = {
  cortesia: { titulo: 'Parece que no hace falta contestar', sub: 'Dan las gracias, acusan recibo o son respuestas automáticas. Vienen marcados; quita los que no.' },
  mensajes: { titulo: 'Siguen esperando respuesta', sub: 'Contesta, o marca los que ya resolvisteis de otra forma. Si vuelven a escribir, salen otra vez.' },
  tareas: { titulo: 'Tareas atrasadas', sub: 'Marca las que ya están hechas.' },
  antiguas: { titulo: `Tareas de hace más de ${DIAS_MUY_ANTIGUO} días`, sub: 'Lo más probable es que ya no hagan falta. Míralas y ciérralas de una vez.' },
}
const DE_PRIMERAS = 25

export function Repasar({ cuenta, filas, cargado, deQuien, error, ocupado, ahora, nombreDe, alVolver, alAbrir, alCerrar }: {
  cuenta: string; filas: readonly FilaHoy[]; cargado: boolean; deQuien: string; error: string | null; ocupado: boolean; ahora: Date
  /** Al mirar lo de otros, de quién es cada una. */
  nombreDe: ((f: FilaHoy) => string) | null
  alVolver: () => void; alAbrir: (f: FilaHoy) => void; alCerrar: (filas: readonly FilaHoy[]) => Promise<void>
}) {
  const grupos = useMemo(() => gruposDeRepaso(filas, ahora), [filas, ahora])
  const ids = useMemo(() => filas.flatMap((f) => (f.clase === 'tarea' ? [f.id] : [])).sort(), [filas])
  const bitrixQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'de-bitrix', ids.join()], enabled: ids.length > 0, staleTime: 300_000, retry: 1, queryFn: () => leerDeBitrix(cuenta, ids), placeholderData: (antes) => antes })
  return (
    <>
      <Cabecera
        titulo={!cargado ? 'Repasar lo atrasado' : filas.length === 0 ? 'No queda nada atrasado' : `Repasar ${filas.length.toLocaleString('es-ES')} ${filas.length === 1 ? 'cosa atrasada' : 'cosas atrasadas'}`}
        sub={!cargado ? 'Leyendo…' : filas.length === 0 ? `Todo lo ${deQuien} está al día.` : `Lo ${deQuien}. Nada se cierra hasta que pulses el botón, y se puede deshacer.`}
        derecha={<button type="button" className="hoy-boton" onClick={alVolver}><ArrowLeft size={16} aria-hidden />Volver a Hoy</button>}
      />
      <div className="hoy-repaso">
        {error && <p className="hoy-falla" role="alert">{error}</p>}
        {bitrixQ.isError && <p className="hoy-falla" role="alert">No se ha podido saber cuáles vienen de Bitrix24. Si cierras una que venga de allí, también se cerrará allí.</p>}
        {grupos.map((g) => <Grupo key={g.clave} g={g} ahora={ahora} ocupado={ocupado} nombreDe={nombreDe} deBitrix={bitrixQ.data} alAbrir={alAbrir} alCerrar={alCerrar} />)}
      </div>
    </>
  )
}

function Grupo({ g, ahora, ocupado, nombreDe, deBitrix, alAbrir, alCerrar }: {
  g: PorRepasar; ahora: Date; ocupado: boolean; nombreDe: ((f: FilaHoy) => string) | null; deBitrix: ReadonlySet<string> | undefined
  alAbrir: (f: FilaHoy) => void; alCerrar: (filas: readonly FilaHoy[]) => Promise<void>
}) {
  const deFabrica = g.clave === 'cortesia'
  // Solo lo que la persona cambia: así, lo que llega nuevo sale como toca en su grupo.
  const [cambiadas, setCambiadas] = useState<ReadonlySet<string>>(new Set())
  const [todas, setTodas] = useState(false)
  const marcada = (f: FilaHoy) => cambiadas.has(f.clave) !== deFabrica
  // Solo se cierra lo que se ha podido ver: lo que aún no se ha enseñado no entra en el botón.
  const vistas = todas ? g.filas : g.filas.slice(0, DE_PRIMERAS)
  const marcadas = vistas.filter(marcada)
  const poner = (si: boolean) => setCambiadas(si === deFabrica ? new Set() : new Set(vistas.map((f) => f.clave)))
  const enBitrix = marcadas.filter((f) => deBitrix?.has(f.id)).length
  const t = TEXTO[g.clave]
  return (
    <section className="hoy-caja" aria-label={t.titulo} data-prueba={`repasar-${g.clave}`}>
      <header className="hoy-grupo">
        <div><h2>{t.titulo} · {g.filas.length.toLocaleString('es-ES')}</h2><p className="hoy-nota">{t.sub}</p>
          {enBitrix > 0 && <p className="hoy-nota hoy-ojo">{enBitrix === 1 ? 'Una de las marcadas viene' : `${enBitrix} de las marcadas vienen`} de Bitrix24: también se {enBitrix === 1 ? 'cerrará' : 'cerrarán'} allí.</p>}</div>
        <button type="button" className={`hoy-boton${marcadas.length ? ' hoy-boton-accion' : ''}`} disabled={ocupado || marcadas.length === 0} onClick={() => void alCerrar(marcadas).then(() => setCambiadas(new Set()))}>
          {marcadas.length === 0 ? 'Marca las que cierras' : marcadas.length === 1 ? 'Cerrar la marcada' : `Cerrar las ${marcadas.length.toLocaleString('es-ES')} marcadas`}</button>
      </header>
      <label className="hoy-marcar"><input type="checkbox" checked={marcadas.length === vistas.length} onChange={(e) => poner(e.target.checked)} />Marcar {vistas.length < g.filas.length ? `las ${vistas.length} que se ven` : 'todas'}</label>
      <ul className="hoy-lista">
        {vistas.map((f) => {
          const c = f.conversacion, texto = (c?.ultimo_texto || c?.ultimo_asunto || '').replace(/\s+/g, ' ').trim().slice(0, 160)
          return (
            <li key={f.clave} className="hoy-repaso-fila">
              <label>
                <input type="checkbox" checked={marcada(f)} onChange={() => setCambiadas((x) => { const y = new Set(x); if (!y.delete(f.clave)) y.add(f.clave); return y })} />
                <span className="hoy-fila-texto">
                  <span className="hoy-fila-titulo">{f.clase === 'mensaje' ? f.nombre : f.titulo}</span>
                  <span className="hoy-fila-detalle">{[texto ? `«${texto}»` : f.detalle, `hace ${dias(diasDesde(desde(f)!, ahora))}`, deBitrix?.has(f.id) ? 'de Bitrix24' : null, nombreDe?.(f)].filter(Boolean).join(' · ')}</span>
                </span>
              </label>
              <button type="button" className="hoy-boton" onClick={() => alAbrir(f)}>Ver</button>
            </li>
          )
        })}
      </ul>
      {vistas.length < g.filas.length && <button type="button" className="hoy-mas" onClick={() => setTodas(true)}>Ver las {g.filas.length.toLocaleString('es-ES')}</button>}
    </section>
  )
}
