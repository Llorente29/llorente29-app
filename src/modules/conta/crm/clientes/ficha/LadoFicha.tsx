// src/modules/conta/crm/clientes/ficha/LadoFicha.tsx
//
// FD6 · La columna derecha de la ficha (definición §4.16): Siguiente paso (con «Sugeridas por lo que pasa en la ficha»),
// Quién lo lleva y En Bitrix24 (solo lectura). Escribe solo con lo que ya existe: conta_crm_cliente_tarea (crear) y el cambio de
// estado de la tarea (hecha / deshacer). En Bitrix24 no se escribe nunca. El «Resumen IA» no se pinta hasta F10 (§4.16).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { cambiarTarea } from '@/modules/conta/crm/tareas/api'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import { crearTareaDelCliente, leerUltimoCambioBitrix } from '@/modules/conta/crm/clientes/ficha/api'
import { diaMadrid, fraseBitrix, relacionesPorResolver, resumenBitrix, sugeridas, tareasAbiertas, vencida, type Sugerida } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/ladoFicha.css'

interface Props { ctx: ContextoFicha; responsable: string | null; enlaceCrm: string | null }
type Aviso = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

export function LadoFicha({ ctx, responsable, enlaceCrm }: Props) {
  const { cuenta, partyId, yo, datos: d, ahora } = ctx
  const { persona } = useEquipo(cuenta)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [nueva, setNueva] = useState<string | null>(null)
  const abiertas = tareasAbiertas(d.tareas)
  const hoy = hoyEnMadrid(ahora)
  const sug = sugeridas({
    revisar: !!d.estado?.revisar, revisarPorque: d.estado?.porque, devueltos: ctx.paga.data ? ctx.paga.data.fila.devueltos.length : null,
    activas: ctx.resumen ? ctx.resumen.activas : null, proximo: ctx.resumen?.proximo ?? null, relaciones: relacionesPorResolver(d.duplicados),
    abiertas: d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada').map((t) => t.titulo), hoy,
  })
  const bitrix = resumenBitrix(d.fuentes)
  const cambioQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-bitrix-cambio', partyId, d.fuentes.length], enabled: bitrix.hay, staleTime: 300_000, retry: false,
    queryFn: () => leerUltimoCambioBitrix(cuenta, d.fuentes) })

  const nombreDe = (id: string | null | undefined) => (id ? persona(id)?.nombre ?? null : null)
  const fallo = (e: unknown) => setAviso({ ok: false, texto: `No se ha guardado: ${(e as Error).message}` })

  const hecha = async (id: string, titulo: string) => {
    setOcupado(id); setAviso(null)
    try {
      await cambiarTarea(id, { estado: 'hecha' })
      await ctx.recargar()
      setAviso({ ok: true, texto: `Hecha: «${titulo}».`, deshacer: async () => { await cambiarTarea(id, { estado: 'pendiente' }); await ctx.recargar(); setAviso({ ok: true, texto: `Reabierta: «${titulo}».` }) } })
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const crear = async (clave: string, titulo: string, vence: string | null) => {
    if (!titulo.trim() || ocupado) return
    setOcupado(clave); setAviso(null)
    try {
      const id = await crearTareaDelCliente(cuenta, partyId, { titulo: titulo.trim().slice(0, 200), responsable_id: yo ?? undefined, vence_at: deCampoFecha(vence ?? '') ?? undefined })
      await ctx.recargar()
      const quien = nombreDe(yo) ?? 'ti'
      setNueva(null)
      setAviso({ ok: true, texto: `Tarea creada para ${quien}${vence ? ` · vence el ${diaCorto(vence)}` : ''}: «${titulo.trim().slice(0, 80)}».`,
        deshacer: async () => { await cambiarTarea(id, { estado: 'cancelada' }); await ctx.recargar(); setAviso({ ok: true, texto: 'Tarea cancelada.' }) } })
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const deshacer = async () => { const f = aviso?.deshacer; if (!f) return; try { await f() } catch (e) { fallo(e) } }

  return (
    <aside className="fc-lado" aria-label="Siguiente paso, responsables y Bitrix24">
      <section className="crm-tarjeta fc-panel" aria-label="Siguiente paso">
        <header className="fc-panel-cab"><b>Siguiente paso</b>
          <button className="cl-enlace fc-der" onClick={() => setNueva(nueva === null ? '' : null)} aria-expanded={nueva !== null}>＋ Tarea</button></header>
        {nueva !== null && (
          <input className="fc-esc-campo fc-lado-nueva" autoFocus maxLength={200} value={nueva} onChange={(e) => setNueva(e.target.value)} aria-label="Qué hay que hacer con este cliente"
            placeholder="Qué hay que hacer… (Intro para crearla)" onKeyDown={(e) => { if (e.key === 'Enter') void crear('nueva', nueva, null); if (e.key === 'Escape') setNueva(null) }} />
        )}
        {abiertas.length === 0 && <p className="fc-tenue">Sin tareas abiertas</p>}
        <ul className="fc-lista">
          {abiertas.map((t) => {
            const roja = !!t.vence_at && vencida(t.vence_at, ahora)
            const quien = nombreDe(t.responsable_id)
            return (
              <li key={t.id} className="fc-lado-tarea">
                <input type="checkbox" checked={false} disabled={ocupado === t.id} onChange={() => void hecha(t.id, t.titulo)} aria-label={`Marcar hecha: ${t.titulo}`} />
                <span className="fc-lado-tarea-texto"><span>{t.titulo}</span>
                  <span className="fc-tenue">{t.vence_at && <span className={roja ? 'fc-rojo' : ''}>{roja ? 'vencida el' : 'vence'} {diaMadrid(t.vence_at)}</span>}{t.vence_at && quien ? ' · ' : ''}{quien}</span></span>
              </li>
            )
          })}
        </ul>
        {sug.length > 0 && (
          <div className="fc-lado-sug">
            <span className="fc-tenue">Sugeridas por lo que pasa en la ficha</span>
            {sug.map((s: Sugerida) => (
              <div key={s.clave} className="fc-lado-sugerida">
                <span className="fc-lado-tarea-texto"><span>{s.titulo}</span><span className="fc-tenue">{s.porque}</span></span>
                <button className="eq-boton eq-boton-chico" disabled={ocupado === s.clave} onClick={() => void crear(s.clave, s.titulo, s.vence)}>Crear</button>
              </div>
            ))}
          </div>
        )}
        {aviso && (
          <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}
            {aviso.ok && aviso.deshacer && <> <button className="cl-enlace" onClick={() => void deshacer()}>Deshacer</button></>}</p>
        )}
      </section>

      <section className="crm-tarjeta fc-panel" aria-label="Quién lo lleva">
        <header className="fc-panel-cab"><b>Quién lo lleva</b></header>
        {responsable
          ? <div className="fc-lado-fila"><span className={`eq-cara eq-cara-${colorDe(responsable)} fc-pildora-cara`} aria-hidden>{iniciales(responsable)}</span><span>{responsable}</span><span className="fc-tenue fc-der">Bitrix24</span></div>
          : <p className="fc-tenue">Sin responsable visible</p>}
      </section>

      <section className="crm-tarjeta fc-panel fc-bitrix" aria-label="En Bitrix24, solo lectura">
        <header className="fc-panel-cab"><RefreshCw size={15} aria-hidden /><b>En Bitrix24</b><Chip tono="turquesa">solo lectura</Chip>
          {enlaceCrm && <a className="cl-enlace fc-der" href={enlaceCrm} target="_blank" rel="noreferrer noopener">Abrir</a>}</header>
        {bitrix.hay ? (
          <>
            <p className="fc-lado-bitrix">{fraseBitrix(bitrix)}</p>
            {cambioQ.data && <p className="fc-tenue">Último cambio allí: {diaMadrid(cambioQ.data)}</p>}
            <p className="fc-tenue">Sumied lo lee cada 10 minutos y nunca escribe en él.</p>
          </>
        ) : <p className="fc-tenue">Este cliente no tiene ficha en Bitrix24.</p>}
      </section>
    </aside>
  )
}
