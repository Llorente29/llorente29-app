// CRM27 · F1 · Sección «Actividad»: escribir (nota, llamada, tarea) y la línea de tiempo única por días. Es el centro de la
// ficha 360 de CRM23/24, movido aquí sin cambiar lo que hace.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckSquare, GitBranch, Mail, MessageSquare, Pin, PinOff, RefreshCw, StickyNote, Trash2 } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { borrarNota, fijarNota } from '@/modules/conta/crm/clientes/ficha/api'
import { Escribir } from '@/modules/conta/crm/clientes/ficha/Escribir'
import {
  contarMomentos, datosClave, FILTROS_TIEMPO, haceCuanto, horaMadrid, lineaDeTiempo, notaFijada, porDias, type ClaseMomento, type Momento,
} from '@/modules/conta/crm/clientes/ficha/modelo'
import { useAviso, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const ICONO: Record<ClaseMomento, typeof Mail> = { conversacion: MessageSquare, nota: StickyNote, tarea: CheckSquare, crm: RefreshCw, cambio: GitBranch }
const COLOR: Record<ClaseMomento, string> = { conversacion: 'verde', nota: 'ambar', tarea: 'violeta', crm: 'turquesa', cambio: 'gris' }

export default function SeccionActividad({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId, yo, datos: d, ahora } = ctx
  const [filtro, setFiltro] = useState<'todo' | ClaseMomento>('todo')
  const avisar = useAviso()
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const autores = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])
  const momentos = useMemo(() => lineaDeTiempo(d.actividad, d.registros, d.notas, autores), [d, autores])
  const fijada = useMemo(() => notaFijada(momentos), [momentos])
  const cuantos = useMemo(() => contarMomentos(momentos), [momentos])
  const grupos = useMemo(() => porDias(momentos.filter((m) => (filtro === 'todo' || m.clase === filtro) && m.id !== fijada?.id), ahora), [momentos, filtro, ahora, fijada])
  const clave = useMemo(() => datosClave(d.party, d.fuentes), [d])

  const sobreNota = async (m: Momento, que: 'fijar' | 'soltar' | 'borrar') => {
    if (!m.nota) return
    const nota = m.nota
    try {
      if (que === 'borrar') await borrarNota(cuenta, nota.id)
      else await fijarNota(cuenta, partyId, nota.id, que === 'fijar')
      await ctx.recargar()
      if (que === 'borrar') { avisar('Nota borrada de la ficha.'); return }
      // Fijar y soltar se deshacen con el gesto contrario, sin datos nuevos.
      avisar(que === 'fijar' ? 'Nota fijada arriba de la línea de tiempo.' : 'Nota soltada: vuelve a su día.', {
        deshacer: async () => { await fijarNota(cuenta, partyId, nota.id, que !== 'fijar'); await ctx.recargar(); return que === 'fijar' ? 'Nota soltada: vuelve a su día.' : 'Nota fijada arriba de la línea de tiempo.' },
      })
    } catch (e) {
      avisar(`No se ha podido: ${(e as Error).message}`, { mal: true })
    }
  }
  const pintar = (m: Momento, enFijada = false) => {
    const I = enFijada ? Pin : ICONO[m.clase]
    const n = m.nota
    return (
      <li key={m.id} className={`fc-momento${enFijada ? ' fc-momento-fijada' : ''}`}>
        <span className={`crm-ico crm-c-${enFijada ? 'ambar' : COLOR[m.clase]} fc-momento-ico`} aria-hidden><I size={12} /></span>
        <div className="fc-momento-texto">
          <div className="fc-momento-cab"><b>{enFijada ? `Fijada · ${m.titulo}` : m.titulo}</b>
            <span className="fc-tenue fc-der">{enFijada ? haceCuanto(m.at, ahora) : horaMadrid(m.at)}</span></div>
          {m.de && <div className="fc-tenue">{m.de}</div>}
          {m.texto && <p className={`fc-momento-cuerpo${n ? ' fc-momento-nota' : ''}`}>{m.texto}</p>}
          {n && n.tipo !== 'sistema' && (
            <div className="fc-momento-acc">
              <button className="eq-boton eq-boton-chico" onClick={() => void sobreNota(m, n.fijada ? 'soltar' : 'fijar')}>
                {n.fijada ? <><PinOff size={12} aria-hidden />Soltar</> : <><Pin size={12} aria-hidden />Fijar arriba</>}
              </button>
              {(n.autorId === yo) && (
                <button className="eq-boton eq-boton-chico" onClick={() => { if (window.confirm('¿Borrar esta nota de la ficha?')) void sobreNota(m, 'borrar') }}>
                  <Trash2 size={12} aria-hidden />Borrar
                </button>
              )}
            </div>
          )}
        </div>
      </li>
    )
  }

  return (
    <div className="fc-centro">
      <Escribir cuenta={cuenta} partyId={partyId} nombre={ctx.nombre} yo={yo} correo={clave.correos[0] ?? null} alGuardar={async () => { await ctx.recargar() }} />
      {fijada && <ul className="fc-tiempo fc-fijada" aria-label="Nota fijada">{pintar(fijada, true)}</ul>}
      <div className="cl-filtros" role="tablist" aria-label="Qué ver en la línea de tiempo">
        {FILTROS_TIEMPO.map((f) => (
          <button key={f.id} role="tab" className="eq-pestana" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>
            {f.etiqueta} <span className="eq-num">{cuantos[f.id].toLocaleString('es-ES')}</span>
          </button>
        ))}
      </div>
      {grupos.length === 0 && (
        <VacioConAccion texto={momentos.length ? 'Nada de este tipo. Prueba con «Todo».' : 'Aún no hay actividad de este cliente. Escribe la primera nota arriba.'} />
      )}
      <ol className="fc-tiempo" aria-label="Línea de tiempo">
        {grupos.map((g) => (
          <li key={g.dia}>
            <h3 className="fc-dia">{g.titulo}</h3>
            <ul>{g.momentos.map((m) => pintar(m))}</ul>
          </li>
        ))}
      </ol>
      {d.actividadTotal + d.notas.length > momentos.length && (
        <p className="fc-tenue">Se enseñan las {momentos.length.toLocaleString('es-ES')} más recientes de {(d.actividadTotal + d.notas.length).toLocaleString('es-ES')}.</p>
      )}
    </div>
  )
}
