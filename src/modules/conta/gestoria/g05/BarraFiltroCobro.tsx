// src/modules/conta/gestoria/g05/BarraFiltroCobro.tsx
//
// SEL1 · Encima de los grupos de «Revisar el cobro»: buscar, concepto, tipo de cliente, importe desde/hasta y chips de estado con su
// número; una casilla por recibo y, abajo, la barra con «N de M recibos · total al céntimo». La vista vive en la URL.
// La marca es SOLO de pantalla (la selección manda a partir de SEL2): no cambia lo que se lanza. Lógica en filtroCobro.ts.

import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { ESTADOS, FILTRO_VACIO, contarEstados, filtrar, filtroAUrl, filtroDeUrl, importeQueManda, marcarLasQueSeVen, noCuadra, sePuedeMarcar, sumar, type Estado, type FilaCobro } from './filtroCobro'

export function BarraFiltroCobro({ filas, rutaFicha }: { filas: FilaCobro[]; rutaFicha: (clienteId: string) => string }) {
  const [params, setParams] = useSearchParams()
  const fl = useMemo(() => filtroDeUrl(params), [params])
  // Se guarda lo que la persona desmarca: por defecto está marcado todo lo que se puede (y cuando llega GoCardless, lo que no cuadra se bloquea solo).
  const [quitadas, setQuitadas] = useState<Set<string>>(() => new Set())
  const marcadas = useMemo(() => new Set(filas.filter((f) => sePuedeMarcar(f) && !quitadas.has(f.clave)).map((f) => f.clave)), [filas, quitadas])
  const setMarcadas = (sig: Set<string>) => setQuitadas(new Set(filas.filter((f) => !sig.has(f.clave)).map((f) => f.clave)))
  const [frase, setFrase] = useState<string | null>(null)
  const vistas = useMemo(() => filtrar(filas, fl), [filas, fl])
  const n = useMemo(() => contarEstados(filas), [filas])
  const suma = useMemo(() => sumar(filas, marcadas), [filas, marcadas])
  const cambiar = (p: Partial<typeof fl>) => {
    const sig = { ...fl, ...p }
    const nuevo = new URLSearchParams(params)
    for (const k of ['q', 'con', 'tipo', 'de', 'a', 'est']) nuevo.delete(k)
    for (const [k, v] of Object.entries(filtroAUrl(sig))) nuevo.set(k, v)
    setParams(nuevo, { replace: true })
  }
  const alternarEstado = (e: Estado) => cambiar({ estados: fl.estados.includes(e) ? fl.estados.filter((x) => x !== e) : [...fl.estados, e] })
  const hayFiltro = JSON.stringify(fl) !== JSON.stringify(FILTRO_VACIO)
  const marcarVistas = (marcar: boolean) => {
    const sig = marcarLasQueSeVen(marcadas, vistas, marcar)
    setMarcadas(sig)
    const tocadas = vistas.filter(sePuedeMarcar).length
    setFrase(`${marcar ? 'Marcados' : 'Desmarcados'} ${tocadas} ${tocadas === 1 ? 'recibo' : 'recibos'}${vistas.length > tocadas ? ` (${vistas.length - tocadas} no cuadran con GoCardless y no se pueden marcar)` : ''}. Ahora hay ${sig.size} marcados de ${filas.length}.`)
  }
  const alternar = (f: FilaCobro) => {
    const s = new Set(marcadas)
    if (s.has(f.clave)) s.delete(f.clave); else s.add(f.clave)
    setMarcadas(s)
    setFrase(`${s.has(f.clave) ? 'Marcado' : 'Desmarcado'}: ${f.cliente}, ${euros(importeQueManda(f))}. Ahora hay ${s.size} marcados de ${filas.length}.`)
  }

  if (filas.length === 0) return null
  return (
    <section className="g4-bloque g5-filtro" aria-labelledby="g5-filtro-t" data-bloque="filtro-cobro">
      <div className="g4-bloque-cabecera">
        <h2 id="g5-filtro-t" className="g4-bloque-titulo">Filtrar y elegir · {filas.length} recibos</h2>
        {hayFiltro && <button type="button" className="g4-enlace" onClick={() => cambiar({ ...FILTRO_VACIO })}>Quitar filtros</button>}
      </div>
      <p className="g5-apoyo">La selección manda a partir de SEL2: por ahora solo sirve para mirar y sumar. «Enviar el cobro» sigue siendo el de siempre. Lo que desmarques queda pendiente, no se pierde.</p>
      <div className="g5-filtro-campos">
        <label className="g4-campo g4-campo-azul">Buscar<input type="search" value={fl.q} placeholder="Cliente, NIF o código" onChange={(e) => cambiar({ q: e.target.value })} /></label>
        <label className="g4-campo g4-campo-azul">Concepto<input type="search" value={fl.concepto} placeholder="Qué se cobra" onChange={(e) => cambiar({ concepto: e.target.value })} /></label>
        <label className="g4-campo g4-campo-azul">Tipo de cliente
          <select value={fl.tipo} onChange={(e) => cambiar({ tipo: e.target.value as typeof fl.tipo })}>
            <option value="">Todos</option><option value="company">Sociedad</option><option value="self_employed">Autónomo</option>
          </select>
        </label>
        <label className="g4-campo g4-campo-azul">Desde (€)<input inputMode="decimal" value={fl.desde} onChange={(e) => cambiar({ desde: e.target.value })} /></label>
        <label className="g4-campo g4-campo-azul">Hasta (€)<input inputMode="decimal" value={fl.hasta} onChange={(e) => cambiar({ hasta: e.target.value })} /></label>
      </div>
      <div className="g5-filtro-chips" role="group" aria-label="Estado del recibo">
        {ESTADOS.map((e) => (
          <button key={e.id} type="button" className="g5-etiqueta g5-chip" aria-pressed={fl.estados.includes(e.id)}
            data-tono={e.id === 'no_cuadra' || e.id === 'frena' ? 'mal' : e.id === 'aviso' ? 'aviso' : fl.estados.includes(e.id) ? 'bien' : undefined}
            onClick={() => alternarEstado(e.id)}>{e.texto} · {n[e.id]}</button>
        ))}
      </div>
      <div className="g4-cabecera-acciones">
        <button type="button" className="g4-boton" onClick={() => marcarVistas(true)}>Marcar los {vistas.length} que se ven</button>
        <button type="button" className="g4-boton" onClick={() => marcarVistas(false)}>Desmarcar los {vistas.length} que se ven</button>
      </div>
      {frase && <p className="g5-frase" data-tono="bien" role="status">{frase}</p>}
      {vistas.length === 0 ? <p className="g4-nada">Ningún recibo con estos filtros.</p> : (
        <div className="g5-tabla-caja">
          <table className="g5-tabla" aria-label="Recibos del cobro">
            <thead><tr><th scope="col">Elegir</th><th scope="col">Cliente</th><th scope="col">Concepto</th><th scope="col" className="g5-num">GoCardless</th><th scope="col" className="g5-num">Sumied</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {vistas.map((f) => (
                <tr key={f.clave} data-fila-cobro={f.partyId} data-veredicto={noCuadra(f) ? 'parado' : undefined}>
                  <td><input type="checkbox" aria-label={`Marcar ${f.cliente}`} checked={marcadas.has(f.clave)} disabled={!sePuedeMarcar(f)} onChange={() => alternar(f)} /></td>
                  <td><Link to={rutaFicha(f.partyId)}>{f.cliente}</Link>{f.nif && <span className="g5-detalle"> {f.nif}</span>}</td>
                  <td>{f.conceptos.join(' · ') || '—'}</td>
                  <td className="g5-num">{f.gcCent !== null ? euros(f.gcCent) : '—'}</td>
                  <td className="g5-num">{euros(f.sumiedCent)}</td>
                  <td>{f.estados.map((e) => <span key={e} className="g5-etiqueta" data-tono={e === 'frena' || e === 'no_cuadra' ? 'mal' : e === 'aviso' ? 'aviso' : e === 'igual' ? 'bien' : undefined}>{ESTADOS.find((x) => x.id === e)?.texto}</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="g5-barra" role="status" aria-label="Lo marcado" data-barra="seleccion">
        <div className="g5-barra-textos">
          <b>{suma.marcadas} de {suma.total} recibos · {euros(suma.totalCent)}</b>
          <span>Base {euros(suma.baseCent)} · IVA {euros(suma.ivaCent)} · Fuera: {euros(suma.fueraCent)}</span>
        </div>
      </div>
    </section>
  )
}
