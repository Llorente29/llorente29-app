// src/modules/conta/crm/equipo/PasoRepetidos.tsx
//
// CRMORG5 · PR B · El paso extra «Repetidos» de «Montar el organigrama»: solo sale si hay la misma persona dos veces.
// Cada caso, con su recuento y un botón; el resultado, en pantalla y con contenido (regla 8). Nunca se tocan accesos,
// roles ni usuarios: «Unir» solo junta lo del CRM (lo hacen conta_crm_reparto_unir_usuarios, conta_crm_reparto_casar y
// conta_crm_persona_unir, que funden las fichas).

import { useState } from 'react'
import { CheckCircle2, Link2, Users } from 'lucide-react'
import { casar, unirUsuarios } from '@/modules/conta/crm/reparto/api'
import { separarFicha, unirFicha } from '@/modules/conta/crm/equipo/api'
import { hayQueMarcar, pasaAntes, recuentoDe, type Repetido } from '@/modules/conta/crm/equipo/repetidos'

export default function PasoRepetidos({ cuenta, lista, alCambiar }: { cuenta: string; lista: Repetido[]; alCambiar: () => void }) {
  const [hechos, setHechos] = useState<{ clave: string; frase: string; separar?: string }[]>([])
  // El caso que se está confirmando, y si se ha marcado «Son la misma persona» (solo cuando se fía solo del nombre).
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [misma, setMisma] = useState(false)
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
      setHechos((h) => [...h, { clave: r.clave, frase: frases.join(' '), separar: r.tipo === 'ficha' ? r.persona_id : undefined }])
      setConfirmando(null); setMisma(false)
      alCambiar()
    } catch (e) { setError((e as Error).message) } finally { setEnviando(null) }
  }

  const separar = async (persona: string) => {
    setEnviando(persona); setError(null)
    try {
      const r = await separarFicha(cuenta, persona)
      setHechos((h) => [...h.filter((x) => x.separar !== persona), { clave: `separada:${persona}`, frase: r.frase }])
      alCambiar()
    } catch (e) { setError((e as Error).message) } finally { setEnviando(null) }
  }

  return (
    <section className="mnt-seccion" aria-labelledby="mnt-t0">
      <h2 id="mnt-t0">Repetidos</h2>
      <p className="mnt-ayuda">La misma persona sale dos veces. Únelas antes de montar: lo del CRM (tareas, fichas, clientes y su ficha del equipo) pasa a la que se queda. Sus accesos y sus usuarios no se tocan.</p>
      {error && <p className="eq-error" role="alert">No se ha unido: {error}</p>}
      {hechos.map((h) => (
        <p key={h.clave} className="eq-hecho" role="status"><CheckCircle2 size={16} aria-hidden /><span>{h.frase}</span>
          {h.separar && <button type="button" className="org-btn" disabled={!!enviando} onClick={() => void separar(h.separar!)}>Separar</button>}
        </p>
      ))}
      {lista.length === 0 ? <p className="mnt-ayuda">Ya no queda ninguno repetido.</p> : (
        <ul className="mnt-repes">
          {lista.map((r) => (
            <li key={r.clave} aria-label={titulo(r)}>
              <span className="mnt-repe-ico" aria-hidden>{r.tipo === 'usuarios' ? <Users size={16} /> : <Link2 size={16} />}</span>
              <span className="mnt-repe-texto"><b>{titulo(r)}</b><small>{detalle(r)}</small></span>
              {confirmando === r.clave ? (
                <span className="mnt-repe-confirma">
                  <span role="status">{pasaAntes(r)}</span>
                  {hayQueMarcar(r) && (
                    <label className="mnt-repe-misma"><input type="checkbox" checked={misma} onChange={(e) => setMisma(e.target.checked)} />Son la misma persona</label>
                  )}
                  <span className="mnt-repe-botones">
                    <button type="button" className="org-btn" disabled={!!enviando} onClick={() => { setConfirmando(null); setMisma(false) }}>Cancelar</button>
                    <button type="button" className="org-btn org-btn-azul" disabled={!!enviando || (hayQueMarcar(r) && !misma)} onClick={() => void unir(r)}>
                      {enviando === r.clave ? 'Uniendo…' : `Confirmar: ${boton(r)}`}
                    </button>
                  </span>
                </span>
              ) : (
                <button type="button" className="org-btn org-btn-azul" disabled={!!enviando} onClick={() => { setConfirmando(r.clave); setMisma(false) }}>{boton(r)}</button>
              )}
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
  const clientes = Object.values(r.de.llevaba ?? {}).reduce((t, n) => t + n, 0)
  return `Tiene ${r.de.areas.length} ${r.de.areas.length === 1 ? 'área' : 'áreas'} y ${clientes} ${clientes === 1 ? 'cliente' : 'clientes'}; pasan a ${r.a.nombre ?? 'la persona'} y la ficha suelta deja de salir.`
}

function boton(r: Repetido): string {
  if (r.tipo === 'usuarios') return `Unir en ${r.queda.correo}`
  if (r.tipo === 'bitrix') return 'Es este usuario'
  return 'Unir'
}
