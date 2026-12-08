// src/modules/conta/administracion/InformeAccesosPage.tsx
//
// Permisos (05/12) · «Informe de accesos», como ERP10: quién entró, cuándo y qué operación hizo (entradas, primera entrada,
// altas y bajas de usuarios, claves nuevas, enlaces y cambios de permisos). Filtros por usuario, fechas y operación.
// Salida a pantalla, Excel y PDF (la pieza común de exportar), y por correo (el PDF, adjuntándolo desde tu correo). Solo
// lo ve el administrador del despacho (conta_acceso_informe lo comprueba).

import { useEffect, useState } from 'react'
import { useApp } from '@/context/AppContext'
import { exportarTabla, type FormatoExportar } from '@/modules/conta/ui/tabla/exportar'
import { OPERACIONES, leerInforme, leerPersonas, type FilaInforme, type PersonaAcceso } from './permisos'
import './usuarios.css'
import './permisos.css'

const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
const haceUnMes = () => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) }
const cuando = (t: string) => new Date(t).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' })

/** El detalle en pocas palabras (sin correos ni claves: la base ya los quita). */
function detalleEnPalabras(f: FilaInforme): string {
  const d = f.detalle ?? {}
  if (f.operacion === 'permisos_cambiados') {
    const perfil = typeof d.perfil === 'string' ? d.perfil : ''
    const empresas = d.todas === false ? `${String(d.empresas ?? 0)} empresas` : 'todas las empresas'
    return [perfil && `perfil ${perfil}`, empresas].filter(Boolean).join(' · ')
  }
  if (typeof d.via === 'string') return d.via === 'usuario' ? 'con número o nombre de usuario' : `por ${d.via}`
  if (typeof d.numero === 'number' || typeof d.numero === 'string') return `usuario ${String(d.numero)}`
  return ''
}

export default function InformeAccesosPage() {
  const { activeAccountId } = useApp()
  const [filtros, setFiltros] = useState({ desde: haceUnMes(), hasta: hoy(), usuario: '', operacion: '' })
  const [personas, setPersonas] = useState<PersonaAcceso[]>([])
  const [filas, setFilas] = useState<FilaInforme[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Lo que se pidió con «Ver» (no se lee a cada letra de los filtros).
  const [consulta, setConsulta] = useState(filtros)

  useEffect(() => {
    if (!activeAccountId) return
    let vivo = true
    leerPersonas(activeAccountId).then((l) => { if (vivo) setPersonas(l) }).catch(() => { /* el informe dice el error */ })
    return () => { vivo = false }
  }, [activeAccountId])

  useEffect(() => {
    if (!activeAccountId) return
    let vivo = true
    leerInforme(activeAccountId, consulta)
      .then((l) => { if (vivo) { setFilas(l); setError(null) } })
      .catch((e: Error) => { if (vivo) { setFilas([]); setError(e.message) } })
    return () => { vivo = false }
  }, [activeAccountId, consulta])

  const salir = (formato: FormatoExportar) => {
    if (!filas?.length) return
    exportarTabla(formato, {
      nombre: `Informe de accesos ${filtros.desde} a ${filtros.hasta}`,
      titulo: 'Informe de accesos',
      subtitulo: `Del ${filtros.desde.split('-').reverse().join('/')} al ${filtros.hasta.split('-').reverse().join('/')}`,
      columnas: [{ titulo: 'Cuándo', peso: 2 }, { titulo: 'Usuario', peso: 2 }, { titulo: 'Operación', peso: 2 }, { titulo: 'Sobre', peso: 2 }, { titulo: 'Detalle', peso: 3 }],
      filas: filas.map((f) => [cuando(f.cuando), f.quien ?? '—', OPERACIONES[f.operacion] ?? f.operacion, f.sujeto ?? '', detalleEnPalabras(f)]),
    })
  }
  const porCorreo = () => {
    salir('pdf')
    const asunto = encodeURIComponent(`Informe de accesos del ${filtros.desde} al ${filtros.hasta}`)
    const cuerpo = encodeURIComponent('Te adjunto el informe de accesos de Sumied (el PDF que acaba de bajarse).')
    window.location.href = `mailto:?subject=${asunto}&body=${cuerpo}`
  }

  const poner = (k: keyof typeof filtros, v: string) => setFiltros((f) => ({ ...f, [k]: v }))
  return (
    <div className="adu acc" data-pantalla="informe-accesos">
      <div className="adu-titulo">Informe de accesos</div>
      <div className="adu-barra" role="toolbar" aria-label="Salida del informe">
        <button type="button" className="adu-btn" disabled={!filas?.length} onClick={() => salir('xlsx')}>Excel</button>
        <button type="button" className="adu-btn" disabled={!filas?.length} onClick={() => salir('pdf')}>PDF</button>
        <button type="button" className="adu-btn" disabled={!filas?.length} onClick={() => window.print()}>Imprimir</button>
        <button type="button" className="adu-btn" disabled={!filas?.length} onClick={porCorreo}>Por correo</button>
      </div>
      <form className="acc-filtros" onSubmit={(e) => { e.preventDefault(); setConsulta({ ...filtros }) }}>
        <label>Desde<input type="date" value={filtros.desde} onChange={(e) => poner('desde', e.target.value)} /></label>
        <label>Hasta<input type="date" value={filtros.hasta} onChange={(e) => poner('hasta', e.target.value)} /></label>
        <label>Usuario
          <select value={filtros.usuario} onChange={(e) => poner('usuario', e.target.value)}>
            <option value="">Todos</option>
            {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
          </select>
        </label>
        <label>Operación
          <select value={filtros.operacion} onChange={(e) => poner('operacion', e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(OPERACIONES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="submit" className="adu-btn">Ver</button>
      </form>
      {error && <div className="adu-aviso adu-mal" role="status">{error}</div>}
      <table className="adu-lista" aria-label="Informe de accesos">
        <thead><tr><th>Cuándo</th><th>Usuario</th><th>Operación</th><th>Sobre</th><th>Detalle</th></tr></thead>
        <tbody>
          {filas?.map((f, i) => (
            <tr key={`${f.cuando}-${i}`}>
              <td>{cuando(f.cuando)}</td><td>{f.quien ?? '—'}</td><td>{OPERACIONES[f.operacion] ?? f.operacion}</td><td>{f.sujeto ?? ''}</td><td>{detalleEnPalabras(f)}</td>
            </tr>
          ))}
          {filas && filas.length === 0 && !error && <tr><td colSpan={5} className="adu-vacio">Nada en esas fechas con esos filtros.</td></tr>}
          {!filas && <tr><td colSpan={5} className="adu-vacio">Buscando…</td></tr>}
        </tbody>
      </table>
      <p className="acc-pie">Como mucho, los 2.000 más recientes de los filtros elegidos.</p>
    </div>
  )
}
