// src/modules/conta/certificados/TraerLista.tsx
//
// NOT4 · Traer a Sumied la lista de certificados del ordenador del despacho: se baja el programa, se sube la lista que saca, se ve qué
// pasa con cada fila (todas, regla 7) y se apunta. Sumied recibe titular, NIF y fechas; nunca un certificado ni una clave.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AvisoHecho, Boton, Campo, Chip } from '@/modules/conta/diseno'
import { TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { useIsMobile } from '@/shell/useIsMobile'
import { apuntarLista, leerApuntados, leerClientes } from './api'
import { leerLista, QUE, repasar, type Renglon } from './lista'
import { diasHasta, fecha } from './modelo'

const TONO = { nuevo: 'seguro', caducado: 'falta', ya_esta: 'neutro', sustituido: 'neutro', sin_cliente: 'duda', repetido: 'duda', mal: 'falta' } as const
const ORDEN = ['mal', 'repetido', 'sin_cliente', 'caducado', 'nuevo', 'ya_esta', 'sustituido']
const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

export function TraerLista({ cuenta, irACliente }: { cuenta: string; irACliente: (party: string) => void }) {
  const qc = useQueryClient(), movil = useIsMobile()
  const [filas, setFilas] = useState<Renglon[] | null>(null)
  const [caducados, setCaducados] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)

  const probar = async (f: () => Promise<void>) => {
    setOcupado(true); setHecho(null)
    try { await f() } catch (e) { setHecho({ ok: false, texto: (e as Error).message }) } finally { setOcupado(false) }
  }
  const elegir = (archivo: File) => probar(async () => {
    setFilas(null)
    const leidas = leerLista(await archivo.text())
    if (!leidas.length) throw new Error('La lista está vacía: el programa no encontró ningún certificado.')
    const [clientes, apuntados] = await Promise.all([leerClientes(cuenta), leerApuntados(cuenta)])
    setFilas(repasar(leidas, clientes, apuntados))
  })
  const van = (filas ?? []).filter((r) => r.nuevo && (r.que === 'nuevo' || (caducados && r.que === 'caducado')))
  const pronto = van.filter((r) => diasHasta(r.nuevo!.caduca_el) <= 60).length
  const apuntar = () => probar(async () => {
    const x = await apuntarLista(cuenta, van.map((r) => ({ nuevo: r.nuevo!, renueva: r.renueva })))
    setFilas(null)
    setHecho({ ok: true, texto: `${n(x.apuntados, 'certificado apuntado', 'certificados apuntados')}${x.renovados ? `, y ${n(x.renovados, 'anterior queda como renovado', 'anteriores quedan como renovados')}` : ''}. Sumied avisará antes de que caduquen.` })
    for (const k of ['cyn-ficha', 'cyn-caducidades', 'cyn-pendientes']) void qc.invalidateQueries({ queryKey: [k, cuenta] })
  })

  const cuantos = (q: Renglon['que']) => (filas ?? []).filter((r) => r.que === q).length
  const columnas: ColumnaLista<Renglon>[] = [
    { id: 'que', titulo: 'Qué pasa', prioridad: 1, minimo: 160, celda: (r) => <Chip tono={TONO[r.que]}>{QUE[r.que]}</Chip> },
    { id: 'titular', titulo: 'Titular del certificado', prioridad: 1, minimo: 220, celda: (r) => r.titular },
    { id: 'nif', titulo: 'NIF', prioridad: 2, minimo: 110, celda: (r) => r.nif || '—' },
    { id: 'cliente', titulo: 'Cliente en Sumied', prioridad: 1, minimo: 200, celda: (r) => r.cliente ?? '—' },
    { id: 'caduca', titulo: 'Caduca el', prioridad: 2, minimo: 110, celda: (r) => (/^\d{4}-/.test(r.caduca) ? fecha(r.caduca) : r.caduca || '—') },
  ]
  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
      <ol style={{ margin: 0, listStyle: 'decimal', paddingLeft: 20, display: 'grid', gap: 8, fontSize: 14 }}>
        <li><a href="/descargas/lista-certificados.ps1" download>Baja el programa</a> y pásalo al ordenador donde están los certificados. Solo lee: no usa internet y no saca claves ni certificados.</li>
        <li>Ábrelo allí con PowerShell. Si están instalados en Windows: <code style={{ overflowWrap: 'anywhere' }}>powershell -ExecutionPolicy Bypass -File .\lista-certificados.ps1</code>. Si son archivos, añade <code style={{ overflowWrap: 'anywhere' }}>-Carpeta "D:\Certificados"</code> con vuestra carpeta.</li>
        <li>Trae aquí el archivo <strong>lista-certificados.csv</strong> que deja al lado.</li>
      </ol>
      <Campo etiqueta="La lista (lista-certificados.csv)">
        {(p) => <input {...p} type="file" accept=".csv,text/csv" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void elegir(f) }} />}
      </Campo>
      {hecho && <AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho>}
      {ocupado && !filas && <p>Leyendo la lista…</p>}
      {filas && <>
        <p style={{ margin: 0 }}>{n(filas.length, 'certificado en la lista', 'certificados en la lista')}: {ORDEN.filter((q) => cuantos(q as Renglon['que'])).map((q) => `${QUE[q as Renglon['que']]}, ${cuantos(q as Renglon['que'])}`).join(' · ')}.</p>
        {cuantos('caducado') > 0 && <label><input type="checkbox" checked={caducados} onChange={(e) => setCaducados(e.target.checked)} /> Apuntar también los ya caducados ({cuantos('caducado')})</label>}
        {pronto > 0 && <p style={{ margin: 0 }}>{n(pronto, 'caduca', 'caducan')} en menos de 60 días o ya {pronto === 1 ? 'ha' : 'han'} caducado: mañana Sumied creará {pronto === 1 ? 'su tarea' : 'sus tareas'} de renovación, según los avisos de Ajustes.</p>}
        <div><Boton variante="principal" disabled={ocupado || !van.length} onClick={() => void apuntar()}>{van.length ? `Apuntar ${n(van.length, 'certificado', 'certificados')}` : 'Nada nuevo que apuntar'}</Boton></div>
        <TablaLista etiqueta="La lista de certificados" columnas={columnas} filas={[...filas].sort((a, b) => ORDEN.indexOf(a.que) - ORDEN.indexOf(b.que))} clave={(r) => String(r.linea)} nombre={(r) => r.titular} alAbrir={(r) => { if (r.partyId) irACliente(r.partyId) }} movil={movil}
          tarjeta={(r) => <span style={{ display: 'grid', gap: 4 }}><strong>{r.titular}</strong><span>{r.cliente ?? r.nif}</span><span><Chip tono={TONO[r.que]}>{QUE[r.que]}</Chip></span></span>} vacio="La lista está vacía." />
      </>}
    </section>
  )
}
