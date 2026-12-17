// src/modules/conta/puerta/CarpetaDrive.tsx
//
// DRV1 · «Tu carpeta de Drive», en la Puerta (Julio, 17/12). Sumied lee una carpeta de Google Drive de la empresa
// cada 15 minutos y trae lo nuevo como si llegara por el correo de documentos: la misma lectura y la misma revisión.
// Se comparte la carpeta con el lector de Sumied (solo lectura), se pega su enlace, se dice desde qué fecha se
// cargan las facturas y se enciende. Cada pasada dice lo que trajo (regla 8). Solo la ve un administrador o encargado.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaDocumentos } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { diaYHora } from '@/lib/fechas'
import { comprobarCarpeta, correoDelLector, guardarCarpeta, leerCarpetas, pasarAhora, type CarpetaDrive as Carpeta } from '@/modules/conta/services/driveService'

const fecha = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }
const primeroDeMes = () => { const h = new Date(); return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01` }

type Aviso = { texto: string; tono?: 'falta' | 'duda' }

export function CarpetaDrive({ companyId, quien }: { companyId: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const carpetas = useLeer(() => leerCarpetas(companyId), `${companyId}:${vuelta}`)
  const lector = useLeer(() => correoDelLector(), 'lector')
  const [enlace, setEnlace] = useState('')
  const [desde, setDesde] = useState(primeroDeMes)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)

  // Quien no es administrador ni encargado no la ve (la base no le deja leerla).
  if (carpetas.error && /administrador|encargado/i.test(carpetas.error)) return null
  const lista = carpetas.datos ?? []
  const correo = lector.datos?.ok ? lector.datos.correo ?? null : null

  const con = async (f: () => Promise<Aviso>) => {
    setOcupado(true); setAviso(null)
    try { setAviso(await f()) } catch (e) { setAviso({ texto: (e as Error).message, tono: 'falta' }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }

  const apuntar = () => con(async () => {
    const r = await comprobarCarpeta(companyId, enlace)
    if (!r.ok || !r.folder_id) return { texto: r.texto ?? 'No se ha podido comprobar la carpeta.', tono: 'falta' }
    const g = await guardarCarpeta(companyId, { folderId: r.folder_id, nombre: r.nombre ?? null, desde, activa: true }, quien)
    setEnlace('')
    const p = await pasarAhora(g.id)
    return { texto: `${r.texto} ${g.texto} Primera pasada: ${p.texto ?? 'en marcha.'}`, tono: p.ok === false ? 'duda' : undefined }
  })

  const cambiar = (c: Carpeta, activa: boolean) => con(async () => {
    const g = await guardarCarpeta(companyId, { folderId: c.folder_id, nombre: c.nombre, desde: c.desde, activa }, quien)
    return { texto: g.texto }
  })

  const pasar = (c: Carpeta) => con(async () => {
    const r = await pasarAhora(c.id)
    return { texto: `«${c.nombre ?? 'Carpeta'}»: ${r.texto ?? 'hecho.'}`, tono: r.ok === false ? 'falta' : undefined }
  })

  return (
    <section className="cxdo-tarjeta" aria-label="Tu carpeta de Drive" data-prueba="carpeta-drive">
      <header className="cxdo-columna-cabeza"><h2 className="cxdo-columna-titulo">Tu carpeta de Drive</h2></header>
      <div className="cxdo-correo-cuerpo">
        <p className="cxdo-correo-nota">
          Cada 15 minutos miro tu carpeta de Google Drive y sus subcarpetas, y traigo lo nuevo como si llegara por correo:
          lo leo y lo dejo para revisar. Nunca lo apunto dos veces y nunca escribo en tu Drive.
        </p>

        {lista.map((c) => (
          <div key={c.id} className="cxdo-drive" data-prueba="carpeta-drive-fila">
            <div className="cxdo-correo">
              <span className="cxdo-correo-dir">{c.nombre ?? 'Carpeta de Drive'}</span>
              <span className="cxdo-drive-botones">
                {c.activa && <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => void pasar(c)}>Mirar ahora</button>}
                <button type="button" className="cxdo-boton-blanco" disabled={ocupado} onClick={() => void cambiar(c, !c.activa)}>{c.activa ? 'Apagar' : 'Encender'}</button>
              </span>
            </div>
            <p className="cxdo-correo-nota">
              {c.activa ? 'Encendida' : <strong className="cxdo-apagada">Apagada: no se lee</strong>} · facturas desde el {fecha(c.desde)} · {c.facturas} {c.facturas === 1 ? 'factura traída' : 'facturas traídas'}
            </p>
            {c.ultima_pasada_at && (
              <p className="cxdo-correo-nota" data-tono={c.ultimo_fallo ? 'falta' : undefined} data-prueba="carpeta-drive-ultima">
                Última vez, {diaYHora(c.ultima_pasada_at)}: {c.ultimo_texto}{' '}
                {c.facturas > 0 && <Link to={rutaDocumentos()}>Verlas en Documentos</Link>}
              </p>
            )}
          </div>
        ))}

        {lista.length === 0 && (
          <ol className="cxdo-drive-pasos">
            <li>
              Comparte la carpeta, como <strong>Lector</strong>, con{' '}
              {correo
                ? <><strong className="cxdo-drive-lector">{correo}</strong> <button type="button" className="cxdo-enlace" onClick={() => void navigator.clipboard?.writeText(correo)}>Copiar</button></>
                : <span data-tono="duda">{lector.datos?.texto ?? 'el lector de Sumied'}</span>}
            </li>
            <li>
              <label>Pega el enlace de la carpeta{' '}
                <input className="s-campo" type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
              </label>
            </li>
            <li>
              <label>Carga las facturas desde el{' '}
                <input className="s-campo" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
              </label>
            </li>
            <li><button type="button" className="cxdo-boton-azul" disabled={ocupado || !enlace.trim() || !desde} onClick={() => void apuntar()}>{ocupado ? 'Comprobando…' : 'Comprobar y encender'}</button></li>
          </ol>
        )}

        {aviso && <p className="s-aviso-lista" data-tono={aviso.tono} role={aviso.tono ? 'alert' : 'status'} data-prueba="carpeta-drive-aviso">{aviso.texto}</p>}
      </div>
    </section>
  )
}
