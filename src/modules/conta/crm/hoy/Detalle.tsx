// src/modules/conta/crm/hoy/Detalle.tsx
//
// CRM12 · Lo que hay que hacer con una fila de Hoy, sin salir: marcar la tarea, contestar el mensaje o poner el siguiente paso.
// HOY2 · Se abre debajo de su fila (antes, en un panel a la derecha que en el móvil quedaba al final). Una tarea nacida de un mensaje que
// espera lleva las dos cosas.
import { useState } from 'react'
import { ArrowRight, CalendarClock, CheckCircle2, ExternalLink, Kanban, MessageCircle, Send, User, Wallet } from 'lucide-react'
import { guardarBorrador, leerBorradorEntero, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { NOMBRE_CANAL } from '@/modules/conta/crm/web/canales'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Atributo } from '@/modules/conta/crm/piel/Piel'
import { euros, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'

export function Detalle({ almacen, cuenta, fila, responsable, ocupado, pasoRef, respuestaRef, alHecha, alAbrir, alAbrirConversacion, alPoner, alContestar }: {
  fila: FilaHoy; responsable: { persona: PersonaEquipo | null; nombre: string | null }; ocupado: boolean
  pasoRef: React.RefObject<HTMLInputElement | null>; respuestaRef: React.RefObject<HTMLTextAreaElement | null>
  alHecha: () => void; alAbrir: () => void; alAbrirConversacion: () => void; alPoner: (t: string) => Promise<boolean>; alContestar: (t: string) => Promise<boolean>
  almacen: Almacen | null; cuenta: string
}) {
  // CRM P4 · El mismo borrador que en la bandeja: lo escrito aquí se guarda y vuelve (también tras «Deshacer»).
  const conv = fila.conversacion?.id ?? null
  const [texto, setTexto] = useState(() => (conv ? leerBorradorEntero(almacen, cuenta, conv).texto : ''))
  const escribir = (v: string) => {
    setTexto(v)
    if (conv) { const e = leerBorradorEntero(almacen, cuenta, conv); guardarBorrador(almacen, cuenta, conv, v, Date.now(), { cc: e.cc, cco: e.cco }) }
  }
  const f = fila
  const c = f.conversacion
  const ficha = f.ficha
  return (
    <div className="hoy-detalle">
      <div className="hoy-atributos">
        <Atributo icono={User} nombre="Quién lo lleva">
          {responsable.nombre ? <><Cara persona={responsable.persona} nombre={responsable.nombre} tam={18} titulo={false} />{responsable.nombre}{f.responsableBitrix && !f.responsableId ? ' (en Bitrix24)' : ''}</> : <span className="hoy-tenue">Sin responsable</span>}
        </Atributo>
        {f.tarea && <Atributo icono={CalendarClock} nombre="Vence">{f.meta}</Atributo>}
        {c && <Atributo icono={MessageCircle} nombre="Canal">{NOMBRE_CANAL[c.canal]} · {c.contacto}{f.clase === 'mensaje' ? ` · ${f.meta.toLowerCase()}` : ''}</Atributo>}
        {ficha && <Atributo icono={Kanban} nombre="Dónde está">{[ficha.embudo, ficha.paso].filter(Boolean).join(' › ') || ficha.objeto} · {f.meta}</Atributo>}
        {f.importe != null && <Atributo icono={Wallet} nombre="Importe">{euros(f.importe)}</Atributo>}
      </div>

      {f.clase === 'tarea' && (
        <div className="hoy-acciones">
          <button type="button" className="hoy-boton hoy-boton-accion" disabled={ocupado} onClick={alHecha}><CheckCircle2 size={16} aria-hidden />Marcar como hecha<kbd>E</kbd></button>
          <button type="button" className="hoy-boton" onClick={alAbrir}>Abrir la tarea<ArrowRight size={14} aria-hidden /></button>
        </div>
      )}

      {c && (
        <div className="hoy-acciones">
          {(c.ultimo_texto || c.ultimo_asunto) && c.ultimo_direccion === 'entrada' && (
            <div className="hoy-burbuja">{c.ultimo_asunto && <b>{c.ultimo_asunto}</b>}{c.ultimo_texto && <span>{c.ultimo_texto.slice(0, 400)}</span>}</div>
          )}
          {c.registro_id ? (
            <form onSubmit={(e) => { e.preventDefault(); void alContestar(texto).then((ok) => { if (ok) setTexto('') }) }}>
              <textarea ref={respuestaRef} value={texto} onChange={(e) => escribir(e.target.value)} rows={3}
                placeholder={`Contesta aquí mismo por ${c.canal === 'correo' ? 'correo' : c.canal === 'web' ? 'el chat de la web' : 'WhatsApp'}…`} aria-label="Respuesta" />
              <div className="hoy-fila-botones">
                <button type="button" className="hoy-boton" onClick={alAbrirConversacion}>Abrir conversación</button>
                <button type="submit" className="hoy-boton hoy-boton-accion" disabled={ocupado || !texto.trim()}><Send size={14} aria-hidden />Enviar</button>
              </div>
            </form>
          ) : (
            <>
              <p className="hoy-nota">Aún no tiene ficha: ábrela en la bandeja para clasificarla y contestar.</p>
              <button type="button" className="hoy-boton hoy-boton-accion" onClick={alAbrirConversacion}>Abrir conversación<ArrowRight size={14} aria-hidden /></button>
            </>
          )}
        </div>
      )}

      {ficha && (
        <div className="hoy-acciones">
          <p className="hoy-nota">Una ficha sin siguiente paso se acaba perdiendo. Escríbelo y se crea la tarea para mañana a las 9:00.</p>
          <form className="hoy-fila-botones" onSubmit={(e) => { e.preventDefault(); void alPoner(texto).then((ok) => { if (ok) setTexto('') }) }}>
            <input ref={pasoRef} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: llamar para ver si decide" aria-label="Siguiente paso" />
            <button type="submit" className="hoy-boton hoy-boton-accion" disabled={ocupado || !texto.trim()}>Poner</button>
          </form>
          {ficha.externo_crm === 'bitrix24' && (
            <p className="hoy-nota">Copiada de Bitrix24: sus datos se ven aquí y no se cambian; el siguiente paso queda en Sumied.
              {ficha.externo_url && <> <a className="hoy-enlace" href={ficha.externo_url} target="_blank" rel="noreferrer">Verla en Bitrix24<ExternalLink size={12} aria-hidden /></a></>}</p>
          )}
        </div>
      )}
    </div>
  )
}
