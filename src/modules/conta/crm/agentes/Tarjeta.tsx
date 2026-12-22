// src/modules/conta/crm/agentes/Tarjeta.tsx
//
// IAN5 · La tarjeta de presentación de un agente: quién es, en qué ayuda y qué no hace. Un administrador la puede personalizar: nombre,
// frase, otro avatar o una foto, y qué hace solo y qué pregunta (CFG1, Trabajos.tsx). Siempre dice que es un agente de IA.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, MessageCircle, Pencil, X } from 'lucide-react'
import { ponerCara, type TrabajosAgentes } from '@/modules/conta/crm/agentes/api'
import { AVATARES, encogerFoto, loQueCambia, type Cara, type CaraPuesta } from '@/modules/conta/crm/agentes/caras'
import { Trabajos } from '@/modules/conta/crm/agentes/Trabajos'
import { trabajosDe } from '@/modules/conta/crm/agentes/trabajos'
import type { Agente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'

export function Tarjeta({ agente: a, cara, puesta, puede, trabajos, cuenta, cerrar, hablar }: {
  agente: Agente; cara: Cara; puesta?: CaraPuesta; puede: boolean; trabajos?: TrabajosAgentes; cuenta: string; cerrar: () => void; hablar: (ejemplo?: string) => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [cambiando, setCambiando] = useState(false)
  const [aviso, setAviso] = useState('')
  useEffect(() => { dialogo.current?.showModal() }, [])

  return (
    <dialog ref={dialogo} className="agt-tarjeta" aria-labelledby="agt-tarjeta-nombre" onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget && !cambiando) cerrar() }}>
      <div className="agt-tarjeta-dentro">
        <button type="button" className="agt-cerrar" aria-label="Cerrar" onClick={cerrar}><X size={18} aria-hidden /></button>
        {cambiando
          ? <Personalizar a={a} cara={cara} puesta={puesta} cuenta={cuenta} acabar={(t) => { setAviso(t); setCambiando(false) }} />
          : <>
              <img src={cara.imagen} alt="" className="agt-tarjeta-retrato" />
              <div className="agt-tarjeta-texto">
                <h2 id="agt-tarjeta-nombre">Hola, soy {cara.nombre}</h2>
                <p className="agt-puesto">{a.nombre} · Agente de IA</p>
                <p className="agt-frase">{cara.frase}</p>
                <h3>En qué te ayudo</h3>
                <ul>{[...a.quien.hace, 'Dejarte preparadas tareas y notas'].map((x) => <li key={x}>{x}</li>)}</ul>
                {trabajos && <Trabajos agente={a.id} cuenta={cuenta} trabajos={trabajos} />}
                <h3>Lo que no hago</h3>
                <p>{trabajosDe(a.id).length ? 'Nunca escribo a un cliente, apunto dinero ni marco un impuesto sin que alguien lo apruebe.' : 'No guardo ni envío nada hasta que tú lo confirmas.'} Solo miro lo que tú puedes ver en Sumied.</p>
                <h3>Prueba a pedirme</h3>
                <div className="agt-ejemplos">{a.ejemplos.map((x) => <button key={x} type="button" onClick={() => hablar(x)}>{x}</button>)}</div>
                {aviso && <p className="agt-aviso agt-bien" role="status">{aviso}</p>}
                <div className="agt-fila agt-fila-izq">
                  <button type="button" className="agt-boton agt-principal" onClick={() => hablar()}><MessageCircle size={15} aria-hidden /> Hablar con {cara.nombre}</button>
                  {puede && <button type="button" className="agt-boton" onClick={() => { setAviso(''); setCambiando(true) }}><Pencil size={15} aria-hidden /> Personalizar</button>}
                </div>
              </div>
            </>}
      </div>
    </dialog>
  )
}

function Personalizar({ a, cara, puesta, cuenta, acabar }: { a: Agente; cara: Cara; puesta?: CaraPuesta; cuenta: string; acabar: (aviso: string) => void }) {
  const cache = useQueryClient()
  const [nombre, setNombre] = useState(cara.nombre)
  const [frase, setFrase] = useState(cara.frase)
  const [avatar, setAvatar] = useState(puesta?.avatar ?? a.quien.avatar)
  const [foto, setFoto] = useState(puesta?.foto ?? null)
  const [malaFoto, setMalaFoto] = useState('')
  const guardar = useMutation({
    mutationFn: async (deCasa: boolean) => {
      const x = deCasa ? { nombre: null, frase: null, avatar: null, foto: null } : loQueCambia(a, { nombre, frase, avatar, foto })
      await ponerCara(cuenta, a.id, x)
      await cache.invalidateQueries({ queryKey: ['agentes-caras', cuenta] })
      return deCasa ? `Vuelve a ser ${a.quien.nombre}, como al principio.` : `Guardado. Todo el despacho verá así a ${x.nombre ?? a.quien.nombre}.`
    },
    onSuccess: acabar,
  })
  async function elegir(f: File | undefined) {
    setMalaFoto('')
    if (f) try { setFoto(await encogerFoto(f)) } catch (e) { setMalaFoto(e instanceof Error ? e.message : 'No se ha podido abrir la foto.') }
  }
  const mal = malaFoto || (guardar.error as Error | null)?.message

  return (
    <>
      <img src={foto ?? AVATARES[avatar] ?? cara.imagen} alt="" className="agt-tarjeta-retrato" />
      <form className="agt-tarjeta-texto" onSubmit={(e: FormEvent) => { e.preventDefault(); guardar.mutate(false) }}>
        <h2 id="agt-tarjeta-nombre">Personalizar a {cara.nombre}</h2>
        <p className="agt-puesto">{a.nombre} · Lo verá todo el despacho</p>
        <label className="agt-campo">Nombre
          <input value={nombre} maxLength={24} onChange={(e) => setNombre(e.target.value)} placeholder={a.quien.nombre} /></label>
        <label className="agt-campo">Cómo se presenta
          <textarea rows={2} value={frase} maxLength={140} onChange={(e) => setFrase(e.target.value)} placeholder={a.quien.frase} /></label>
        <fieldset className="agt-campo"><legend>Su imagen</legend>
          <div className="agt-avatares">
            {Object.entries(AVATARES).map(([id, src], i) => (
              <button key={id} type="button" aria-label={`Avatar ${i + 1}`} aria-pressed={!foto && avatar === id} onClick={() => { setFoto(null); setAvatar(id) }}><img src={src} alt="" /></button>
            ))}
            {foto && <button type="button" aria-label="La foto" aria-pressed="true"><img src={foto} alt="" /></button>}
          </div>
          <label className="agt-boton agt-subir"><ImagePlus size={15} aria-hidden /> {foto ? 'Cambiar la foto' : 'Poner una foto'}
            <input type="file" accept="image/*" onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = '' }} /></label>
          <p className="agt-nota">Usa una cara inventada y no la de alguien conocido, para que nadie crea que habla con esa persona.</p>
        </fieldset>
        {mal && <p className="agt-aviso agt-mal" role="alert">{mal}</p>}
        <div className="agt-fila agt-fila-izq">
          <button type="submit" className="agt-boton agt-principal" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="agt-boton" disabled={guardar.isPending} onClick={() => acabar('')}>Cancelar</button>
          {puesta && <button type="button" className="agt-enlace" disabled={guardar.isPending} onClick={() => guardar.mutate(true)}>Volver a {a.quien.nombre}</button>}
        </div>
      </form>
    </>
  )
}
