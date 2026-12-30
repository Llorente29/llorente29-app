// src/modules/conta/certificados/Dehu.tsx
//
// DEH1 · Quién ha firmado para que el despacho recoja sus notificaciones de la DEHú, quién falta y con qué certificado puede firmar; y la
// conexión: si está preparada, probarla con un cliente (no apunta ni abre nada) y encenderla. No se escribe a ningún cliente desde aquí.
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AvisoHecho, Boton, Campo, Chip, Fecha, Selector } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { useIsMobile } from '@/shell/useIsMobile'
import { leerAjuste } from './api'
import { conexion, conQueFirma, encender, enVista, FIRMA, filtrar, leerDehu, marcar, puede, VISTAS, type EstadoFirma, type FilaDehu, type VistaDehu } from './firmas'
import { fecha } from './modelo'
import { Peticiones } from './firmas/Peticiones'

const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
const cuando = (f: FilaDehu) => f.estado === 'firmada' ? f.firmada_el : f.estado === 'retirada' ? f.retirada_el : f.pedida_el
type Hacer = (f: () => Promise<string>) => Promise<void>

export function Dehu({ cuenta, irACliente }: { cuenta: string; irACliente: (party: string) => void }) {
  const qc = useQueryClient(), movil = useIsMobile()
  const q = useQuery({ queryKey: ['cyn-dehu', cuenta], queryFn: () => leerDehu(cuenta) })
  const [vista, setVista] = useState<VistaDehu>('todos')
  const [buscar, setBuscar] = useState('')
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [estado, setEstado] = useState<EstadoFirma>('firmada')
  const [dia, setDia] = useState(hoy)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const filas = useMemo(() => filtrar(q.data ?? [], vista, buscar), [q.data, vista, buscar])

  const hacer: Hacer = async (f) => {
    setOcupado(true); setHecho(null)
    try { setHecho({ ok: true, texto: await f() }) } catch (e) { setHecho({ ok: false, texto: (e as Error).message }) } finally {
      setOcupado(false)
      for (const k of ['cyn-dehu', 'cyn-dehu-ajuste']) void qc.invalidateQueries({ queryKey: [k, cuenta] })
    }
  }
  const apuntar = () => hacer(async () => {
    const n = await marcar(cuenta, [...marcadas], estado, dia)
    setMarcadas(new Set())
    return `${n === 1 ? 'Apuntado 1 cliente' : `Apuntados ${n.toLocaleString('es-ES')} clientes`} como «${FIRMA[estado].nombre.toLowerCase()}».`
  })
  const cambiar = (ids: string[], si: boolean) => setMarcadas((m) => { const x = new Set(m); for (const id of ids) if (si) x.add(id); else x.delete(id); return x })

  const firma = (f: FilaDehu) => { const c = conQueFirma(f); return c === 'si' ? `Sí, hasta el ${fecha(f.certificado_hasta!)}` : c === 'caducado' ? `Caducó el ${fecha(f.certificado_hasta!)}` : 'No consta' }
  const columnas: ColumnaLista<FilaDehu>[] = [
    { id: 'cliente', titulo: 'Cliente', prioridad: 1, minimo: 220, celda: (f) => f.cliente },
    { id: 'nif', titulo: 'NIF', prioridad: 3, minimo: 110, celda: (f) => f.nif ?? 'Sin NIF' },
    { id: 'estado', titulo: 'Autorización', prioridad: 1, minimo: 180, celda: (f) => <><Chip tono={FIRMA[f.estado].tono}>{FIRMA[f.estado].nombre}</Chip>{cuando(f) && ` ${fecha(cuando(f)!)}`}</> },
    { id: 'certificado', titulo: 'Certificado para firmar', prioridad: 2, minimo: 170, celda: firma },
    { id: 'ultima', titulo: 'Última consulta', prioridad: 2, minimo: 170, celda: (f) => f.estado === 'firmada' && !f.nif ? <Chip tono="falta">Sin NIF no se puede consultar</Chip> : f.fallo ? <Chip tono="falta" titulo={f.fallo}>{f.fallo}</Chip> : f.correcta_at ? fecha(f.correcta_at) : '—' },
  ]
  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
      <p style={{ margin: 0, fontSize: 14 }}>Cada cliente autoriza al despacho una sola vez, con su certificado, y con eso Sumied puede consultar cada día lo que tiene pendiente en la DEHú, sin abrirlo.</p>
      <EstadoConexion cuenta={cuenta} firmadas={(q.data ?? []).filter((f) => f.estado === 'firmada')} hacer={hacer} ocupado={ocupado} />
      {q.data && <Peticiones cuenta={cuenta} filas={q.data} />}
      {hecho && <AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho>}
      {q.isError && <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>}
      <PestanasEstado etiqueta="Qué clientes ver" actual={vista} alCambiar={(v) => setVista(v as VistaDehu)} sinNumeros={!q.data}
        pestanas={(Object.keys(VISTAS) as VistaDehu[]).map((v) => ({ id: v, etiqueta: VISTAS[v], siempre: true, n: (q.data ?? []).filter((f) => enVista(f, v)).length }))} />
      <FiltrosLista><FiltroBuscar etiqueta="Buscar un cliente" placeholder="Nombre o NIF" valor={buscar} alCambiar={setBuscar} /></FiltrosLista>
      {marcadas.size > 0 && (
        <div role="group" aria-label="Apuntar a los marcados" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
          <Campo etiqueta="Apuntar como">{(c) => <Selector {...c} valor={estado} alCambiar={(v) => setEstado(v as EstadoFirma)}
            opciones={(Object.keys(FIRMA) as EstadoFirma[]).map((e) => ({ valor: e, texto: FIRMA[e].nombre }))} />}</Campo>
          {estado !== 'sin_pedir' && <Campo etiqueta="Con fecha">{(c) => <Fecha {...c} valor={dia} alCambiar={setDia} />}</Campo>}
          <Boton variante="principal" disabled={ocupado || (estado !== 'sin_pedir' && !dia)} onClick={() => void apuntar()}>{marcadas.size === 1 ? 'Apuntar 1 cliente' : `Apuntar ${marcadas.size.toLocaleString('es-ES')} clientes`}</Boton>
          <Boton variante="fantasma" onClick={() => setMarcadas(new Set())}>Quitar las marcas</Boton>
        </div>)}
      <TablaLista etiqueta="Autorizaciones de la DEHú" columnas={columnas} filas={filas} clave={(f) => f.party_id} nombre={(f) => f.cliente} alAbrir={(f) => irACliente(f.party_id)} movil={movil}
        seleccion={{ marcadas, alMarcar: (id, si) => cambiar([id], si), alMarcarTodas: (si) => cambiar(filas.map((f) => f.party_id), si) }}
        tarjeta={(f) => <span style={{ display: 'grid', gap: 4 }}><strong>{f.cliente}</strong><span><Chip tono={FIRMA[f.estado].tono}>{FIRMA[f.estado].nombre}</Chip></span><span>Certificado: {firma(f)}</span></span>}
        vacio={q.isLoading ? 'Leyendo los clientes…' : q.isError ? 'No se han podido leer.' : 'Ninguno con lo que has elegido.'} />
    </section>
  )
}

function EstadoConexion({ cuenta, firmadas, hacer, ocupado }: { cuenta: string; firmadas: readonly FilaDehu[]; hacer: Hacer; ocupado: boolean }) {
  const admin = useQuery({ queryKey: ['cyn-dehu-puede', cuenta], queryFn: () => puede(cuenta) })
  const ajuste = useQuery({ queryKey: ['cyn-dehu-ajuste', cuenta], queryFn: () => leerAjuste(cuenta) })
  const con = useQuery({ queryKey: ['cyn-dehu-conexion', cuenta], queryFn: () => conexion(cuenta), enabled: admin.data === true, retry: false })
  const [con_quien, setConQuien] = useState('')
  if (!admin.data) return null
  if (con.isError) return <AvisoHecho tono="falta">{(con.error as Error).message}</AvisoHecho>
  if (!con.data) return null
  const activa = !!ajuste.data?.dehu_activa
  if (!con.data.lista) return <p style={{ margin: 0 }}><Chip tono="neutro">Conexión apagada</Chip> Falta el alta del despacho en la DEHú y su certificado. Mientras, puedes ir apuntando quién ha firmado.</p>
  const quien = firmadas.find((f) => f.party_id === con_quien) ?? firmadas[0]
  return (
    <div role="group" aria-label="Conexión con la DEHú" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
      <Chip tono={activa ? 'seguro' : 'duda'}>{con.data.entorno === 'pruebas' ? 'Conexión de pruebas' : activa ? 'Encendida' : 'Lista, sin encender'}</Chip>
      {quien ? <>
        <Campo etiqueta="Probar con">{(c) => <Selector {...c} valor={quien.party_id} alCambiar={setConQuien} opciones={firmadas.map((f) => ({ valor: f.party_id, texto: f.cliente }))} />}</Campo>
        <Boton disabled={ocupado} onClick={() => void hacer(async () => {
          const r = await conexion(cuenta, quien.party_id)
          if (r.error) throw new Error(r.error)
          return `La DEHú ha contestado: ${quien.cliente} tiene ${r.pendientes === 1 ? '1 notificación pendiente' : `${r.pendientes} notificaciones pendientes`}. No se ha abierto ni apuntado ninguna.`
        })}>Probar</Boton>
      </> : <span>Para probarla, apunta primero a un cliente como «firmada».</span>}
      {con.data.entorno === 'real' && <Boton variante={activa ? 'fantasma' : 'secundario'} disabled={ocupado} onClick={() => void hacer(async () => {
        await encender(cuenta, !activa)
        return activa ? 'Recogida apagada. Lo recogido sigue en el buzón.' : `Recogida encendida: mañana, de madrugada, Sumied consultará por ${firmadas.length === 1 ? '1 cliente' : `${firmadas.length} clientes`}.`
      })}>{activa ? 'Apagar la recogida' : 'Encender la recogida'}</Boton>}
    </div>
  )
}
