// src/modules/conta/seleccion/piezas.tsx
//
// E7a · Las piezas que comparten la ventana «Selección de empresa» y Despacho › Empresas (maqueta E7): la barra de
// filtros (con los de ERP10 que aún no tienen datos, apagados) y la rejilla calcada de ERP10 con la estrella, el código,
// la empresa, el NIF, la población y la provincia; «Pendiente» y «En Sumied», apagadas hasta la E7b–E7d.

import { Fragment, type ReactNode } from 'react'
import { ChevronDown, Search, Star, User } from 'lucide-react'
import { AUN_NO, claveDe, resaltar, rotulo, siglas, type Despacho, type EmpresaLista, type Filtros, type Grupo, type Pestana } from './modelo'
import type { Persona } from '@/modules/conta/services/seleccionEmpresaService'

/** Un interruptor de la barra. Apagado (sin datos aún): se ve, no hace nada y dice por qué. */
function Interruptor({ rotulo: texto, puesto = false, alCambiar }: { rotulo: string; puesto?: boolean; alCambiar?: () => void }) {
  const apagado = !alCambiar
  return (
    <button type="button" className="e7-tgl" aria-pressed={puesto} aria-disabled={apagado || undefined}
      title={apagado ? `${texto}: ${AUN_NO} Llega con la lista de ERP10.` : undefined} onClick={alCambiar}>
      {texto}<span className="e7-sw" aria-hidden="true" />
    </button>
  )
}

/** Lo buscado, con lo que encaja en amarillo. */
export function Resaltado({ texto, busca }: { texto: string; busca: string }) {
  const r = resaltar(texto, busca)
  return r ? <>{r[0]}<mark>{r[1]}</mark>{r[2]}</> : <>{texto}</>
}

export function BarraFiltros({ busca, alBuscar, filtros, alFiltrar, despacho, personas, refBusca, compacta = false, alTeclaBusca }: {
  busca: string
  alBuscar: (q: string) => void
  filtros: Filtros
  alFiltrar: (f: Filtros) => void
  despacho: Despacho | null
  personas: Persona[]
  refBusca?: React.Ref<HTMLInputElement>
  compacta?: boolean
  alTeclaBusca?: (e: React.KeyboardEvent<HTMLInputElement>) => void
}) {
  return (
    <div className="e7-selbar" role="search">
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
        <label className="e7-selq">
          <Search aria-hidden="true" />
          <input ref={refBusca} type="search" value={busca} onChange={(e) => alBuscar(e.target.value)} onKeyDown={alTeclaBusca}
            placeholder="Código, nombre o NIF…" aria-label="Buscar empresa por código, nombre o NIF" autoComplete="off" spellCheck={false} />
        </label>
      </div>
      {!compacta && despacho && (
        <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
          <div className="e7-deslogo" title={despacho.nombre}>{despacho.logo ? <img src={despacho.logo} alt={despacho.nombre} /> : siglas(despacho.nombre)}</div>
        </div>
      )}
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b><div className="e7-tg"><Interruptor rotulo="Laboral" /></div></div>
      <div className="e7-fgr"><b>Contabilidad</b><div className="e7-tg"><Interruptor rotulo="General" /><Interruptor rotulo="Directa" /><Interruptor rotulo="Módulos" /></div></div>
      <div className="e7-fgr"><b className="e7-nada">&nbsp;</b><div className="e7-tg"><Interruptor rotulo="Obligaciones" /></div></div>
      <div className="e7-fgr"><b>Facturación</b><div className="e7-tg"><Interruptor rotulo="Servicios" /></div></div>
      {!compacta && despacho && (
        <div className="e7-fgr"><b className="e7-nada">&nbsp;</b>
          <label className="e7-selsel" title="Las empresas de un responsable">
            <User aria-hidden="true" /><span className="e7-rotulo e7-gris">Responsable</span>
            <select value={filtros.responsable ?? ''} aria-label="Responsable"
              onChange={(e) => alFiltrar({ ...filtros, responsable: e.target.value || null })}>
              <option value="">Todos</option>
              {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              <option value="sin">Sin responsable</option>
            </select>
            <ChevronDown className="e7-flecha" aria-hidden="true" />
          </label>
        </div>
      )}
      <div className="e7-fgr e7-der"><b className="e7-nada">&nbsp;</b>
        <div className="e7-tg"><Interruptor rotulo="Incluir no activas" puesto={filtros.noActivas} alCambiar={() => alFiltrar({ ...filtros, noActivas: !filtros.noActivas })} /></div>
      </div>
    </div>
  )
}

export interface PropsRejilla {
  grupos: Grupo[]
  /** La fila marcada, por su orden al recorrer (enFila). */
  marcada: number
  busca: string
  abiertaId: string | null
  corta?: boolean
  alMarcar: (i: number) => void
  alAbrir: (i: number) => void
  alFijar?: (e: EmpresaLista) => void
  vacia: ReactNode
}

/** La rejilla calcada de ERP10, con las columnas de la maqueta. */
export function Rejilla({ grupos, marcada, busca, abiertaId, corta = false, alMarcar, alAbrir, alFijar, vacia }: PropsRejilla) {
  const conPendiente = !corta
  const n = conPendiente ? 12 : 11
  const h = corta ? ['Lab.', 'Contab.', 'Oblig.', 'Fact.'] : ['Laboral', 'Contabilidad', 'Obligaciones', 'Facturación']
  const filas = grupos.flatMap((g) => g.filas)
  // Dónde empieza cada grupo al recorrer la rejilla con las flechas (enFila).
  const desde = grupos.map((_, k) => grupos.slice(0, k).reduce((n, g) => n + g.filas.length, 0))
  return (
    <table className="e7-se" aria-label="Empresas" aria-rowcount={filas.length}>
      <thead>
        <tr>
          <th className="e7-str" title="Fijadas"><Star aria-label="Fijada" /></th>
          <th style={{ textAlign: 'right' }}>Código</th><th>Empresa</th><th>N.I.F.</th><th>Población</th><th>Provincia</th>
          {h.map((x) => <th key={x} className="e7-c e7-apagada" title={`${AUN_NO} Llega con la lista de ERP10.`}>{x}</th>)}
          {conPendiente && <th className="e7-mj e7-apagada" title={AUN_NO}>Pendiente <span className="e7-mejora">mejora</span></th>}
          <th className="e7-es e7-mj e7-apagada" title={AUN_NO}>En Sumied <span className="e7-mejora">mejora</span></th>
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 && <tr><td colSpan={n} className="e7-vacia">{vacia}</td></tr>}
        {grupos.map((g, k) => (
          <Fragment key={g.id}>
            {g.titulo && <tr className="e7-grupo"><td colSpan={n}>{g.titulo}<span>{g.nota}</span></td></tr>}
            {g.filas.map((e, j) => {
              const yo = desde[k] + j
              const on = yo === marcada
              return (
                <tr key={`${g.id}:${claveDe(e)}`} aria-selected={on} data-fila={yo} data-activa={e.activa ? 'si' : 'no'} data-prueba="fila-empresa"
                  aria-label={rotulo(e)} onClick={() => alMarcar(yo)} onDoubleClick={() => alAbrir(yo)}>
                  <td className="e7-str" data-fijada={e.fijada ? 'si' : 'no'}>
                    {alFijar && e.empresa
                      ? <button type="button" title={e.fijada ? 'Quitar de arriba' : 'Fijar arriba'} aria-pressed={e.fijada} aria-label={e.fijada ? `Quitar ${e.nombre} de arriba` : `Fijar ${e.nombre} arriba`}
                          onClick={(ev) => { ev.stopPropagation(); alFijar(e) }}><Star aria-hidden="true" /></button>
                      : <Star aria-hidden="true" />}
                  </td>
                  <td className="e7-cod"><Resaltado texto={e.codigo ?? ''} busca={busca} /></td>
                  <td className="e7-emp" title={e.comercial && e.comercial !== e.nombre ? `${e.nombre} · ${e.comercial}` : e.nombre}>
                    <Resaltado texto={e.nombre} busca={busca} />
                    {e.empresa === abiertaId && <span className="e7-abierta">abierta</span>}
                    {!e.activa && <span className="e7-baja">no activa</span>}
                  </td>
                  <td className="e7-nif"><Resaltado texto={e.nif ?? ''} busca={busca} /></td>
                  <td className="e7-pob">{e.poblacion ?? ''}</td>
                  <td className="e7-prov">{e.provincia ?? ''}</td>
                  <td className="e7-c" /><td className="e7-c" /><td className="e7-c" /><td className="e7-c" />
                  {conPendiente && <td className="e7-apagada" />}
                  <td className="e7-es e7-apagada" />
                </tr>
              )
            })}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

export function Contador({ n, texto }: { n: number; texto: string }) {
  return <span className="e7-cuenta" data-prueba="contador-empresas" role="status"><b>{n}</b> <span>{texto}</span></span>
}

/**
 * Arreglo E7a (08/12) · Las cuentas de quien está en varias: una pestaña por cuenta, arriba de la ventana (los chips de la
 * maqueta E7). La elegida enseña sus empresas; la que está abierta ahora lleva un punto. Con una sola cuenta no sale.
 */
export function PestanasCuentas({ pestanas, vista, alElegir, movil = false }: {
  pestanas: Pestana[]
  vista: string | null
  alElegir: (id: string) => void
  movil?: boolean
}) {
  return (
    <div className={movil ? 'e7-cuentasm' : 'e7-cuentas'} role="group" aria-label="Tus cuentas" data-prueba="cuentas-seleccion">
      {!movil && <span className="e7-cuentas-rotulo">Tus cuentas</span>}
      <div className="e7-lchips">
        {pestanas.map((p) => (
          <button key={p.id} type="button" className="e7-lchip" aria-pressed={p.id === vista} data-prueba="cuenta-seleccion"
            title={p.abierta ? `${p.nombre} · la que tienes abierta` : `Ver las empresas de ${p.nombre}`} onClick={() => alElegir(p.id)}>
            {p.abierta && <span className="e7-punto" aria-label="abierta" />}
            {p.nombre}<b>{p.n}</b>
          </button>
        ))}
      </div>
    </div>
  )
}
