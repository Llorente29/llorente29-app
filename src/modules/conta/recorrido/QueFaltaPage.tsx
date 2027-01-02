// src/modules/conta/recorrido/QueFaltaPage.tsx
//
// REC1 · Clientes › «Qué falta por llegar» (maqueta aprobada por Julio el 02/01): lo recibido que no está en Sumied, lo que está sin validar y lo validado
// que no está en Cegid, de cualquier entrada. Solo lee. Solo administrador o encargado (lo decide la base).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaRevisarFactura } from '@/config/navegacion'
import { diaYHora } from '@/lib/fechas'
import { enGmail } from '@/modules/conta/automatizacion/porQueFalta'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { euros } from '@/modules/conta/lib/formato'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { leerRecorrido, leerRecorridoDe, type ClienteRecorrido, type DocRecorrido, type GrupoDoc, type Paso } from '@/modules/conta/services/recorridoService'
import { PASOS, celda, enlaceSeguro, entradas, filasDe, noCaben, nombreFuente, porqueDe, sinMirar, totalDelPaso, type Celda } from './recorrido'
import './recorrido.css'

const num = (n: number) => n.toLocaleString('es-ES')
const clientes = (n: number) => (n === 1 ? '1 cliente' : `${num(n)} clientes`)

/** Sin nada pendiente: «Al día» solo si se ha mirado todo. */
const limpio = (enParte: boolean) => (enParte ? 'Nada en lo mirado' : 'Al día')

function CeldaPaso({ c, titulo, enParte }: { c: Celda; titulo: string; enParte: boolean }) {
  const [texto, tono] = c.faltan ? [num(c.faltan), 'falta'] : c.guardados ? [`${num(c.guardados)} en su carpeta, sin leer`, 'sin'] : c.sin ? ['No se comprueba', 'sin'] : c.noToca ? ['No aplica', 'nada'] : c.curso ? [`${num(c.curso)} en curso`, 'nada'] : [limpio(enParte), enParte ? 'nada' : 'bien']
  return <td data-titulo={titulo}><span className="qf-celda" data-tono={tono}>{texto}</span>{c.faltan > 0 && c.sin && <span className="qf-y-sin">y no se comprueba todo</span>}</td>
}

function Documento({ d, abrir }: { d: DocRecorrido; abrir: (d: DocRecorrido) => void }) {
  const fuera = d.tipo === 'correo' && d.ref ? enGmail({ gmail_id: d.ref, en: d.enlace }) : enlaceSeguro(d.enlace)
  return (
    <li data-prueba="que-falta-documento">
      <div>
        <strong>{d.n > 1 ? `${num(d.n)} · ` : ''}{d.nombre}</strong>
        <span>{[nombreFuente(d.fuente), d.momento ? diaYHora(d.momento) : null, d.importe !== null ? euros(d.importe) : null, d.detalle].filter(Boolean).join(' · ')}</span>
        <span data-tono={d.grupo === 'falta' ? 'falta' : undefined}>{porqueDe(d)}</span>
      </div>
      {(d.tipo === 'recibida' || d.tipo === 'gasto') && d.ref
        ? <button type="button" className="qf-enlace" onClick={() => abrir(d)}>{d.tipo === 'recibida' ? 'Revisar' : 'Ver la factura'}</button>
        : fuera && <a className="qf-enlace" href={fuera} target="_blank" rel="noreferrer">{d.tipo === 'correo' ? 'Ver el correo' : 'Ver'}</a>}
    </li>
  )
}

const DETRAS: readonly { grupo: GrupoDoc; titulo: (n: number) => string }[] = [
  { grupo: 'curso', titulo: (n) => `En curso (${num(n)})` },
  { grupo: 'guardado', titulo: (n) => `Guardados en su carpeta de Drive, que Sumied no lee (${num(n)})` },
  { grupo: 'aparte', titulo: (n) => `Apartados, no son facturas suyas o son anteriores (${num(n)})` },
]

function Lista({ docs, abrir }: { docs: DocRecorrido[]; abrir: (d: DocRecorrido) => void }) {
  return <ul className="qf-docs">{docs.map((d, i) => <Documento key={`${d.tipo}:${d.ref}:${i}`} d={d} abrir={abrir} />)}</ul>
}

function Panel({ cuenta, cliente, fuentes, enParte, leido, paso, fuente, cerrar }: { cuenta: string; cliente: ClienteRecorrido; fuentes: Record<string, string>; enParte: boolean; leido: string; paso: Paso | null; fuente: string | null; cerrar: () => void }) {
  const r = useLeer(() => leerRecorridoDe(cuenta, cliente.clave), `rec:${cuenta}:${cliente.clave}:${leido}`)
  const empresas = useEmpresasSiHay()
  const navegar = useNavigate()
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titulo.current?.focus() }, [cliente.clave])
  const abrir = (d: DocRecorrido) => {
    if (cliente.company_id && empresas && cliente.company_id !== empresas.activa?.id) empresas.elegir(cliente.company_id)
    navegar(rutaRevisarFactura(d.ref!))
  }
  return (
    <aside className="qf-panel" aria-labelledby="qf-cliente" data-prueba="que-falta-panel">
      <header>
        <h2 id="qf-cliente" ref={titulo} tabIndex={-1}>{cliente.nombre}</h2>
        <button type="button" className="qf-enlace" onClick={cerrar}>Cerrar</button>
      </header>
      {r.error && <p className="qf-aviso" role="alert">No se han podido leer sus documentos: {r.error}</p>}
      {PASOS.filter((p) => paso === null || p.paso === paso).map((p) => {
        const c = celda({ fuentes }, cliente, p.paso, fuente)
        const suyos = (r.datos?.docs ?? []).filter((d) => d.paso === p.paso)
        const de = (g: GrupoDoc) => suyos.filter((d) => d.grupo === g && (fuente === null || d.fuente === fuente))
        const cortada = (g: GrupoDoc) => noCaben(suyos.filter((d) => d.grupo === g))
        return (
          <section key={p.paso} aria-labelledby={`qf-p${p.paso}`}>
            <h3 id={`qf-p${p.paso}`}><span>{p.titulo}</span><span data-tono={c.faltan ? 'falta' : undefined}>{c.faltan ? num(c.faltan) : c.sin ? 'No se comprueba' : c.noToca ? 'No aplica' : limpio(enParte && p.paso === 1)}</span></h3>
            {c.sin && <p className="qf-aviso">{c.sin}</p>}
            {!r.datos && !r.error && <p className="qf-nota" role="status">Leyendo…</p>}
            <Lista docs={de('falta')} abrir={abrir} />
            {cortada('falta') > 0 && <p className="qf-nota">Aquí salen los más recientes. Hay {num(cortada('falta'))} más.</p>}
            {DETRAS.map(({ grupo, titulo: t }) => {
              const n = cliente.docs.reduce((s, [q, f, g, x]) => s + (q === p.paso && g === grupo && (fuente === null || f === fuente) ? x : 0), 0)
              return n > 0 && (
                <details key={grupo}>
                  <summary>{t(n)}</summary>
                  <Lista docs={de(grupo)} abrir={abrir} />
                  {cortada(grupo) > 0 && <p className="qf-nota">Aquí salen los más recientes. Hay {num(cortada(grupo))} más.</p>}
                </details>
              )
            })}
          </section>
        )
      })}
    </aside>
  )
}

export default function QueFaltaPage() {
  const { accountId } = useCuentaConta()
  const r = useLeerConservando(accountId ? () => leerRecorrido(accountId) : null, `rec:${accountId}`, `rec:${accountId}`)
  const [paso, setPaso] = useState<Paso | null>(null)
  const [fuente, setFuente] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const d = r.datos
  const filas = useMemo(() => (d ? filasDe(d, { paso, fuente, busca }) : []), [d, paso, fuente, busca])
  const fuentes = useMemo(() => (d ? entradas(d) : []), [d])
  const faltaMirar = useMemo(() => (d ? sinMirar(d) : []), [d])
  const enParte = fuente === null && faltaMirar.length > 0
  const cliente = d?.clientes.find((c) => c.clave === abierto) ?? null

  return (
    <div className="qf" data-prueba="que-falta">
      <header className="qf-cabecera">
        <div>
          <h1>Qué falta por llegar</h1>
          <p>Documentos que se han quedado a mitad de camino, vengan de donde vengan.{d ? ` Mirado el ${diaYHora(d.leido_at)}.` : ''}</p>
        </div>
        <div className="qf-acciones">
          <input type="search" aria-label="Buscar un cliente" placeholder="Buscar un cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <button type="button" className="qf-boton" disabled={r.cargando} onClick={r.recargar}>{r.cargando && d ? 'Mirando…' : 'Volver a mirar'}</button>
        </div>
      </header>
      {r.error && <p className="qf-aviso" role="alert">No se ha podido mirar qué falta: {r.error}{d ? ' Lo que ves es de la vez anterior.' : ''}</p>}
      {!d && !r.error && <p className="qf-nota" role="status">Mirando correo, Drive, Sumied y Cegid…</p>}
      {d && (
        <>
          <div className="qf-pasos" role="group" aria-label="Filtrar por paso">
            {PASOS.map((p) => {
              const t = totalDelPaso(d, p.paso, fuente)
              return (
                <button key={p.paso} type="button" aria-pressed={paso === p.paso} onClick={() => setPaso(paso === p.paso ? null : p.paso)} data-prueba={`que-falta-paso-${p.paso}`}>
                  <span>{p.titulo}</span><strong>{num(t.faltan)}</strong>
                  <span data-tono="falta">{t.sin > 0 ? `Y ${clientes(t.sin)} que no se ${t.sin === 1 ? 'comprueba' : 'comprueban'}${t.faltan ? ' del todo' : ''}` : ''}</span>
                </button>
              )
            })}
          </div>
          {d.sueltos > 0 && <p className="qf-aviso">Hay {num(d.sueltos)} {d.sueltos === 1 ? 'documento' : 'documentos'} de empresas desactivadas, que no salen en la lista.</p>}
          {enParte && <p className="qf-aviso">Hay entradas que no se comprueban del todo para ningún cliente: {faltaMirar.map((f) => f.nombre).join(', ')}. Al elegirla en la lista se lee por qué.</p>}
          <div className="qf-cuerpo" data-abierto={cliente ? 'si' : undefined}>
            <section className="qf-fuentes" aria-labelledby="qf-entradas">
              <h2 id="qf-entradas">Por dónde ha llegado</h2>
              {fuentes.map((f) => (
                <button key={f.id} type="button" aria-pressed={fuente === f.id} onClick={() => setFuente(fuente === f.id ? null : f.id)}>
                  <span>{f.nombre}</span>
                  <span data-tono={f.faltan || f.sin ? 'falta' : 'bien'}>{f.faltan ? `${num(f.faltan)}${f.sin ? ' o más' : ''}` : f.sin ? 'No se comprueba' : 'Al día'}</span>
                </button>
              ))}
              {fuente && d.fuentes[fuente] && <p className="qf-aviso">{d.fuentes[fuente]}</p>}
            </section>
            <section className="qf-tabla" aria-label="Clientes">
              <table>
                <thead><tr><th scope="col">{clientes(filas.length)}</th>{PASOS.map((p) => <th key={p.paso} scope="col">{p.corto}</th>)}</tr></thead>
                <tbody>
                  {filas.map(({ cliente: c, celdas }) => (
                    <tr key={c.clave} data-abierta={abierto === c.clave ? 'si' : undefined} onClick={() => setAbierto(c.clave)}>
                      <th scope="row"><button type="button" aria-expanded={abierto === c.clave}>{c.nombre}</button></th>
                      {celdas.map((x, i) => <CeldaPaso key={PASOS[i].paso} c={x} titulo={PASOS[i].corto} enParte={enParte && i === 0} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
              {filas.length === 0 && <p className="qf-nota">{busca.trim() ? `Ningún cliente con «${busca.trim()}».` : 'Nada parado con este filtro.'}{(paso || fuente || busca) && <> <button type="button" className="qf-enlace" onClick={() => { setPaso(null); setFuente(null); setBusca('') }}>Quitar los filtros</button></>}</p>}
              <p className="qf-nota">«Al día» quiere decir comprobado y sin nada pendiente. «No se comprueba» quiere decir que Sumied no puede saberlo, y al abrir el cliente se lee por qué.</p>
            </section>
            {cliente && accountId && <Panel key={cliente.clave} cuenta={accountId} cliente={cliente} fuentes={d.fuentes} enParte={enParte} leido={d.leido_at} paso={paso} fuente={fuente} cerrar={() => setAbierto(null)} />}
          </div>
        </>
      )}
    </div>
  )
}
