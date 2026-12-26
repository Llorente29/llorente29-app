// src/modules/conta/crm/whatsapp/PlantillasWa.tsx
//
// WAPL · Las plantillas de WhatsApp del despacho, en Conversaciones › Ajustes: verlas, escribir una, mandarla a revisar a Meta y ver qué ha
// dicho. Guardar no manda nada; a Meta solo va la que se pulsa, y ningún cliente recibe nada desde aquí.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { archivarPlantilla, guardarPlantilla, mandarARevisar, ponerAlDia } from './api'
import { Globo } from './EscribirPlantilla'
import { borradorDe, ESTADO, huecosDe, nombreHueco, pegaDelTexto, seEdita, SUGERIDAS, TARIFA, type Borrador, type PlantillaWa } from './modelo'
import { clavePlantillas, usePlantillas } from './usePlantillas'
import './wa.css'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const VACIO: Borrador = { titulo: '', categoria: 'utilidad', texto: '', ejemplos: {} }
const euros = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 4 })} €`

export default function PlantillasWa({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient()
  const { q, meta } = usePlantillas(cuenta, true)
  const [editando, setEditando] = useState<Borrador | null>(null)
  const [archivadas, setArchivadas] = useState(false)
  const d = q.data
  const todas = d?.plantillas ?? []
  const vistas = todas.filter((p) => p.archivada === archivadas)
  const nArchivadas = todas.filter((p) => p.archivada).length
  const sugeridas = SUGERIDAS.filter((s) => !todas.some((p) => p.titulo === s.titulo))
  const refrescar = () => qc.invalidateQueries({ queryKey: clavePlantillas(cuenta), exact: true })
  const haz = (f: () => Promise<string | void>) => hacer(async () => { try { return await f() } finally { await refrescar() } })

  const revisar = (id: string, titulo: string) => haz(async () => {
    const estado = await mandarARevisar(cuenta, id)
    return estado === 'aprobada' ? `Meta ha aprobado «${titulo}». Ya se puede mandar.` : estado === 'rechazada' ? `Meta ha rechazado «${titulo}». Mira el motivo en la lista.`
      : `«${titulo}» está en Meta. Suele contestar en unos minutos; como mucho, en 24 horas.`
  })
  const guardar = async (b: Borrador, mandar: boolean) => {
    let id = ''
    const ok = await haz(async () => { id = await guardarPlantilla(cuenta, b); return mandar ? undefined : `«${b.titulo.trim()}» guardada como borrador. Aún no ha salido de aquí.` })
    if (!ok) return
    // Si Meta no la acepta, ya está guardada: no se escribe dos veces.
    setEditando(null)
    if (mandar) await revisar(id, b.titulo.trim())
  }

  return (
    <section className="wapl-lista" aria-label="Plantillas de WhatsApp">
      <div className="wapl-cab"><strong>Plantillas para escribir primero</strong>
        {d?.conectado && <button type="button" className="wapl-enlace" disabled={ocupado || meta.isFetching} onClick={() => void haz(async () => { const n = await ponerAlDia(cuenta); return n === 1 ? 'Al día: Meta tiene 1 plantilla tuya.' : `Al día: Meta tiene ${n} plantillas tuyas.` })}>{meta.isFetching ? 'Preguntando a Meta…' : 'Preguntar a Meta'}</button>}</div>
      <p className="wapl-gris">Hacen falta para escribir a un cliente que lleva más de 24 horas sin escribirte, o que nunca lo ha hecho. Meta las revisa antes, gratis.
        Cada mensaje que mandes con ellas a un móvil español lo cobra Meta: {euros(TARIFA.utilidad)} si es de utilidad y {euros(TARIFA.marketing)} si es de marketing, sin IVA (tarifa del {TARIFA.desde}).</p>
      {q.isPending && <p className="wapl-gris">Cargando las plantillas…</p>}
      {q.isError && <p className="wapl-error" role="alert">{(q.error as Error).message}</p>}
      {meta.isError && <p className="wapl-error" role="alert">{(meta.error as Error).message} Se ve lo último que se sabía.</p>}
      {d && !d.conectado && <p className="wapl-porque">Puedes ir preparándolas. Para mandarlas a revisar, conecta antes el WhatsApp del despacho.</p>}
      {vistas.length > 0 && <ul>{vistas.map((p) => (editando?.id === p.id ? null : (
        <Fila key={p.id} p={p} puede={!!d?.puede} conectado={!!d?.conectado} ocupado={ocupado} editar={() => setEditando(borradorDe(p))} revisar={() => void revisar(p.id, p.titulo)}
          archivar={() => void haz(async () => { await archivarPlantilla(cuenta, p.id, !p.archivada); return p.archivada ? `«${p.titulo}» vuelve a la lista.` : p.estado === 'borrador' ? `Borrador «${p.titulo}» borrado.` : `«${p.titulo}» archivada. En Meta sigue.` })} />
      )))}</ul>}
      {d && !todas.length && !editando && <p className="wapl-gris">Aún no hay ninguna.</p>}
      {(nArchivadas > 0 || archivadas) && <button type="button" className="wapl-enlace" onClick={() => setArchivadas(!archivadas)}>{archivadas ? 'Volver a las de ahora' : `Ver las archivadas (${nArchivadas})`}</button>}
      {d && !d.puede && <p className="wapl-gris">Las prepara un administrador del CRM.</p>}
      {d?.puede && (editando
        ? <Editor key={editando.id ?? editando.titulo} inicial={editando} conectado={d.conectado} ocupado={ocupado} guardar={guardar} cerrar={() => setEditando(null)} />
        : <div className="wapl-empezar"><button type="button" className="wapl-boton" onClick={() => setEditando(VACIO)}>Nueva plantilla</button>
          {sugeridas.length > 0 && <><span className="wapl-gris">o empieza con una hecha:</span>{sugeridas.map((s) => <button key={s.titulo} type="button" className="wapl-ficha" onClick={() => setEditando(s)}>{s.titulo}</button>)}</>}</div>)}
    </section>
  )
}

function Fila({ p, puede, conectado, ocupado, editar, revisar, archivar }: {
  p: PlantillaWa; puede: boolean; conectado: boolean; ocupado: boolean; editar: () => void; revisar: () => void; archivar: () => void
}) {
  const e = ESTADO[p.estado]
  return (
    <li>
      <div className="wapl-cab"><b>{p.titulo}</b><span className="wapl-estado" data-tono={e.tono}>{e.nombre}</span><span className="wapl-gris">{p.categoria === 'marketing' ? 'Marketing' : p.categoria === 'utilidad' ? 'Utilidad' : 'Códigos'}</span></div>
      <p className="wapl-texto">{p.texto}</p>
      {p.motivo && <p className="wapl-error">{p.motivo}</p>}
      {p.no_sirve && <p className="wapl-gris">No se puede mandar desde Nexo. {p.no_sirve}</p>}
      {p.estado === 'aprobada' && !p.lista && !p.no_sirve && !p.archivada && <p className="wapl-gris">Es de otro número de WhatsApp.</p>}
      {puede && <div className="wapl-acciones">
        {seEdita(p.estado) && !p.archivada && <><button type="button" className="wapl-enlace" disabled={ocupado} onClick={editar}>Cambiar</button>
          {conectado && <button type="button" className="wapl-enlace" disabled={ocupado} onClick={revisar}>Mandar a revisar</button>}</>}
        <button type="button" className="wapl-enlace" disabled={ocupado} onClick={archivar}>{p.archivada ? 'Recuperar' : p.estado === 'borrador' ? 'Borrar' : 'Archivar'}</button></div>}
    </li>
  )
}

function Editor({ inicial, conectado, ocupado, guardar, cerrar }: { inicial: Borrador; conectado: boolean; ocupado: boolean; guardar: (b: Borrador, mandar: boolean) => Promise<void>; cerrar: () => void }) {
  const [b, setB] = useState<Borrador>(inicial)
  const huecos = huecosDe(b.texto)
  const pega = pegaDelTexto(b.texto)
  const sinEjemplo = huecos.filter((h) => !b.ejemplos[h]?.trim())
  const listo = !!b.titulo.trim() && !!b.texto.trim() && !pega && !sinEjemplo.length && !ocupado
  const poner = (h: string) => setB((s) => ({ ...s, texto: `${s.texto}${s.texto && !/\s$/.test(s.texto) ? ' ' : ''}{{${h}}} ` }))
  return (
    <div className="wapl-editor" role="group" aria-label={b.id ? 'Cambiar la plantilla' : 'Nueva plantilla'}>
      <label className="wapl-campo"><span>Nombre, para encontrarla</span><input value={b.titulo} maxLength={80} onChange={(e) => setB({ ...b, titulo: e.target.value })} placeholder="Por ejemplo: Pedir documentación" /></label>
      <label className="wapl-campo"><span>Para qué es</span>
        <select value={b.categoria} onChange={(e) => setB({ ...b, categoria: e.target.value as Borrador['categoria'] })}>
          <option value="utilidad">Utilidad: algo que el cliente ya tiene en marcha</option><option value="marketing">Marketing: ofrecer o anunciar algo</option></select></label>
      <label className="wapl-campo"><span>Mensaje</span><textarea rows={5} value={b.texto} maxLength={1200} onChange={(e) => setB({ ...b, texto: e.target.value })} placeholder="Hola, {{nombre}}. Soy {{quien}}, de tu asesoría…" /></label>
      <div className="wapl-empezar"><span className="wapl-gris">Poner un hueco:</span>{['nombre', 'quien', 'asunto', 'dia', 'hora'].map((h) => <button key={h} type="button" className="wapl-ficha" onClick={() => poner(h)}>{nombreHueco(h)}</button>)}</div>
      {pega && <p className="wapl-error" role="alert">{pega}</p>}
      {huecos.length > 0 && <><p className="wapl-gris">Un ejemplo de cada hueco. Meta lo pide para revisarla; no uses datos de un cliente de verdad.</p>
        <div className="wapl-huecos">{huecos.map((h) => <label key={h} className="wapl-campo"><span>{nombreHueco(h)}</span><input value={b.ejemplos[h] ?? ''} maxLength={100} onChange={(e) => setB({ ...b, ejemplos: { ...b.ejemplos, [h]: e.target.value } })} /></label>)}</div></>}
      {b.texto.trim() && <Globo texto={b.texto} valores={b.ejemplos} />}
      <div className="wapl-pie"><button type="button" className="wapl-boton" onClick={cerrar}>Dejarlo</button><span />
        <button type="button" className="wapl-boton" disabled={!listo} onClick={() => void guardar(b, false)}>Guardar borrador</button>
        {conectado && <button type="button" className="wapl-boton principal" disabled={!listo} onClick={() => void guardar(b, true)}>Guardar y mandar a revisar</button>}</div>
    </div>
  )
}
