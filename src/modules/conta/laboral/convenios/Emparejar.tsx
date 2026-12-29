// src/modules/conta/laboral/convenios/Emparejar.tsx
//
// Las categorías de Cegid frente a las de una tabla que las llama de otra manera. Sumied propone; nada se guarda sin que
// una persona lo diga: una a una en su panel, o marcando las claras y confirmando la lista.

import { useState } from 'react'
import { Boton, Campo, Chip, Dialogo, Selector, Tarjeta } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { textoImporte, type Categoria } from './convenios'
import { fraseParejas, type FilaPareja } from './equivalencias'

type Ver = 'sin' | 'hechas' | 'todas'
const POR_PAGINA = 50

export interface Cambio { categoria: string; nueva: string | null; antes: string | null }

export default function Emparejar({ filas, destino, enVigor, ocupado, mal, movil, guardar, limpiar }: {
  filas: readonly FilaPareja[]
  destino: readonly Categoria[]
  enVigor: boolean
  ocupado: boolean
  mal: readonly string[]
  movil: boolean
  guardar: (cambios: Cambio[], hecho: () => void) => void
  limpiar: () => void
}) {
  const [ver, setVer] = useState<Ver>('sin')
  const [buscar, setBuscar] = useState('')
  const [cuantas, setCuantas] = useState(POR_PAGINA)
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [abierta, setAbierta] = useState<string | null>(null)
  const [elegida, setElegida] = useState('')
  const [confirmar, setConfirmar] = useState(false)

  const nombreDe = new Map(destino.map((c) => [c.categoria, c.nombre]))
  const texto = (categoria: string) => `${categoria} · ${nombreDe.get(categoria) ?? categoria}`
  const limpio = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = limpio(buscar.trim())
  const halladas = filas.filter((f) => (ver === 'todas' || (ver === 'hechas') === !!f.pareja) && (!q || limpio(`${f.categoria} ${f.nombre}`).includes(q)))
  const vistas = halladas.slice(0, cuantas)
  const sePuedeMarcar = (f: FilaPareja) => !f.pareja && f.propuesta.clara
  const elegidas = filas.filter((f) => marcadas.has(f.categoria) && sePuedeMarcar(f))
  const fila = filas.find((f) => f.categoria === abierta) ?? null
  const abrir = (f: FilaPareja) => { limpiar(); setElegida(f.pareja?.categoria ?? ''); setAbierta(f.categoria) }
  const cambiarVista = (cambio: () => void) => { cambio(); setCuantas(POR_PAGINA); setMarcadas(new Set()) }

  const propone = (f: FilaPareja) => (
    <span className="lab-conv-dos">
      <span>{f.propuesta.categoria ? texto(f.propuesta.categoria) : f.propuesta.posibles.length ? f.propuesta.posibles.join(' o ') : 'Nada'}</span>
      <small>{f.propuesta.motivo}</small>
    </span>
  )
  const estado = (f: FilaPareja) => (f.pareja ? <Chip tono="seguro">Emparejada</Chip> : f.propuesta.clara ? <Chip tono="neutro">Sin emparejar</Chip> : <Chip tono="duda">Hay que mirarla</Chip>)
  const columnas: ColumnaLista<FilaPareja>[] = [
    { id: 'cegid', titulo: 'Categoría de Cegid', prioridad: 1, minimo: 250, celda: (f) => (
      <span className="lab-conv-dos" data-prueba="conv-pareja">
        <strong>{f.nombre}</strong><small>{f.categoria} · {textoImporte(f.base)}{f.personas ? ` · ${f.personas === 1 ? '1 persona' : `${f.personas} personas`}` : ''}</small>
      </span>
    ) },
    { id: 'aqui', titulo: 'En esta tabla', prioridad: 1, minimo: 180, celda: (f) => (f.pareja
      ? <span className="lab-conv-dos"><strong>{texto(f.pareja.categoria)}</strong><small>{textoImporte(f.pareja.base)}</small></span>
      : <span className="lab-conv-gris">Sin decidir</span>) },
    { id: 'propone', titulo: 'Sumied propone', prioridad: 2, minimo: 250, celda: propone },
    { id: 'estado', titulo: 'Estado', prioridad: 3, minimo: 130, celda: estado },
  ]

  return (
    <>
      <Tarjeta>
        <p data-prueba="conv-parejas-cuenta">{fraseParejas(filas)}</p>
        <p className="lab-conv-gris">Emparejar no cambia la categoría ni el sueldo pactado de nadie: dice qué fila de esta tabla le toca a quien tenga la de Cegid.</p>
        {enVigor && <p className="s-aviso-lista" data-tono="duda" role="status">Hay una tabla en vigor de este convenio: si usa estos nombres, lo que guardes cuenta en las nóminas que se calculen desde ahora.</p>}
      </Tarjeta>
      <FiltrosLista>
        <FiltroBuscar valor={buscar} alCambiar={(t) => cambiarVista(() => setBuscar(t))} placeholder="Buscar un puesto o su número" etiqueta="Buscar una categoría de Cegid" />
        <FiltroSelector etiqueta="Ver" valor={ver} alCambiar={(x) => cambiarVista(() => setVer(x as Ver))}
          opciones={[{ valor: 'sin', texto: 'Sin emparejar' }, { valor: 'hechas', texto: 'Emparejadas' }, { valor: 'todas', texto: 'Todas' }]} />
        {elegidas.length > 0 && (
          <Boton variante="principal" data-prueba="conv-emparejar-marcadas" disabled={ocupado} onClick={() => { limpiar(); setConfirmar(true) }}>
            Revisar y emparejar {elegidas.length}
          </Boton>
        )}
      </FiltrosLista>
      {!fila && !confirmar && mal.length > 0 && <div className="s-aviso-lista" data-tono="falta" role="alert">{mal.map((m) => <p key={m}>{m}</p>)}</div>}
      <TablaLista etiqueta="Categorías de Cegid" columnas={columnas} filas={vistas} clave={(f) => f.categoria} nombre={(f) => `${f.nombre}, ${f.categoria}`} alAbrir={abrir} movil={movil}
        seleccion={{
          marcadas,
          alMarcar: (id, si) => setMarcadas((m) => { const n = new Set(m); if (si) n.add(id); else n.delete(id); return n }),
          // La casilla de la cabecera no llega a «todas» si alguna no se puede marcar: con las claras ya marcadas, las quita.
          alMarcarTodas: (si) => {
            const claras = vistas.filter(sePuedeMarcar).map((f) => f.categoria)
            setMarcadas((m) => new Set(si && !claras.every((c) => m.has(c)) ? claras : []))
          },
          bloqueo: (id) => {
            const f = filas.find((x) => x.categoria === id)
            return !f || sePuedeMarcar(f) ? null : f.pareja ? 'ya está emparejada' : 'no tiene una propuesta clara: ábrela y elige'
          },
        }}
        vacio={<p className="lab-conv-gris">Ninguna categoría con ese filtro.</p>}
        pie={halladas.length > cuantas ? <Boton onClick={() => setCuantas((n) => n + POR_PAGINA)}>Ver {Math.min(POR_PAGINA, halladas.length - cuantas)} más (se ven {cuantas} de {halladas.length})</Boton> : undefined}
        tarjeta={(f) => (
          <span className="lab-conv-dos" data-prueba="conv-pareja">
            <strong>{f.nombre}</strong><small>{f.categoria} · {textoImporte(f.base)}</small>
            <span>{f.pareja ? `Es ${texto(f.pareja.categoria)}` : f.propuesta.categoria ? `Propuesta: ${texto(f.propuesta.categoria)}` : 'Sin propuesta'}</span>
            <span>{estado(f)}</span>
          </span>
        )} />

      {fila && (
        <Dialogo lateral titulo={fila.nombre} explicacion={`Categoría ${fila.categoria} de Cegid, ${textoImporte(fila.base)}.`} alCerrar={() => setAbierta(null)}
          acciones={(
            <>
              <Boton onClick={() => setAbierta(null)}>Cerrar</Boton>
              <Boton variante="principal" data-prueba="conv-pareja-guardar" disabled={ocupado || elegida === (fila.pareja?.categoria ?? '')}
                onClick={() => guardar([{ categoria: fila.categoria, nueva: elegida || null, antes: fila.pareja?.categoria ?? null }], () => setAbierta(null))}>
                {elegida || !fila.pareja ? 'Guardar' : 'Quitar la pareja'}
              </Boton>
            </>
          )}>
          <Campo etiqueta="En esta tabla es">
            {(a) => <Selector {...a} valor={elegida} alCambiar={setElegida}
              opciones={[{ valor: '', texto: 'Sin decidir' }, ...destino.map((c) => ({ valor: c.categoria, texto: `${texto(c.categoria)} · ${textoImporte(c.base)}` }))]} />}
          </Campo>
          <dl className="lab-conv-datos">
            <div><dt>Sumied propone</dt><dd>{propone(fila)}</dd></div>
          </dl>
          {fila.propuesta.categoria && elegida !== fila.propuesta.categoria && <div><Boton onClick={() => setElegida(fila.propuesta.categoria!)}>Elegir la propuesta</Boton></div>}
          {mal.length > 0 && <div className="s-aviso-lista" data-tono="falta" role="alert">{mal.map((m) => <p key={m}>{m}</p>)}</div>}
        </Dialogo>
      )}

      {confirmar && (
        <Dialogo titulo={`Emparejar ${elegidas.length} ${elegidas.length === 1 ? 'categoría' : 'categorías'}`} alCerrar={() => setConfirmar(false)}
          explicacion="Coinciden en sueldo base y clase de local. Mira la lista antes de guardar; cada pareja se puede cambiar después."
          acciones={(
            <>
              <Boton onClick={() => setConfirmar(false)}>Cancelar</Boton>
              <Boton variante="principal" data-prueba="conv-emparejar-si" disabled={ocupado}
                onClick={() => guardar(elegidas.map((f) => ({ categoria: f.categoria, nueva: f.propuesta.categoria, antes: null })), () => { setConfirmar(false); setMarcadas(new Set()) })}>
                Emparejar
              </Boton>
            </>
          )}>
          <ul className="lab-conv-lista lab-conv-revisar">
            {elegidas.map((f) => <li key={f.categoria}>{f.categoria} · {f.nombre} → <strong>{texto(f.propuesta.categoria!)}</strong></li>)}
          </ul>
          {mal.length > 0 && <div className="s-aviso-lista" data-tono="falta" role="alert">{mal.map((m) => <p key={m}>{m}</p>)}</div>}
        </Dialogo>
      )}
    </>
  )
}
