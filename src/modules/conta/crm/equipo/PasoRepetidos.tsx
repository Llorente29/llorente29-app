// src/modules/conta/crm/equipo/PasoRepetidos.tsx
//
// CRMORG5 · PR B · El paso extra «Repetidos» de «Montar el organigrama»: solo sale si hay la misma persona dos veces.
// Cada caso, con su recuento y un botón; el resultado, en pantalla y con contenido (regla 8). Nunca se tocan accesos,
// roles ni usuarios: «Unir» solo junta lo del CRM (lo hacen conta_crm_reparto_unir_usuarios, conta_crm_reparto_casar y
// conta_crm_persona_unir, que funden las fichas).

import { useState } from 'react'
import { CheckCircle2, Link2, Users } from 'lucide-react'
import { casar, unirUsuarios } from '@/modules/conta/crm/reparto/api'
import { unirFicha } from '@/modules/conta/crm/equipo/api'
import { recuentoDe, type Repetido } from '@/modules/conta/crm/equipo/repetidos'

export default function PasoRepetidos({ cuenta, lista, alCambiar }: { cuenta: string; lista: Repetido[]; alCambiar: () => void }) {
  const [hechos, setHechos] = useState<{ clave: string; frase: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState<string | null>(null)

  const unir = async (r: Repetido) => {
    setEnviando(r.clave); setError(null)
    try {
      let frases: string[] = []
      if (r.tipo === 'usuarios') {
        // De uno en uno: cada «Unir en…» deja su recuento.
        for (const u of r.seUnen) frases = [...frases, (await unirUsuarios(cuenta, u.user_id, r.queda.user_id)).frase]
      } else if (r.tipo === 'bitrix') {
        frases = [(await casar(cuenta, r.bitrix_id, r.usuario.user_id)).frase]
      } else {
        frases = [(await unirFicha(cuenta, r.persona_id, r.a.clave)).frase]
      }
      setHechos((h) => [...h, { clave: r.clave, frase: frases.join(' ') }])
      alCambiar()
    } catch (e) { setError((e as Error).message) } finally { setEnviando(null) }
  }

  return (
    <section className="mnt-seccion" aria-labelledby="mnt-t0">
      <h2 id="mnt-t0">Repetidos</h2>
      <p className="mnt-ayuda">La misma persona sale dos veces. Únelas antes de montar: lo del CRM (tareas, fichas, clientes y su ficha del equipo) pasa a la que se queda. Sus accesos y sus usuarios no se tocan.</p>
      {error && <p className="eq-error" role="alert">No se ha unido: {error}</p>}
      {hechos.map((h) => <p key={h.clave} className="eq-hecho" role="status"><CheckCircle2 size={16} aria-hidden /><span>{h.frase}</span></p>)}
      {lista.length === 0 ? <p className="mnt-ayuda">Ya no queda ninguno repetido.</p> : (
        <ul className="mnt-repes">
          {lista.map((r) => (
            <li key={r.clave} aria-label={titulo(r)}>
              <span className="mnt-repe-ico" aria-hidden>{r.tipo === 'usuarios' ? <Users size={16} /> : <Link2 size={16} />}</span>
              <span className="mnt-repe-texto"><b>{titulo(r)}</b><small>{detalle(r)}</small></span>
              <button type="button" className="org-btn org-btn-azul" disabled={!!enviando} onClick={() => void unir(r)}>
                {enviando === r.clave ? 'Uniendo…' : boton(r)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function titulo(r: Repetido): string {
  if (r.tipo === 'usuarios') return `${r.queda.nombre}: ${r.seUnen.length + 1} usuarios de Sumied`
  if (r.tipo === 'bitrix') return `${r.nombre} (Bitrix24) es ${r.usuario.nombre} (Sumied)`
  return `${r.nombre}: una ficha suelta y su persona`
}

function detalle(r: Repetido): string {
  if (r.tipo === 'usuarios') {
    const otros = r.seUnen.map((u) => `${u.correo} (${recuentoDe(u)})`).join('; ')
    return `Se queda ${r.queda.correo}. Pasan a él: ${otros}. Mismo ${r.por}.`
  }
  if (r.tipo === 'bitrix') return `Mismo ${r.por}. ${r.fichas} ${r.fichas === 1 ? 'ficha suya pasa' : 'fichas suyas pasan'} a ${r.usuario.nombre}.`
  return `Sus áreas, clientes y tareas apartadas pasan a ${r.a.nombre ?? 'la persona'}; la ficha suelta deja de salir.`
}

function boton(r: Repetido): string {
  if (r.tipo === 'usuarios') return `Unir en ${r.queda.correo}`
  if (r.tipo === 'bitrix') return 'Es este usuario'
  return 'Unir'
}
