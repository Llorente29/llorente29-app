// src/modules/conta/notificaciones/AjustesBuzon.tsx
//
// NOT1 · Cuándo avisa el buzón y a quién, y (MSN1) la entrada provisional de MsNotifica: crear su dirección, ver si llega algo y apagarla.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boton, Campo, Dialogo, Selector, Texto } from '@/modules/conta/diseno'
import type { Persona } from '@/modules/conta/crm/canal'
import { fecha } from '@/modules/conta/certificados/modelo'
import { apagarMsNotifica, crearDireccion, guardarAjuste, leerAjuste, leerMsNotifica, type AjusteBuzon, type Hacer } from './api'
import { diasDeAviso, direccionMsNotifica } from './modelo'

export function AjustesBuzon({ cuenta, personas, hacer, ocupado, cerrar }: { cuenta: string; personas: readonly Persona[]; hacer: Hacer; ocupado: boolean; cerrar: () => void }) {
  const q = useQuery({ queryKey: ['cyn-ajuste-buzon', cuenta], queryFn: () => leerAjuste(cuenta) })
  return (
    <Dialogo lateral titulo="Avisos del buzón" alCerrar={cerrar}>
      {q.isError && <p role="alert">{(q.error as Error).message}</p>}
      {q.data && <Avisos cuenta={cuenta} inicial={q.data} personas={personas} hacer={hacer} ocupado={ocupado} />}
      <Conexion cuenta={cuenta} hacer={hacer} ocupado={ocupado} />
    </Dialogo>
  )
}

function Avisos({ cuenta, inicial, personas, hacer, ocupado }: { cuenta: string; inicial: AjusteBuzon; personas: readonly Persona[]; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient()
  const [dias, setDias] = useState(inicial.plazo_aviso_dias.join(', '))
  const [correo, setCorreo] = useState(inicial.correo_un_dia)
  const [quien, setQuien] = useState(inicial.responsable_id ?? '')
  const lista = diasDeAviso(dias)
  return (
    <div className="nbz-bloque">
      <Campo etiqueta="Avisar estos días antes" ayuda="El mismo día y al pasarse se avisa siempre." error={lista ? null : 'Escribe los días separados por comas, por ejemplo «5, 2, 1».'}>
        {(c) => <Texto {...c} valor={dias} alCambiar={setDias} />}</Campo>
      <label className="nbz-marca"><input type="checkbox" checked={correo} onChange={(e) => setCorreo(e.target.checked)} />El último día, también por correo a quien la lleva (nunca al cliente)</label>
      <Campo etiqueta="Si nadie la lleva, avisar a">{(c) => <Selector {...c} valor={quien} alCambiar={setQuien}
        opciones={[{ valor: '', texto: 'Los administradores' }, ...personas.map((x) => ({ valor: x.user_id, texto: x.nombre }))]} />}</Campo>
      <div className="nbz-botones"><Boton variante="principal" disabled={!lista || ocupado} onClick={() => void hacer(async () => {
        await guardarAjuste(cuenta, { plazo_aviso_dias: lista!, correo_un_dia: correo, responsable_id: quien || null })
        await qc.invalidateQueries({ queryKey: ['cyn-ajuste-buzon', cuenta] })
        return `Guardado: avisos ${lista!.join(', ')} ${lista!.length === 1 && lista![0] === 1 ? 'día' : 'días'} antes, el mismo día y al pasarse.`
      })}>Guardar</Boton></div>
    </div>
  )
}

function Conexion({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient(), clave = ['msnotifica', cuenta]
  const q = useQuery({ queryKey: clave, queryFn: () => leerMsNotifica(cuenta) })
  const [direccion, setDireccion] = useState<string | null>(null)
  const [seguro, setSeguro] = useState<'cambiar' | 'apagar' | null>(null)
  const releer = () => { setSeguro(null); void qc.invalidateQueries({ queryKey: clave }) }
  const m = q.data
  if (q.isError) return <p role="alert">{(q.error as Error).message}</p>
  // Descartada (Julio, 24/12: cuesta 300 € al año). Solo sale donde siga encendida, para poder apagarla.
  if (!m || (!m.encendida_desde && !direccion)) return null
  const crear = () => void hacer(async () => {
    setDireccion(direccionMsNotifica(String(import.meta.env.VITE_SUPABASE_URL ?? ''), await crearDireccion(cuenta)))
    return 'Dirección creada. Cópiala ahora: no se vuelve a enseñar.'
  }).then(releer)
  return (
    <section className="nbz-bloque" aria-label="MsNotifica">
      <h3>MsNotifica</h3>
      <p>{m.encendida_desde ? `Encendida desde el ${fecha(m.encendida_desde)}. ${m.recibidas === 0 ? 'Aún no ha llegado nada.' : `Recibidas ${m.recibidas}, la última el ${fecha(m.ultima_at)}.`}`
        : 'Apagada. Si usáis MsNotifica, lo que recoja puede entrar solo en este buzón. El buzón funciona igual sin ella.'}</p>
      {direccion && <>
        <Campo etiqueta="Pégala en MsNotifica" ayuda="Es como una contraseña: quien la tenga puede mandar notificaciones a este buzón. No se vuelve a enseñar.">
          {(c) => <textarea {...c} readOnly className="s-control nbz-direccion" value={direccion} onFocus={(e) => e.target.select()} />}</Campo>
        <div className="nbz-botones"><Boton onClick={() => void hacer(async () => { await navigator.clipboard.writeText(direccion); return 'Dirección copiada.' })}>Copiar</Boton></div>
      </>}
      {!m.puede ? <p>Lo cambia quien administra los ajustes del despacho.</p> : (
        <div className="nbz-botones">
          {!m.encendida_desde ? <Boton disabled={ocupado} onClick={crear}>Crear la dirección</Boton>
            : seguro ? <>
              <Boton disabled={ocupado} onClick={seguro === 'cambiar' ? crear : () => void hacer(async () => { await apagarMsNotifica(cuenta); setDireccion(null); return 'MsNotifica apagada: su dirección ya no vale. Lo recibido sigue en el buzón.' }).then(releer)}>
                {seguro === 'cambiar' ? 'Sí, la de ahora deja de valer' : 'Sí, apagarla'}</Boton>
              <Boton variante="fantasma" onClick={() => setSeguro(null)}>Dejarlo como está</Boton></>
              : <><Boton onClick={() => setSeguro('cambiar')}>Crear otra dirección</Boton><Boton variante="fantasma" onClick={() => setSeguro('apagar')}>Apagar</Boton></>}
        </div>)}
    </section>
  )
}
