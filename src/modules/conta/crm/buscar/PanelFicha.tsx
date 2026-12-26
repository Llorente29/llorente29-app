// src/modules/conta/crm/buscar/PanelFicha.tsx
//
// CRM14 · Una ficha abierta al lado, sin salir de la pantalla en la que se está (desde el buscador). Lo que hace falta
// para decidir el siguiente paso: dónde está (embudo y paso), cuánto vale, de quién es, cómo localizar al cliente, sus
// tareas y sus conversaciones. Las copiadas de Bitrix24 se leen aquí y se cambian en Bitrix24 (solo lectura, mapa del
// CRM). La ficha 360 completa es el módulo «Fichas» del mapa; esto es su primera parte, la de leer.
//
// A la derecha en ordenador; a pantalla entera en el móvil. Esc o la X lo cierran.
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Banknote, CheckCircle2, ExternalLink, Hash, Kanban, Mail, Phone, User, X } from 'lucide-react'
import IconoCanal from '@/modules/conta/crm/web/IconoCanal'
import { ConCara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { personaDeUsuario } from '@/modules/conta/crm/equipo/modelo'
import { Atributo, Chip, Ico } from '@/modules/conta/crm/piel/Piel'
import { useForma } from '@/modules/conta/crm/piel/forma'
import { estaAbierta, plazo } from '@/modules/conta/crm/tareas/modelo'
import { nombrePlazo } from '@/modules/conta/crm/buscar/modelo'
import { conversacionesDeFicha, leerFicha, leerNombres, tareasDeFicha } from '@/modules/conta/crm/buscar/api'
import { BandaSuspendido } from '@/modules/conta/crm/suspension/BandaSuspendido'

const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 })

export default function PanelFicha({ cuenta, id, base, equipo, alCerrar }: {
  cuenta: string; id: string; base: string; equipo: readonly PersonaEquipo[]; alCerrar: () => void
}) {
  const [forma] = useForma()
  const cerrar = useRef<HTMLButtonElement>(null)
  useEffect(() => { cerrar.current?.focus() }, [id])

  const fichaQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'ficha', id], queryFn: () => leerFicha(cuenta, id) })
  const nombres = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'nombres'], queryFn: () => leerNombres(cuenta), staleTime: 10 * 60_000 })
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'ficha', id, 'tareas'], queryFn: () => tareasDeFicha(cuenta, id) })
  const convQ = useQuery({ queryKey: ['crm', cuenta, 'buscar', 'ficha', id, 'conversaciones'], queryFn: () => conversacionesDeFicha(cuenta, id) })

  const f = fichaQ.data
  const paso = f?.paso_id ? nombres.data?.pasos.get(f.paso_id) : undefined
  const embudo = f?.embudo_id ? nombres.data?.embudos.get(f.embudo_id) : paso ? nombres.data?.embudos.get(paso.embudo_id) : undefined
  const objeto = f?.objeto_id ? nombres.data?.objetos.get(f.objeto_id) : undefined
  const deBitrix = f?.externo_crm === 'bitrix24'
  const abiertas = (tareasQ.data ?? []).filter((t) => estaAbierta(t.estado))

  return createPortal(
    <div className="cx"><div className="crm-piel crm-flotante" data-tema={forma.tema} data-densidad={forma.densidad}>
      <div className="eq-velo" onClick={alCerrar}>
        <aside className="eq-panel bus-ficha" role="dialog" aria-modal="true" aria-label={`Ficha de ${f?.titulo ?? 'la ficha'}`}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); alCerrar() } }}>
          <button ref={cerrar} className="eq-panel-cerrar" onClick={alCerrar} aria-label="Cerrar la ficha"><X size={18} /></button>

          {fichaQ.isLoading && <p className="bus-ficha-nota">Leyendo la ficha…</p>}
          {fichaQ.isError && <p className="bus-falla" role="alert">{(fichaQ.error as Error).message}</p>}
          {fichaQ.isSuccess && !f && <p className="bus-ficha-nota">Esta ficha ya no existe o no tienes permiso para verla.</p>}

          {f && (
            <>
              <header className="bus-ficha-cabeza">
                <Ico icono={Kanban} color="violeta" grande />
                <div>
                  <h2>{f.titulo || 'Ficha sin nombre'}</h2>
                  <div className="bus-ficha-chips">
                    {objeto && <Chip tono="violeta">{objeto}</Chip>}
                    {deBitrix && <Chip tono="turquesa">De Bitrix24 · solo lectura</Chip>}
                    {f.archivado_at && <Chip tono="gris">Archivada</Chip>}
                    {f.externo_borrado_at && <Chip tono="gris">Borrada en Bitrix24</Chip>}
                    {paso?.cierre && <Chip tono={paso.cierre === 'ganado' ? 'verde' : 'gris'}>{paso.cierre === 'ganado' ? 'Ganada' : 'Perdida'}</Chip>}
                  </div>
                </div>
              </header>

              {/* SUS1 · Si el cliente de esta ficha está suspendido por impago, la banda roja va lo primero. */}
              <BandaSuspendido cuenta={cuenta} registroId={f.id} />

              <div className="bus-ficha-cuerpo">
                <div className="bus-ficha-atributos">
                  <Atributo icono={Kanban} nombre="Dónde está">{[embudo, paso?.nombre].filter(Boolean).join(' · ') || 'Sin embudo'}</Atributo>
                  <Atributo icono={Banknote} nombre="Importe">{f.importe ? euros(Number(f.importe)) : 'Sin importe'}</Atributo>
                  <Atributo icono={User} nombre="Responsable"><ConCara persona={personaDeUsuario(equipo, f.responsable_id)} /></Atributo>
                  <Atributo icono={Phone} nombre="Teléfono">{f.telefono ? <a href={telefonoParaLlamar(f.telefono)}>{telefonoBonito(f.telefono)}</a> : 'Sin teléfono'}</Atributo>
                  <Atributo icono={Mail} nombre="Correo">{f.correo ? <a href={`mailto:${f.correo}`}>{f.correo}</a> : 'Sin correo'}</Atributo>
                  {f.nif && <Atributo icono={Hash} nombre="NIF">{f.nif}</Atributo>}
                </div>

                <section className="bus-ficha-bloque" aria-label="Tareas abiertas">
                  <h3>Tareas abiertas <span className="bus-num">{tareasQ.isSuccess ? abiertas.length : ''}</span></h3>
                  {tareasQ.isLoading && <p className="bus-ficha-nota">Leyendo…</p>}
                  {tareasQ.isError && <p className="bus-falla" role="alert">{(tareasQ.error as Error).message}</p>}
                  {tareasQ.isSuccess && !abiertas.length && <p className="bus-ficha-nota">Ninguna: esta ficha no tiene siguiente paso.</p>}
                  {abiertas.map((t) => (
                    <Link key={t.id} to={`${base}/crm/tareas?tarea=${t.id}`} className="bus-ficha-fila" onClick={alCerrar}>
                      <CheckCircle2 size={14} aria-hidden /><span className="bus-ficha-fila-t">{t.titulo}</span>
                      <span className="bus-op-der">{nombrePlazo(plazo(t))}</span>
                    </Link>
                  ))}
                </section>

                <section className="bus-ficha-bloque" aria-label="Conversaciones">
                  <h3>Conversaciones <span className="bus-num">{convQ.isSuccess ? convQ.data.length : ''}</span></h3>
                  {convQ.isLoading && <p className="bus-ficha-nota">Leyendo…</p>}
                  {convQ.isError && <p className="bus-falla" role="alert">{(convQ.error as Error).message}</p>}
                  {convQ.isSuccess && !convQ.data.length && <p className="bus-ficha-nota">Ninguna conversación con esta ficha.</p>}
                  {(convQ.data ?? []).map((c) => (
                    <Link key={c.id} to={`${base}/crm?conversacion=${c.id}`} className="bus-ficha-fila" onClick={alCerrar}>
                      <IconoCanal canal={c.canal} size={14} />
                      <span className="bus-ficha-fila-t">{c.nombre || c.contacto}</span>
                      <span className="bus-op-der">{c.estado === 'sin_contestar' ? 'Sin contestar' : c.estado === 'cerrada' ? 'Cerrada' : 'Contestada'}</span>
                    </Link>
                  ))}
                </section>

                {deBitrix && (
                  <p className="bus-ficha-nota">
                    Copiada de Bitrix24: aquí se ve igual que una propia, pero se cambia en Bitrix24.{' '}
                    {f.externo_url && <a href={f.externo_url} target="_blank" rel="noreferrer">Verla en Bitrix24 <ExternalLink size={12} aria-hidden /></a>}
                  </p>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div></div>,
    document.body,
  )
}
