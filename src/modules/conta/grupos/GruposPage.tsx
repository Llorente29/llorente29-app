// src/modules/conta/grupos/GruposPage.tsx
//
// GRE1 · Clientes › Grupos de empresas (Julio, 26/12): crear un grupo, ponerle nombre, marcar sus empresas y «Ver informes». El grupo solo
// sirve para eso: cada empresa sigue con lo suyo.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Boton, Dialogo } from '@/modules/conta/diseno'
import { FiltroBuscar } from '@/modules/conta/diseno/plantillas'
import { useLeer } from '@/modules/conta/libros/contexto'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { normal } from '@/modules/conta/marco/nuevo/buscar'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { borrarGrupo, guardarGrupo, leerGrupos, type EmpresaElegible, type Grupo } from './api'
import './grupos.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null
const mal = (e: unknown): Aviso => ({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) })

export default function GruposPage() {
  const d = useLeer(leerGrupos, 'grupos')
  const ir = useNavigate()
  const [aviso, setAviso] = useState<Aviso>(null)
  const [nuevo, setNuevo] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [borrar, setBorrar] = useState<Grupo | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true)
    try { setAviso({ tono: 'bien', texto: await f() }); d.recargar(); return true } catch (e) { setAviso(mal(e)); return false } finally { setOcupado(false) }
  }
  const crear = () => void hacer(async () => { const r = await guardarGrupo(null, nuevo, []); setNuevo(''); setEditando(r.id); return `${r.texto} Marca sus empresas.` })

  const puede = d.datos?.puede === true
  return (
    <section className="cxl-pagina gr" aria-label="Grupos de empresas">
      <EncabezadoPagina titulo="Grupos de empresas" frase="El grupo solo sirve para ver informes juntos. Cada empresa sigue con su contabilidad, sus impuestos y su cuota." />
      {aviso && <p className="gr-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}>{aviso.texto}</p>}
      {d.error && <ErrorConReintento mensaje={d.error} reintentar={d.recargar} />}
      {!d.error && !d.datos && <TarjetaCargando />}
      {d.datos && d.datos.grupos.length === 0 && <p className="gr-caja">Todavía no hay ningún grupo.{puede ? ' Crea el primero aquí abajo.' : ' Los crea un administrador o un encargado del despacho.'}</p>}
      {d.datos?.grupos.map((g) => (
        <article key={g.id} className="gr-caja" aria-label={g.nombre}>
          {editando === g.id
            ? <Editar grupo={g} elegibles={d.datos!.empresas} ocupado={ocupado} cerrar={() => setEditando(null)} borrar={() => setBorrar(g)}
                guardar={async (nombre, empresas) => { if (await hacer(async () => (await guardarGrupo(g.id, nombre, empresas)).texto)) setEditando(null) }} />
            : <>
                <header>
                  <h2>{g.nombre}</h2>
                  {puede && <Boton onClick={() => { setEditando(g.id); setAviso(null) }}>Cambiar</Boton>}
                  <Boton variante="principal" disabled={g.empresas.length < 2} onClick={() => ir(`${rutaConta(CONTA.rutas.gruposInformes)}?grupo=${g.id}`)}>Ver informes</Boton>
                </header>
                {g.empresas.length > 0 && <ul className="gr-fichas">{g.empresas.map((e) => <li key={e.id}>{e.nombre}</li>)}</ul>}
                {g.empresas.length < 2 && <p className="gr-nota">Para ver informes juntos hacen falta al menos dos empresas.</p>}
              </>}
        </article>
      ))}
      {puede && (
        <form className="gr-nuevo" onSubmit={(e) => { e.preventDefault(); if (nuevo.trim() && !ocupado) crear() }}>
          <input aria-label="Nombre del grupo nuevo" placeholder="Nombre del grupo" maxLength={80} value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          <Boton type="submit" disabled={!nuevo.trim() || ocupado}>Crear grupo</Boton>
        </form>
      )}
      {borrar && (
        <Dialogo titulo={`Borrar el grupo ${borrar.nombre}`} explicacion="Se borra solo el grupo. A sus empresas no les pasa nada." alCerrar={() => setBorrar(null)}
          acciones={<><Boton onClick={() => setBorrar(null)}>Cancelar</Boton>
            <Boton variante="principal" disabled={ocupado} onClick={() => void hacer(() => borrarGrupo(borrar.id)).then(() => { setBorrar(null); setEditando(null) })}>Borrar el grupo</Boton></>} />
      )}
    </section>
  )
}

/** El nombre y las empresas. Las marcadas al abrir, arriba; el buscador acorta la lista mientras se escribe. */
function Editar({ grupo, elegibles, ocupado, guardar, cerrar, borrar }: {
  grupo: Grupo; elegibles: EmpresaElegible[]; ocupado: boolean; guardar: (nombre: string, empresas: string[]) => Promise<void>; cerrar: () => void; borrar: () => void
}) {
  const [nombre, setNombre] = useState(grupo.nombre)
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set(grupo.empresas.map((e) => e.id)))
  const [busca, setBusca] = useState('')
  const deSalida = new Set(grupo.empresas.map((e) => e.id))
  const todas = [...grupo.empresas, ...elegibles.filter((e) => !deSalida.has(e.id))]
  const palabras = normal(busca).split(/\s+/).filter(Boolean)
  const lista = todas.filter((e) => palabras.every((p) => normal(`${e.nombre} ${e.nif ?? ''}`).includes(p)))
  const fijas = new Set(grupo.empresas.filter((e) => !e.ve).map((e) => e.id))
  const alternar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <form onSubmit={(e) => { e.preventDefault(); void guardar(nombre, [...marcadas]) }}>
      <label className="gr-nombre">Nombre<input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} /></label>
      <FiltroBuscar etiqueta="Buscar una empresa" placeholder="Buscar por nombre o NIF" valor={busca} alCambiar={setBusca} />
      <div className="gr-lista" role="group" aria-label={`Empresas de ${grupo.nombre}`}>
        {lista.map((e) => (
          <label key={e.id} title={fijas.has(e.id) ? 'No tienes permiso para ver esta empresa: no la puedes sacar del grupo.' : undefined}>
            <input type="checkbox" checked={marcadas.has(e.id)} disabled={fijas.has(e.id)} onChange={() => alternar(e.id)} /><span>{e.nombre}</span>{e.nif && <small>{e.nif}</small>}
          </label>
        ))}
        {lista.length === 0 && <p className="gr-nota">Ninguna empresa se llama así.</p>}
      </div>
      <footer>
        <span role="status">{marcadas.size === 1 ? '1 empresa marcada' : `${marcadas.size} empresas marcadas`}</span>
        <Boton onClick={borrar}>Borrar</Boton><Boton onClick={cerrar}>Cancelar</Boton>
        <Boton type="submit" variante="principal" disabled={ocupado || !nombre.trim()}>Guardar</Boton>
      </footer>
    </form>
  )
}
