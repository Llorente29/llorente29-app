// src/modules/conta/crm/CrmPruebaPage.tsx
//
// CRM03 · La pantalla MÍNIMA para probar el motor del CRM (encargo 1: «solo las mínimas para probar»). No es el diseño
// final: está en /conta/crm, sin menú (Julio, 10/12). Sirve para poner una plantilla, crear fichas, moverlas en el
// embudo, apuntar notas, ver el historial con el rastro de cada automatización, crear reglas sencillas, encenderlas,
// probarlas con una ficha sin efectos y pausarlas todas. Cada botón dice en pantalla lo que ha pasado (regla 8).
import { diaYHora } from '@/lib/fechas'
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as api from '@/modules/conta/crm/api'
import Bandeja from '@/modules/conta/crm/Bandeja'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import {
  columnasDelEmbudo, fraseDeRegla, problemasDeRegla, type Accion, type Disparador, type Ficha, type Nombres,
} from '@/modules/conta/crm/modelo'
import {
  useAjuste, useAtributos, useEjecuciones, useEmbudos, useEscribir, useFichas, useHistorial, useObjetos, usePasos, usePlantillas, useReglas,
} from '@/modules/conta/crm/useCrm'

const caja = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 12 } as const
const fila = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
const hora = (s: string) => diaYHora(s)

export default function CrmPruebaPage() {
  const { accountId: cuenta, esAdmin } = useCuentaConta()
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const decir = (ok: boolean, texto: string) => setAviso({ ok, texto })
  const fallo = (e: unknown) => decir(false, e instanceof Error ? e.message : String(e))

  const objetos = useObjetos(cuenta)
  const [objetoSel, setObjetoSel] = useState<string | null>(null)
  const objeto = objetos.data?.find((o) => o.id === objetoSel) ?? objetos.data?.[0] ?? null
  const embudos = useEmbudos(cuenta, objeto?.id ?? null)
  const embudo = embudos.data?.[0] ?? null
  const pasos = usePasos(cuenta, embudo?.id ?? null)
  const atributos = useAtributos(cuenta, objeto?.id ?? null)
  const fichas = useFichas(cuenta, embudo?.id ?? null)
  const reglas = useReglas(cuenta, objeto?.id ?? null)
  const ajuste = useAjuste(cuenta)
  // CRM05 · ?ficha=<id> (desde una tarea) abre esa ficha en el motor.
  const [abierta, setAbierta] = useState<string | null>(() => new URLSearchParams(window.location.search).get('ficha'))
  // CW6 · La bandeja primero; el motor de prueba (embudo, fichas, automatizaciones), en su pestaña.
  const [pestana, setPestana] = useState<'bandeja' | 'motor'>(() => {
    const q = new URLSearchParams(window.location.search)
    return q.get('vista') === 'motor' || q.has('ficha') ? 'motor' : 'bandeja'
  })
  // CRM09 · El menú propio del CRM cambia ?vista= sin volver a montar la pantalla: la pestaña sigue a la dirección.
  const { search } = useLocation()
  const [busquedaVista, setBusquedaVista] = useState(search)
  if (search !== busquedaVista) {
    setBusquedaVista(search)
    const q = new URLSearchParams(search)
    setPestana(q.get('vista') === 'motor' || q.has('ficha') ? 'motor' : 'bandeja')
  }

  const columnas = useMemo(() => columnasDelEmbudo(pasos.data ?? [], fichas.data ?? []), [pasos.data, fichas.data])
  const nombres: Nombres = {
    paso: (id) => pasos.data?.find((p) => p.id === id)?.nombre,
    campo: (c) => (c.startsWith('datos.') ? atributos.data?.find((a) => `datos.${a.clave}` === c)?.nombre : undefined) ?? c,
    persona: () => undefined,
  }

  if (!cuenta) return <p style={{ padding: 24 }}>Cargando la cuenta…</p>
  if (objetos.isError) return <p style={{ padding: 24, color: 'var(--crm-mal-tinta)' }}>{(objetos.error as Error).message}</p>

  if (pestana === 'bandeja') {
    return (
      <MarcoCrm actual="bandeja">
        <div className="cx" style={{ padding: 16, display: 'grid', gap: 8, minHeight: '100%' }}>
          <Bandeja cuenta={cuenta} alAbrirFicha={(id) => { setAbierta(id); setPestana('motor') }} />
        </div>
      </MarcoCrm>
    )
  }

  return (
    <MarcoCrm actual="motor">
    <Cabecera titulo={<>{objeto ? objeto.nombre_plural : 'CRM'}{embudo ? ` · ${embudo.nombre}` : ''}</>}
      sub="Pantalla de prueba del motor: fichas, embudo y reglas. La ficha 360 y el embudo vivo llegan en los pasos 5 y 6."
      derecha={objetos.data && objetos.data.length > 1 && (
        <select aria-label="Tipo de ficha" value={objeto?.id ?? ''} onChange={(e) => setObjetoSel(e.target.value)}>
          {objetos.data.map((o) => <option key={o.id} value={o.id}>{o.nombre_plural}</option>)}
        </select>
      )} />
    <div style={{ padding: '20px 32px 32px', display: 'grid', gap: 16 }}>

      {aviso && (
        <div role="status" style={{ ...caja, borderColor: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)', color: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)' }}>
          {aviso.texto}
        </div>
      )}

      {objetos.data && objetos.data.length === 0 ? (
        <PonerPlantilla cuenta={cuenta} decir={decir} fallo={fallo} />
      ) : objeto && (
        <>
          <NuevaFicha cuenta={cuenta} objeto={objeto.clave} decir={decir} fallo={fallo} primerPaso={columnas[0]?.paso.nombre} />
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(columnas.length, 1)}, minmax(180px, 1fr))`, gap: 8, overflowX: 'auto' }}>
            {columnas.map((c) => (
              <div key={c.paso.id} style={{ ...caja, padding: 8 }}>
                <div style={{ fontWeight: 600, color: c.paso.color ?? 'var(--s-tinta)' }}>{c.paso.nombre}</div>
                <div style={{ fontSize: 12, color: 'var(--s-apoyo)', marginBottom: 6 }}>
                  {c.fichas.length} · {euros(c.importe)}{c.atascadas ? ` · ${c.atascadas} atascadas` : ''}
                </div>
                {c.fichas.slice(0, 100).map((f) => (
                  <button key={f.id} onClick={() => setAbierta(f.id)}
                    style={{ ...caja, padding: 8, width: '100%', textAlign: 'left', marginBottom: 6, cursor: 'pointer', borderColor: abierta === f.id ? 'var(--s-accion)' : 'var(--s-borde-decorativo)' }}>
                    <div style={{ fontWeight: 500 }}>{f.titulo}</div>
                    <div style={{ fontSize: 12, color: 'var(--s-apoyo)' }}>{[f.telefono, f.correo, f.importe != null ? euros(f.importe) : null].filter(Boolean).join(' · ')}</div>
                  </button>
                ))}
                {c.fichas.length > 100 && <div style={{ fontSize: 12, color: 'var(--s-apoyo)' }}>y {c.fichas.length - 100} más en este paso</div>}
              </div>
            ))}
          </div>
          {abierta && (fichas.data ?? []).some((f) => f.id === abierta) && (
            <FichaAbierta cuenta={cuenta} ficha={(fichas.data ?? []).find((f) => f.id === abierta)!} pasos={pasos.data ?? []}
              reglas={reglas.data ?? []} decir={decir} fallo={fallo} cerrar={() => setAbierta(null)} />
          )}
          <Automatizaciones cuenta={cuenta} objetoId={objeto.id} reglas={reglas.data ?? []} pasos={pasos.data ?? []} nombres={nombres}
            pausadas={!!ajuste.data?.pausadas} puedePausar={esAdmin} decir={decir} fallo={fallo} />
        </>
      )}
    </div>
    </MarcoCrm>
  )
}

interface Decir { decir: (ok: boolean, t: string) => void; fallo: (e: unknown) => void }

function PonerPlantilla({ cuenta, decir, fallo }: { cuenta: string } & Decir) {
  const plantillas = usePlantillas()
  const [sel, setSel] = useState('asesoria')
  const poner = useEscribir((p: string) => api.aplicarPlantilla(cuenta, p))
  return (
    <div style={caja}>
      <p style={{ marginTop: 0 }}>Esta cuenta aún no tiene CRM. Elige la plantilla de tu sector: crea las fichas, sus campos y su embudo.</p>
      <div style={fila}>
        <select value={sel} onChange={(e) => setSel(e.target.value)}>
          {(plantillas.data ?? []).map((p) => <option key={p.clave} value={p.clave}>{p.nombre}</option>)}
        </select>
        <button disabled={poner.isPending} onClick={() => poner.mutate(sel, {
          onSuccess: (r) => decir(true, `Plantilla puesta: ${r.objetos.map((o) => o.objeto).join(', ')}.`), onError: fallo })}>
          {poner.isPending ? 'Poniendo…' : 'Poner la plantilla'}
        </button>
      </div>
    </div>
  )
}

function NuevaFicha({ cuenta, objeto, primerPaso, decir, fallo }: { cuenta: string; objeto: string; primerPaso?: string } & Decir) {
  const [titulo, setTitulo] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const crear = useEscribir(() => api.crearFicha(cuenta, objeto, {
    titulo: titulo.trim(), ...(telefono.trim() ? { telefono } : {}), ...(correo.trim() ? { correo: correo.trim() } : {}),
  }))
  return (
    <form style={{ ...caja, ...fila }} onSubmit={(e) => {
      e.preventDefault()
      crear.mutate(undefined, { onSuccess: () => { decir(true, `Creada «${titulo.trim()}»${primerPaso ? ` en «${primerPaso}»` : ''}.`); setTitulo(''); setTelefono(''); setCorreo('') }, onError: fallo })
    }}>
      <input placeholder="Nombre" value={titulo} onChange={(e) => setTitulo(e.target.value)} required />
      <input placeholder="Teléfono" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
      <input placeholder="Correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      <button type="submit" disabled={crear.isPending || !titulo.trim()}>{crear.isPending ? 'Creando…' : 'Nueva ficha'}</button>
    </form>
  )
}

const ORIGEN: Record<string, string> = { pantalla: 'en pantalla', movil: 'desde el móvil', automatizacion: 'automatización', whatsapp: 'WhatsApp', correo: 'correo', plantilla: 'plantilla', servidor: 'Sumied' }

function FichaAbierta({ cuenta, ficha, pasos, reglas, decir, fallo, cerrar }: {
  cuenta: string; ficha: Ficha; pasos: { id: string; nombre: string }[]; reglas: { id: string; nombre: string }[]; cerrar: () => void
} & Decir) {
  const historial = useHistorial(ficha.id)
  const ejecuciones = useEjecuciones(ficha.id)
  const [nota, setNota] = useState('')
  const [prueba, setPrueba] = useState<api.Prueba | null>(null)
  const mover = useEscribir((p: string) => api.moverFicha(cuenta, ficha.id, p, pasos.find((x) => x.id === p)?.nombre))
  const apuntar = useEscribir(() => api.apuntarNota(cuenta, ficha.id, nota.trim()))
  const archivar = useEscribir(() => api.archivarFicha(ficha.id))
  const reintentar = useEscribir((id: string) => api.reintentar(id))
  const nombreRegla = (id: string | null) => reglas.find((r) => r.id === id)?.nombre
  return (
    <div style={{ ...caja, display: 'grid', gap: 10 }}>
      <div style={{ ...fila, justifyContent: 'space-between' }}>
        <strong>{ficha.titulo}</strong>
        <div style={fila}>
          <select value={ficha.paso_id ?? ''} onChange={(e) => mover.mutate(e.target.value, {
            onSuccess: () => decir(true, `Movida a «${pasos.find((p) => p.id === e.target.value)?.nombre}».`), onError: fallo })}>
            {pasos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <button onClick={() => archivar.mutate(undefined, { onSuccess: () => { decir(true, `Archivada «${ficha.titulo}». Se puede recuperar durante 30 días.`); cerrar() }, onError: fallo })}>Archivar</button>
          <button onClick={cerrar}>Cerrar</button>
        </div>
      </div>
      <form style={fila} onSubmit={(e) => { e.preventDefault(); apuntar.mutate(undefined, { onSuccess: () => { decir(true, 'Nota apuntada en el historial.'); setNota('') }, onError: fallo }) }}>
        <input style={{ flex: 1 }} placeholder="Apuntar una nota" value={nota} onChange={(e) => setNota(e.target.value)} />
        <button type="submit" disabled={!nota.trim() || apuntar.isPending}>Apuntar</button>
      </form>
      <div style={fila}>
        <span>Probar con esta ficha:</span>
        {reglas.length === 0 && <span style={{ color: 'var(--s-apoyo)' }}>no hay automatizaciones</span>}
        {reglas.map((r) => (
          <button key={r.id} onClick={() => api.probarRegla(ficha.id, { id: r.id }).then(setPrueba, fallo)}>{r.nombre}</button>
        ))}
      </div>
      {prueba && (
        <div style={{ ...caja, background: 'var(--s-suave)' }}>
          <div><strong>{prueba.cumple ? 'Con esta ficha, haría esto (sin hacerlo):' : 'Con esta ficha no se cumplen las condiciones. Si se cumplieran, haría:'}</strong></div>
          <ul style={{ margin: '6px 0' }}>{prueba.acciones.map((a, i) => <li key={i}>{a.haria}</li>)}</ul>
        </div>
      )}
      {(ejecuciones.data ?? []).length > 0 && (
        <div>
          <strong>Automatizaciones de esta ficha</strong>
          <ul style={{ margin: '6px 0' }}>
            {(ejecuciones.data ?? []).map((e) => (
              <li key={e.id}>
                {nombreRegla(e.regla_id) ?? 'Automatización'}: {e.estado === 'revisar' ? 'Pendiente de revisar' : e.estado === 'esperando' ? `esperando hasta ${hora(e.despertar_at)}` : e.estado}
                {e.error ? ` · ${e.error}` : ''}
                {e.estado === 'revisar' && <button style={{ marginLeft: 8 }} onClick={() => reintentar.mutate(e.id, { onSuccess: () => decir(true, 'Se vuelve a intentar en menos de un minuto.'), onError: fallo })}>Reintentar</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <strong>Historial</strong>
        {historial.isError && <p style={{ color: 'var(--crm-mal-tinta)' }}>{(historial.error as Error).message}</p>}
        <ul style={{ margin: '6px 0', fontSize: 13 }}>
          {(historial.data ?? []).map((a) => (
            <li key={a.id}>
              {hora(a.at)} · {a.tipo}{a.tipo === 'nota' ? `: ${String(a.datos.texto ?? '')}` : ''}
              {a.tipo === 'cambio' ? `: ${Object.keys((a.datos.cambios ?? {}) as object).join(', ')}` : ''}
              {' · '}{ORIGEN[a.origen] ?? a.origen}{a.regla_id ? ` («${nombreRegla(a.regla_id) ?? 'regla'}»)` : ''}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Automatizaciones({ cuenta, objetoId, reglas, pasos, nombres, pausadas, puedePausar, decir, fallo }: {
  cuenta: string; objetoId: string; reglas: { id: string; nombre: string; activa: boolean; disparador: Disparador; condiciones: never[] | import('@/modules/conta/crm/modelo').Condicion[]; acciones: Accion[] }[]
  pasos: { id: string; nombre: string }[]; nombres: Nombres; pausadas: boolean; puedePausar: boolean
} & Decir) {
  const [nombre, setNombre] = useState('')
  const [disparador, setDisparador] = useState<Disparador>({ tipo: 'se_crea' })
  const [acciones, setAcciones] = useState<Accion[]>([])
  const [nueva, setNueva] = useState<Accion>({ tipo: 'crear_tarea', titulo: '' })
  const guardar = useEscribir(() => api.guardarRegla(cuenta, { objeto_id: objetoId, nombre: nombre.trim(), disparador, condiciones: [], acciones }))
  const encender = useEscribir((x: { id: string; activa: boolean }) => api.encenderRegla(x.id, x.activa))
  const pausar = useEscribir((p: boolean) => api.pausarTodas(cuenta, p))
  const problemas = problemasDeRegla({ nombre, disparador, condiciones: [], acciones })
  return (
    <div style={{ ...caja, display: 'grid', gap: 10 }}>
      <div style={{ ...fila, justifyContent: 'space-between' }}>
        <strong>Automatizaciones</strong>
        {puedePausar && (
          <button onClick={() => pausar.mutate(!pausadas, { onSuccess: () => decir(true, pausadas ? 'Automatizaciones en marcha otra vez: lo que llegó durante la pausa sigue ahora.' : 'Todas las automatizaciones en pausa. Lo que pase se guarda y sigue al quitarla.'), onError: fallo })}>
            {pausadas ? 'Quitar la pausa' : 'Pausar todas'}
          </button>
        )}
      </div>
      {pausadas && <div style={{ color: 'var(--crm-aviso-tinta)' }}>Todas las automatizaciones de la cuenta están en pausa.</div>}
      <ul style={{ margin: 0 }}>
        {reglas.map((r) => (
          <li key={r.id} style={{ marginBottom: 6 }}>
            <label style={fila}>
              <input type="checkbox" checked={r.activa} onChange={(e) => encender.mutate({ id: r.id, activa: e.target.checked }, {
                onSuccess: () => decir(true, e.target.checked ? `«${r.nombre}» encendida: actuará con lo que pase desde ahora.` : `«${r.nombre}» apagada.`), onError: fallo })} />
              <strong>{r.nombre}</strong>
            </label>
            <div style={{ fontSize: 13, color: 'var(--s-apoyo)' }}>{fraseDeRegla(r, nombres)}</div>
          </li>
        ))}
      </ul>
      <div style={{ ...caja, background: 'var(--s-suave)', display: 'grid', gap: 8 }}>
        <strong>Nueva automatización (se crea apagada)</strong>
        <input placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <div style={fila}>
          <span>Cuando</span>
          <select value={disparador.tipo} onChange={(e) => {
            const t = e.target.value
            setDisparador(t === 'entra_paso' ? { tipo: 'entra_paso', paso_id: pasos[0]?.id ?? '' } : t === 'dias_sin_actividad' ? { tipo: 'dias_sin_actividad', dias: 3 } : { tipo: 'se_crea' })
          }}>
            <option value="se_crea">se crea una ficha</option>
            <option value="entra_paso">entra en un paso</option>
            <option value="dias_sin_actividad">lleva días sin actividad</option>
          </select>
          {disparador.tipo === 'entra_paso' && (
            <select value={disparador.paso_id} onChange={(e) => setDisparador({ tipo: 'entra_paso', paso_id: e.target.value })}>
              {pasos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          )}
          {disparador.tipo === 'dias_sin_actividad' && (
            <input type="number" min={1} max={365} value={disparador.dias} onChange={(e) => setDisparador({ tipo: 'dias_sin_actividad', dias: Number(e.target.value) })} />
          )}
        </div>
        <div style={fila}>
          <span>Entonces</span>
          <select value={nueva.tipo} onChange={(e) => {
            const t = e.target.value
            setNueva(t === 'mover' ? { tipo: 'mover', paso_id: pasos[0]?.id ?? '' } : t === 'esperar' ? { tipo: 'esperar', dias: 1 } : t === 'avisar' ? { tipo: 'avisar', texto: '' } : { tipo: 'crear_tarea', titulo: '' })
          }}>
            <option value="crear_tarea">crear tarea</option>
            <option value="mover">mover de paso</option>
            <option value="esperar">esperar</option>
            <option value="avisar">avisar al responsable</option>
          </select>
          {nueva.tipo === 'crear_tarea' && <input placeholder="Título de la tarea" value={nueva.titulo} onChange={(e) => setNueva({ tipo: 'crear_tarea', titulo: e.target.value })} />}
          {nueva.tipo === 'mover' && (
            <select value={nueva.paso_id} onChange={(e) => setNueva({ tipo: 'mover', paso_id: e.target.value })}>
              {pasos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          )}
          {nueva.tipo === 'esperar' && <input type="number" min={1} max={365} value={nueva.dias} onChange={(e) => setNueva({ tipo: 'esperar', dias: Number(e.target.value) })} />}
          {nueva.tipo === 'avisar' && <input placeholder="Texto del aviso" value={nueva.texto} onChange={(e) => setNueva({ tipo: 'avisar', texto: e.target.value })} />}
          <button type="button" onClick={() => setAcciones([...acciones, nueva])}>Añadir</button>
        </div>
        {acciones.length > 0 && <div style={{ fontSize: 13 }}>{fraseDeRegla({ disparador, condiciones: [], acciones }, nombres)}</div>}
        {problemas.length > 0 && nombre && <div style={{ fontSize: 13, color: 'var(--crm-aviso-tinta)' }}>{problemas.join(' ')}</div>}
        <div style={fila}>
          <button disabled={problemas.length > 0 || guardar.isPending} onClick={() => guardar.mutate(undefined, {
            onSuccess: () => { decir(true, `Guardada «${nombre.trim()}», apagada. Pruébala con una ficha y enciéndela.`); setNombre(''); setAcciones([]) }, onError: fallo })}>
            Guardar
          </button>
          {acciones.length > 0 && <button type="button" onClick={() => setAcciones([])}>Vaciar acciones</button>}
        </div>
      </div>
    </div>
  )
}
