// src/modules/conta/laboral/ficha/Tarjetas.tsx
//
// Las tarjetas de la ficha que enseñan datos y dejan cambiarlos: «Cambiar» abre las casillas en la misma tarjeta y
// guardar manda solo lo que ha cambiado. Quien no puede cambiar no ve el botón (y la base lo vuelve a mirar).

import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { Boton, Campo as Casilla, Fecha, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { horarioDe, type Dia } from '../alta/altaForm'
import { DIAS, cambiosDe, casillaDe, filaDe, semanaDe, textoDe, valorDe, type Campo, type Datos, type Fila, type Horario, type Listas } from './campos'

/** Guarda y dice qué pasó: null si fue bien; si no, el porqué. */
export type Guardar = (cambios: Record<string, unknown>) => Promise<string | null>

function Editable({ titulo, prueba, guardar, puede, vista, edicion, cambios, alAbrir }: {
  titulo: string; prueba: string; guardar: Guardar; puede: boolean
  vista: ReactNode; edicion: ReactNode; cambios: () => Record<string, unknown>; alAbrir: () => void
}) {
  const [abierta, setAbierta] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState('')
  async function enviar() {
    setOcupado(true); setFallo('')
    const porque = await guardar(cambios())
    setOcupado(false)
    if (porque === null) setAbierta(false)
    else setFallo(porque)
  }
  return (
    <div data-prueba={prueba}>
      <Tarjeta titulo={titulo} accion={puede && !abierta ? <Boton onClick={() => { alAbrir(); setFallo(''); setAbierta(true) }} data-prueba={`${prueba}-cambiar`}>Cambiar</Boton> : undefined}>
        {!abierta ? vista : (
          <form className="ficha-form" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
            {edicion}
            {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
            <div className="ficha-botones">
              <Boton variante="principal" type="submit" disabled={ocupado} data-prueba={`${prueba}-guardar`}>{ocupado ? 'Guardando…' : 'Guardar'}</Boton>
              <Boton variante="fantasma" onClick={() => setAbierta(false)}>Cancelar</Boton>
            </div>
          </form>
        )}
      </Tarjeta>
    </div>
  )
}

export function TarjetaDatos({ titulo, prueba, campos, fijos, datos, listas, puede, guardar, children }: {
  titulo: string; prueba: string; campos: Campo[]; datos: Datos; listas: Listas; puede: boolean; guardar: Guardar; children?: ReactNode
  /** Los que se enseñan pero no se cambian, y por qué. */
  fijos?: { es: (c: Campo) => boolean; porque: string }
}) {
  const [casillas, setCasillas] = useState<Record<string, string>>({})
  const clave = (c: Campo) => `${c.sec}.${c.col}`
  const seCambian = campos.filter((c) => !fijos?.es(c))
  const ver = (cuales: Campo[]) => (
    <dl className="ficha-datos">
      {cuales.map((c) => {
        const t = textoDe(c, filaDe(datos, c.sec)[c.col], listas)
        return <div key={clave(c)} data-prueba={c.prueba}><dt>{c.etiqueta}</dt><dd>{t || <span className="ficha-vacio">{c.falta ?? 'Sin poner'}</span>}</dd></div>
      })}
    </dl>
  )
  const poner = (c: Campo, v: string) => setCasillas((x) => ({ ...x, [clave(c)]: v }))
  return (
    <Editable titulo={titulo} prueba={prueba} guardar={guardar} puede={puede} alAbrir={() => setCasillas({})}
      cambios={() => cambiosDe(seCambian, datos, casillas)}
      vista={<>
        {ver(campos)}
        {children}
      </>}
      edicion={<><div className="ficha-casillas">
        {seCambian.map((c) => {
          const v = casillas[clave(c)] ?? casillaDe(c, filaDe(datos, c.sec)[c.col])
          const opciones = c.clase === 'sino' ? [{ valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }] : c.opciones?.(listas)
          return (
            <Casilla key={clave(c)} etiqueta={c.etiqueta}>
              {(x) => opciones
                // Un valor guardado que no está en la lista se enseña y se conserva.
                ? <Selector {...x} valor={v} alCambiar={(n) => poner(c, n)} opciones={[{ valor: '', texto: '—' }, ...opciones, ...(v && !opciones.some((o) => o.valor === v) ? [{ valor: v, texto: v }] : [])]} data-prueba={`${prueba}-${c.col}`} />
                : c.clase === 'fecha'
                  ? <Fecha {...x} valor={v} alCambiar={(n) => poner(c, n)} data-prueba={`${prueba}-${c.col}`} />
                  : <Texto {...x} valor={v} alCambiar={(n) => poner(c, n)} inputMode={c.clase === 'numero' || c.clase === 'entero' ? 'decimal' : undefined} data-prueba={`${prueba}-${c.col}`} />}
            </Casilla>
          )
        })}
      </div>
      {fijos && <><p className="s-apoyo">{fijos.porque}</p>{ver(campos.filter(fijos.es))}</>}
      </>}
    />
  )
}

export interface Columna { col: string; etiqueta: string; clase?: Campo['clase']; opciones?: { valor: string; texto: string }[]; fijo?: unknown }

/** Una lista de cosas (conceptos, bonificaciones, hijos, ascendientes): se añaden, se cambian y se quitan. */
export function TarjetaLista({ titulo, prueba, filas, columnas, anadir, vacio, puede, guardar, enviar, children, vista }: {
  titulo: string; prueba: string; filas: Fila[]; columnas: Columna[]; anadir: string; vacio: string; puede: boolean; guardar: Guardar
  /** La lista nueva, ya convertida, a los cambios que se mandan. */
  enviar: (filas: Fila[]) => Record<string, unknown>; children?: ReactNode
  /** Si la lista se enseña de otra manera (una tabla con su total), aquí. */
  vista?: ReactNode
}) {
  const [borrador, setBorrador] = useState<{ base: Fila; casillas: string[] }[]>([])
  const campo = (c: Columna): Campo => ({ sec: 'persona', col: c.col, etiqueta: c.etiqueta, clase: c.clase, opciones: c.opciones ? () => c.opciones! : undefined })
  const l: Listas = { catalogos: null, centros: [], categorias: [] }
  const poner = (i: number, j: number, v: string) => setBorrador((b) => b.map((f, n) => (n === i ? { ...f, casillas: f.casillas.map((x, m) => (m === j ? v : x)) } : f)))
  return (
    <Editable titulo={titulo} prueba={prueba} guardar={guardar} puede={puede}
      alAbrir={() => setBorrador(filas.map((f) => ({ base: f, casillas: columnas.map((c) => casillaDe(campo(c), f[c.col])) })))}
      cambios={() => enviar(borrador.map((f) => ({ ...f.base, ...Object.fromEntries(columnas.map((c, j) => [c.col, valorDe(campo(c), f.casillas[j])])) })))}
      vista={vista ?? <>
        {filas.length === 0 ? <p className="ficha-vacio">{vacio}</p> : (
          <ul className="ficha-lista">
            {filas.map((f, i) => <li key={i}>{columnas.map((c) => { const t = textoDe(campo(c), f[c.col], l); return t ? <span key={c.col}><small>{c.etiqueta}</small>{t}</span> : null })}</li>)}
          </ul>
        )}
        {children}
      </>}
      edicion={<>
        {borrador.map((f, i) => (
          <div key={i} className="ficha-casillas ficha-fila">
            {columnas.map((c, j) => {
              const opciones = c.clase === 'sino' ? [{ valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }] : c.opciones
              return (
                <Casilla key={c.col} etiqueta={c.etiqueta}>
                  {(x) => opciones
                    ? <Selector {...x} valor={f.casillas[j]} alCambiar={(v) => poner(i, j, v)} opciones={[{ valor: '', texto: '—' }, ...opciones]} />
                    : c.clase === 'fecha' ? <Fecha {...x} valor={f.casillas[j]} alCambiar={(v) => poner(i, j, v)} />
                    : <Texto {...x} valor={f.casillas[j]} alCambiar={(v) => poner(i, j, v)} data-prueba={`${prueba}-${c.col}`} />}
                </Casilla>
              )
            })}
            <Boton variante="fantasma" onClick={() => setBorrador((b) => b.filter((_, n) => n !== i))}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>
          </div>
        ))}
        <Boton onClick={() => setBorrador((b) => [...b, { base: {}, casillas: columnas.map(() => '') }])} data-prueba={`${prueba}-anadir`}>{anadir}</Boton>
      </>}
    />
  )
}

const TRAMOS = [['md', 'mañana desde'], ['mh', 'mañana hasta'], ['td', 'tarde desde'], ['th', 'tarde hasta']] as const

export function TarjetaHorario({ horario, puede, guardar }: { horario: Horario | null | undefined; puede: boolean; guardar: Guardar }) {
  const [semana, setSemana] = useState<Dia[]>([])
  const antes = semanaDe(horario)
  const tramo = (de: string, a: string) => (de && a ? `${de} a ${a}` : '')
  return (
    <Editable titulo="Horario de cada día" prueba="ficha-horario" guardar={guardar} puede={puede} alAbrir={() => setSemana(antes)}
      cambios={() => (JSON.stringify(semana) === JSON.stringify(antes) ? {} : { condicion: { horario: horarioDe(semana) ?? null } })}
      vista={<dl className="ficha-datos">{antes.map((d, i) => <div key={DIAS[i]}><dt>{DIAS[i]}</dt><dd>{[tramo(d.md, d.mh), tramo(d.td, d.th)].filter(Boolean).join(' y ') || <span className="ficha-vacio">Sin poner</span>}</dd></div>)}</dl>}
      edicion={<>{semana.map((d, i) => (
        <div key={DIAS[i]} className="ficha-horas">
          <b>{DIAS[i]}</b>
          {TRAMOS.map(([k, que]) => <input key={k} type="time" className="s-control" aria-label={`${DIAS[i]}, ${que}`} value={d[k]} onChange={(e) => setSemana((s) => s.map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)))} />)}
        </div>
      ))}</>}
    />
  )
}
