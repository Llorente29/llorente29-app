// src/modules/conta/automatizacion/CarpetasDeClientes.tsx
//
// DSP1 · Configuración del despacho › Automatización: el despacho comparte con el lector de Sumied, solo para leer, la carpeta donde tiene las de
// sus clientes. Sumied propone cuál es de cada uno (por el NIF o por el nombre), una persona lo repasa y desde ahí se leen solas.
import { useState } from 'react'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useLeer } from '@/modules/conta/libros/contexto'
import { correoDelLector, mirarDespacho, ponerCarpetasDelDespacho, type MiradaDespacho } from '@/modules/conta/services/driveService'

const primeroDeMes = () => { const h = new Date(); return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01` }
const clientes = (n: number) => (n === 1 ? '1 cliente' : `${n} clientes`)

export function CarpetasDeClientes({ cuenta, quien }: { cuenta: string; quien: string | null }) {
  const lector = useLeer(() => correoDelLector(), 'lector')
  const [enlace, setEnlace] = useState('')
  const [desde, setDesde] = useState(primeroDeMes)
  const [mirada, setMirada] = useState<Extract<MiradaDespacho, { ok: true }> | null>(null)
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set())
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; tono?: 'falta' } | null>(null)
  const correo = lector.datos?.ok ? lector.datos.correo ?? null : null

  const con = async (que: string, f: () => Promise<{ texto: string; tono?: 'falta' } | null>) => {
    setOcupado(que); setAviso(null)
    try { setAviso(await f()) } catch (e) { setAviso({ texto: e instanceof Error ? e.message : String(e), tono: 'falta' }) } finally { setOcupado(null) }
  }
  const buscar = () => con('Buscando la carpeta de cada cliente…', async () => {
    const r = await mirarDespacho(cuenta, enlace)
    if (!r.ok) { setMirada(null); return { texto: r.texto, tono: 'falta' } }
    setMirada(r); setFuera(new Set())
    return null
  })
  const halladas = (mirada?.empresas ?? []).flatMap((e) => (e.carpeta ? [{ ...e, carpeta: e.carpeta }] : []))
  const sin = (mirada?.empresas ?? []).filter((e) => !e.carpeta)
  const elegidas = halladas.filter((e) => !fuera.has(e.empresa))
  const encender = () => con('Guardando…', async () => {
    const r = await ponerCarpetasDelDespacho(cuenta, mirada!.madre, elegidas.map((e) => ({ empresa: e.empresa, carpeta: e.carpeta.id, nombre: e.carpeta.nombre })), desde, quien)
    setMirada(null); setEnlace('')
    return { texto: `Hecho. Desde ahora se ${r.puestas === 1 ? 'lee la carpeta' : 'leen las carpetas'} de ${clientes(r.puestas)}.${r.ya_tenian ? ` ${clientes(r.ya_tenian)} ya la ${r.ya_tenian === 1 ? 'tenía' : 'tenían'} y no se ${r.ya_tenian === 1 ? 'toca' : 'tocan'}.` : ''} Las facturas irán llegando a Documentos a lo largo del día.` }
  })

  return (
    <section className="cxdo-tarjeta" aria-label="Las carpetas de tus clientes" data-prueba="carpetas-de-clientes">
      <header className="cxdo-columna-cabeza"><h2 className="cxdo-columna-titulo">Leer las carpetas de Drive de tus clientes</h2></header>
      <div className="cxdo-correo-cuerpo">
        <p className="cxdo-correo-nota">
          Si tienes en Google Drive una carpeta con una subcarpeta por cliente, {MARCA.nombre} lee las facturas que haya en cada una. Solo lee: no cambia, no mueve y no borra nada.
        </p>
        <ol className="cxdo-drive-pasos">
          <li>
            Comparte esa carpeta, como <strong>Lector</strong>, con{' '}
            {correo
              ? <><strong className="cxdo-drive-lector">{correo}</strong> <button type="button" className="cxdo-enlace" onClick={() => void navigator.clipboard?.writeText(correo)}>Copiar</button></>
              : <span data-tono="duda">{lector.error ?? lector.datos?.texto ?? 'el lector…'}</span>}
          </li>
          <li>
            <label>Pega su enlace{' '}
              <input className="s-campo" type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
            </label>{' '}
            <button type="button" className="cxdo-boton-azul" disabled={!!ocupado} onClick={() => void buscar()}>Buscar a mis clientes</button>
            <span className="cxdo-correo-nota"> Si ya lo hiciste antes y solo hay clientes nuevos, no hace falta el enlace.</span>
          </li>
        </ol>

        {mirada && (
          <div className="aut-halladas" data-prueba="carpetas-halladas">
            <p className="cxdo-correo-nota">
              En «{mirada.nombre}» hay {mirada.subcarpetas} {mirada.subcarpetas === 1 ? 'subcarpeta' : 'subcarpetas'}. He encontrado la de {clientes(halladas.length)}.
              {mirada.ya > 0 && (mirada.ya === 1 ? ' Otro cliente ya tiene la suya y no se toca.' : ` Otros ${clientes(mirada.ya)} ya tienen la suya y no se tocan.`)}
            </p>
            {halladas.length > 0 && <>
              <p className="cxdo-correo-nota">Repásalas y quita la marca de las que no quieras leer:</p>
              <ul className="aut-empresas">
                {halladas.map((e) => (
                  <li key={e.empresa}>
                    <label><input type="checkbox" checked={!fuera.has(e.empresa)} disabled={!!ocupado}
                      onChange={() => setFuera((f) => { const n = new Set(f); if (!n.delete(e.empresa)) n.add(e.empresa); return n })} />
                      {e.nombre} <span className="aut-nota">· carpeta «{e.carpeta.nombre}»</span></label>
                  </li>
                ))}
              </ul>
              <p className="cxdo-correo-nota">
                <label>Carga las facturas desde el{' '}<input className="s-campo" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>{' '}
                <button type="button" className="cxdo-boton-azul" disabled={!!ocupado || !elegidas.length || !desde} onClick={() => void encender()}>Leer las de {clientes(elegidas.length)}</button>
              </p>
            </>}
            {sin.length > 0 && (
              <details>
                <summary>{clientes(sin.length)} sin carpeta clara</summary>
                <p className="cxdo-correo-nota">Pon su NIF en el nombre de su carpeta y vuelve a buscar, o indícala en la empresa, en Ajustes › Automatización.</p>
                <ul className="aut-empresas">{sin.map((e) => <li key={e.empresa}>{e.nombre} <span className="aut-nota">· {e.porque}</span></li>)}</ul>
              </details>
            )}
          </div>
        )}
        {ocupado && <p className="cxdo-correo-nota" role="status">{ocupado}</p>}
        {aviso && <p className="s-aviso-lista" data-tono={aviso.tono} role={aviso.tono ? 'alert' : 'status'}>{aviso.texto}</p>}
      </div>
    </section>
  )
}
