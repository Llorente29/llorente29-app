// src/modules/conta/crm/constituciones/PanelConstitucion.tsx
//
// CIR1 · Una constitución abierta: lo que toca comprobar en su paso, pasar al siguiente (o a otro), quién la lleva, su
// cliente en Sumied, las notas y quitarla. Cada botón dice en pantalla lo que ha pasado (regla 8).
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, X } from 'lucide-react'
import { diaYHora } from '@/lib/fechas'
import { rutaConta } from '@/config/navegacion'
import { apuntarNota, archivarFicha, moverFicha } from '@/modules/conta/crm/api'
import { useEscribir, useHistorial } from '@/modules/conta/crm/useCrm'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { leerClientes } from '@/modules/conta/crm/clientes/api'
import { buscarClientes } from '@/modules/conta/crm/clientes/modelo'
import type { Paso } from '@/modules/conta/crm/modelo'
import { guardar } from './api'
import { conPunto, euros, gastosPrevistos, hechosDe, leerCapital, nombreDe, pendientes, puntosDe, type Constitucion, type Estatutos } from './modelo'

export default function PanelConstitucion({ cuenta, c, pasos, aviso, decir, cerrar }: {
  cuenta: string; c: Constitucion; pasos: readonly Paso[]; aviso: { ok: boolean; texto: string } | null; decir: (ok: boolean, t: string) => void; cerrar: () => void
}) {
  const { equipo, persona } = useEquipo(cuenta)
  const historial = useHistorial(c.id)
  const [nota, setNota] = useState('')
  const [busca, setBusca] = useState('')
  const [capital, setCapital] = useState(c.datos.capital != null ? c.datos.capital.toLocaleString('es-ES', { useGrouping: 'always' }) : '')
  const [quitar, setQuitar] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const clientes = useQuery({ queryKey: ['crm', cuenta, 'clientes'], staleTime: 60_000, enabled: busca.trim().length >= 2 || !!c.party_id, queryFn: () => leerClientes(cuenta) })
  const hacer = useEscribir((f: () => Promise<unknown>) => f())
  const panel = useRef<HTMLElement>(null)
  useEffect(() => { panel.current?.focus() }, [])

  const orden = [...pasos].sort((a, b) => a.orden - b.orden)
  const paso = orden.find((x) => x.id === c.paso_id)
  const siguiente = paso && !paso.cierre ? orden[orden.indexOf(paso) + 1] : undefined
  const faltan = paso ? pendientes(c.datos, paso.clave) : []
  const gastos = gastosPrevistos(c.datos)
  const nombre = nombreDe(c.titulo)
  const correr = async (f: () => Promise<unknown>, bien?: string) => {
    setFallo(null)
    try { await hacer.mutateAsync(f); if (bien) decir(true, bien); return true } catch (e) { setFallo(e instanceof Error ? e.message : String(e)); return false }
  }
  const mover = (a: Paso) => {
    const sin = paso && a.orden > paso.orden && a.cierre !== 'perdido' ? faltan.length : 0
    return correr(() => moverFicha(cuenta, c.id, a.id, a.nombre), `${nombre} está ahora en «${a.nombre}».${sin ? ` ${sin === 1 ? 'Queda 1 punto' : `Quedan ${sin} puntos`} sin marcar en «${paso!.nombre}».` : ''}`)
  }
  const cap = leerCapital(capital)
  const cambiaCapital = cap !== (c.datos.capital ?? null)
  const guardarCapital = (e: React.FormEvent) => {
    e.preventDefault()
    if (Number.isNaN(cap)) return setFallo('El capital tiene que ser un número mayor que cero.')
    if (cambiaCapital) void correr(() => guardar(c, { datos: { ...c.datos, capital: cap } }), 'Capital guardado.')
  }
  const h = new Set(hechosDe(c.datos))
  const notas = (historial.data ?? []).filter((x) => x.tipo === 'nota')
  const hallados = busca.trim().length >= 2 ? buscarClientes(clientes.data ?? [], busca).filter((x) => !x.archivado) : []
  const cliente = clientes.data?.find((x) => x.id === c.party_id)

  return (
    <aside ref={panel} tabIndex={-1} className="cir-panel" role="dialog" aria-label={`Constitución de ${nombre}`} onKeyDown={(e) => { if (e.key === 'Escape') cerrar() }}>
      {/* Fija arriba: en el móvil el panel tapa la pantalla, y lo que dice un botón se tiene que ver (regla 8). */}
      <div className="cir-cabeza">
        <header><h2>{nombre}</h2><button type="button" className="cir-boton" aria-label="Cerrar" onClick={cerrar}><X size={15} aria-hidden /></button></header>
        {fallo ? <p role="alert" className="cir-error">{fallo}</p>
          : aviso && <p role={aviso.ok ? 'status' : 'alert'} className={aviso.ok ? 'cir-hecho' : 'cir-error'}>{aviso.texto}</p>}
      </div>

      <section aria-label="Lo que toca ahora">
        <h3>{paso?.nombre ?? 'Sin paso'}</h3>
        {paso && puntosDe(paso.clave).map((x) => (
          <label key={x.clave} className="cir-casilla">
            <input type="checkbox" checked={h.has(x.clave)} disabled={hacer.isPending} onChange={(e) => { const v = e.target.checked; void correr(() => guardar(c, { datos: conPunto(c.datos, x.clave, v) })) }} /> {x.texto}
          </label>
        ))}
        {siguiente && (
          <button type="button" className="cir-boton cir-principal" disabled={hacer.isPending} onClick={() => void mover(siguiente)}>
            Pasar a «{siguiente.nombre}» <ArrowRight size={14} aria-hidden />
          </button>
        )}
        {siguiente && faltan.length > 0 && <p className="cir-nota">{faltan.length === 1 ? 'Falta 1 punto' : `Faltan ${faltan.length} puntos`} por marcar. Puedes pasar igualmente si no tocan en este caso.</p>}
        <label className="cir-campo">Mover a otro paso
          <select value={c.paso_id ?? ''} disabled={hacer.isPending} onChange={(e) => { const a = orden.find((x) => x.id === e.target.value); if (a) void mover(a) }}>
            {orden.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
      </section>

      <section aria-label="Datos">
        <h3>Datos</h3>
        <dl>
          <dt>Contacto</dt><dd>{[c.datos.contacto, c.telefono, c.correo].filter(Boolean).join(' · ') || 'Sin datos'}</dd>
          <dt>Gastos previstos</dt><dd>{gastos ? `Unos ${euros(gastos.cent)} · provisión de ${euros(gastos.provisionCent)}` : c.datos.capital == null ? 'Falta el capital' : 'Pide presupuesto a la notaría'}</dd>
        </dl>
        <div className="cir-dos">
          <label className="cir-campo">Estatutos
            <select value={c.datos.estatutos ?? ''} disabled={hacer.isPending} onChange={(e) => { const v = e.target.value as Estatutos; void correr(() => guardar(c, { datos: { ...c.datos, estatutos: v } }), 'Estatutos guardados.') }}>
              {!c.datos.estatutos && <option value="">Sin elegir</option>}<option value="tipo">Tipo</option><option value="medida">A medida</option>
            </select>
          </label>
          <form onSubmit={guardarCapital}>
            <label className="cir-campo">Capital, en euros<input inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value)} /></label>
            {cambiaCapital && <button type="submit" className="cir-boton" disabled={hacer.isPending}>Guardar capital</button>}
          </form>
        </div>
        <label className="cir-casilla"><input type="checkbox" checked={!!c.datos.socio_empresa} disabled={hacer.isPending} onChange={(e) => { const v = e.target.checked; void correr(() => guardar(c, { datos: { ...c.datos, socio_empresa: v } }), 'Guardado: gastos previstos al día.') }} /> Algún socio es una empresa</label>
        <label className="cir-campo">La lleva
          <select value={c.responsable_id ?? ''} disabled={hacer.isPending} onChange={(e) => { const v = e.target.value || null; void correr(() => guardar(c, { responsable_id: v }), v ? `${nombre} la lleva ahora ${persona(v)?.nombre ?? 'otra persona'}.` : `${nombre} queda sin asignar.`) }}>
            <option value="">Sin asignar</option>
            {equipo.filter((x) => x.user_id && (x.con_acceso || x.user_id === c.responsable_id)).map((x) => <option key={x.user_id!} value={x.user_id!}>{x.nombre ?? x.correo ?? 'Sin nombre'}</option>)}
          </select>
        </label>
      </section>

      <section aria-label="Cliente en Sumied">
        <h3>Cliente en Sumied</h3>
        {c.party_id ? (
          <p className="cir-nota"><Link to={rutaConta(`crm/clientes/${c.party_id}`)}>{cliente?.nombre ?? 'Abrir su ficha'}</Link>{' '}
            <button type="button" className="cir-boton" disabled={hacer.isPending} onClick={() => void correr(() => guardar(c, { party_id: null }), `${nombre} ya no está unida a esa ficha.`)}>Quitar la unión</button></p>
        ) : (
          <>
            <label className="cir-campo">Unir con su ficha, cuando esté dada de alta<input value={busca} placeholder="Nombre o NIF" onChange={(e) => setBusca(e.target.value)} /></label>
            {clientes.isError && <p role="alert" className="cir-error">{(clientes.error as Error).message}</p>}
            {busca.trim().length >= 2 && clientes.data && hallados.length === 0 && <p className="cir-nota">No hay ningún cliente con ese nombre o NIF.</p>}
            {hallados.slice(0, 6).map((x) => (
              <button key={x.id} type="button" className="cir-boton" disabled={hacer.isPending}
                onClick={() => void correr(() => guardar(c, { party_id: x.id }), `${nombre} unida a la ficha de ${x.nombre}: el trámite sale también allí.`)}>{x.nombre}{x.nif ? ` · ${x.nif}` : ''}</button>
            ))}
            {hallados.length > 6 && <p className="cir-nota">Y {hallados.length - 6} más: escribe algo más del nombre.</p>}
          </>
        )}
      </section>

      <section aria-label="Notas">
        <h3>Notas</h3>
        <form onSubmit={(e) => { e.preventDefault(); if (nota.trim()) void correr(() => apuntarNota(cuenta, c.id, nota.trim()), 'Nota apuntada.').then((ok) => { if (ok) setNota('') }) }}>
          <label className="cir-campo">Nueva nota<textarea rows={2} value={nota} maxLength={4000} onChange={(e) => setNota(e.target.value)} /></label>
          <button type="submit" className="cir-boton" disabled={!nota.trim() || hacer.isPending}>Apuntar</button>
        </form>
        {notas.map((x) => <p key={x.id} className="cir-apunte">{String(x.datos.texto ?? '')}<span>{persona(x.autor_id)?.nombre ?? 'Sin autor'} · {diaYHora(x.at)}</span></p>)}
      </section>

      <footer>
        {quitar ? (
          <>
            <span>Se quita del tablero y un administrador puede recuperarla durante 30 días.</span>
            <button type="button" className="cir-boton" disabled={hacer.isPending} onClick={() => void correr(() => archivarFicha(c.id), `${nombre} se ha quitado del tablero.`).then((ok) => { if (ok) cerrar() })}>Sí, quitarla</button>
            <button type="button" className="cir-boton" onClick={() => setQuitar(false)}>No</button>
          </>
        ) : <button type="button" className="cir-boton" onClick={() => setQuitar(true)}>Quitar del tablero</button>}
      </footer>
    </aside>
  )
}
