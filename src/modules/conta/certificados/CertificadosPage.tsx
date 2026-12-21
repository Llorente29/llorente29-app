// src/modules/conta/certificados/CertificadosPage.tsx
//
// CRT02 · Despacho › Certificados y notificaciones (/conta/despacho/certificados), fase 1 (maqueta y plan en
// /mnt/project-files/certificados/). Cinco vistas: la bandeja de notificaciones del despacho (con alta a mano hasta que
// llegue el agente), los certificados que caducan, los apoderamientos pendientes, la ficha de un cliente y el ajuste del
// despacho. Reglas: nada se abre solo (abrir lo confirma una persona y dice qué plazo empieza); lo que no llega también
// se ve (vigilancia sin apoderamiento, caducadas sin abrir); cada botón dice qué ha hecho (regla 8); Sumied nunca
// guarda una clave ni un fichero de certificado.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useCuentaConta, leerDatosDeLaCuenta } from '@/modules/conta/cuenta/contratoCuenta'
import * as api from '@/modules/conta/certificados/api'
import {
  cifras, correoApoderamiento, DONDE, enlaceCorreo, ESTADOS, fecha, gruposCaducidad, ORGANISMOS_APODERAMIENTO, PARA,
  paraAbrirla, pareceClave, quePasa, TIPOS_CERTIFICADO, TIPOS_NOTIFICACION, type EstadoNotificacion, type FilaBandeja,
} from '@/modules/conta/certificados/modelo'

const TINTA = 'var(--g-16202e, #16202E)'
const GRIS = 'var(--g-5f6b7a, #5F6B7A)'
const AZUL = 'var(--g-0b4f7c, #0B4F7C)'
const COLOR = { rojo: '#C2362B', ambar: '#8A5300', verde: '#1E7B4E', gris: 'var(--g-8a95a3, #8A95A3)', normal: TINTA }
const caja: CSSProperties = { border: '1px solid var(--g-dce3eb, #DCE3EB)', borderRadius: 8, background: '#fff', padding: 14 }
const th: CSSProperties = { textAlign: 'left', fontWeight: 600, color: 'var(--g-0e3b38, #0E3B38)', background: 'var(--g-e3f1ee, #E3F1EE)', fontSize: 12, padding: '6px 8px', whiteSpace: 'nowrap' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--g-eef1f4, #EEF1F4)', fontSize: 13, color: TINTA, verticalAlign: 'middle', whiteSpace: 'nowrap' }
const peque: CSSProperties = { display: 'block', fontSize: 11, color: COLOR.gris }
const campo: CSSProperties = { border: '1px solid var(--g-c3cdd9, #C3CDD9)', borderRadius: 4, padding: '5px 7px', fontSize: 13, background: '#fff' }
const boton = (principal = false): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--g-dce3eb, #DCE3EB)', background: principal ? AZUL : '#fff', color: principal ? '#fff' : TINTA,
  borderRadius: 6, padding: '6px 11px', fontSize: 13, fontWeight: principal ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap',
})
const ESTADO_COLOR: Record<EstadoNotificacion, string> = { sin_abrir: COLOR.ambar, abierta: AZUL, contestada: COLOR.verde, archivada: COLOR.gris, caducada: 'var(--g-3b4656, #3B4656)' }

type Vista = 'bandeja' | 'caducidades' | 'apoderamientos' | 'cliente' | 'ajustes'
type Aviso = { ok: boolean; texto: string } | null

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

function Etiqueta({ children, color }: { children: ReactNode; color: string }) {
  return <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 999, color, background: 'var(--g-f1f4f8, #F1F4F8)', whiteSpace: 'nowrap' }}>{children}</span>
}

function Campo({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return <label style={{ display: 'grid', gap: 3, fontSize: 12, color: GRIS }}>{etiqueta}{children}</label>
}

export default function CertificadosPage() {
  const { accountId: cuenta } = useCuentaConta()
  const [vista, setVista] = useState<Vista>('bandeja')
  const [cliente, setCliente] = useState<string>('')
  const [aviso, setAviso] = useState<Aviso>(null)
  const clientes = useQuery({ queryKey: ['cyn-clientes', cuenta], queryFn: () => api.leerClientes(cuenta!), enabled: !!cuenta })
  const pendientes = useQuery({ queryKey: ['cyn-pendientes', cuenta], queryFn: () => api.leerPendientes(cuenta!), enabled: !!cuenta })

  if (!cuenta) return <p style={{ padding: 24, color: GRIS }}>Cargando…</p>
  const irACliente = (party: string) => { setCliente(party); setVista('cliente') }
  const pest = (v: Vista, t: string) => (
    <button type="button" role="tab" aria-selected={vista === v} onClick={() => { setVista(v); setAviso(null) }}
      style={{ border: 0, background: 'none', padding: '8px 12px', fontSize: 13, cursor: 'pointer', color: vista === v ? TINTA : GRIS,
        fontWeight: vista === v ? 600 : 400, borderBottom: `2px solid ${vista === v ? AZUL : 'transparent'}` }}>{t}</button>
  )

  return (
    <div style={{ padding: 20, display: 'grid', gap: 12, color: TINTA, maxWidth: 1280 }}>
      <header>
        <h1 style={{ fontSize: 20, fontWeight: 600, letterSpacing: -.3, margin: 0 }}>Certificados y notificaciones</h1>
        <p style={{ fontSize: 13, color: GRIS, margin: '4px 0 0' }}>
          Las notificaciones de todos los clientes, sus certificados y sus apoderamientos al despacho. Una notificación nunca se abre sola.
          Sumied no guarda la clave ni el archivo de ningún certificado: solo apunta cuál es, dónde está y cuándo caduca.
        </p>
      </header>
      <nav role="tablist" style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--g-dce3eb, #DCE3EB)' }}>
        {pest('bandeja', 'Notificaciones')}
        {pest('caducidades', 'Certificados que caducan')}
        {pest('apoderamientos', `Apoderamientos pendientes${pendientes.data?.length ? ` · ${pendientes.data.length}` : ''}`)}
        {pest('cliente', 'Por cliente')}
        {pest('ajustes', 'Ajustes')}
      </nav>
      {aviso && <p role={aviso.ok ? 'status' : 'alert'} style={{ margin: 0, fontSize: 13, color: aviso.ok ? COLOR.verde : COLOR.rojo }}>{aviso.texto}</p>}
      {vista === 'bandeja' && <Bandeja cuenta={cuenta} clientes={clientes.data ?? []} pendientes={pendientes.data?.length ?? 0}
        verPendientes={() => setVista('apoderamientos')} irACliente={irACliente} setAviso={setAviso} />}
      {vista === 'caducidades' && <Caducidades cuenta={cuenta} irACliente={irACliente} />}
      {vista === 'apoderamientos' && <Pendientes cuenta={cuenta} setAviso={setAviso} irACliente={irACliente} />}
      {vista === 'cliente' && <Cliente cuenta={cuenta} clientes={clientes.data ?? []} cliente={cliente} setCliente={setCliente} setAviso={setAviso} />}
      {vista === 'ajustes' && <Ajustes cuenta={cuenta} setAviso={setAviso} />}
    </div>
  )
}

// ── Notificaciones ───────────────────────────────────────────────────────────────────────────────────────────────────

function Bandeja({ cuenta, clientes, pendientes, verPendientes, irACliente, setAviso }: {
  cuenta: string; clientes: api.Cliente[]; pendientes: number; verPendientes: () => void; irACliente: (p: string) => void; setAviso: (a: Aviso) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cyn-bandeja', cuenta], queryFn: () => api.leerBandeja(cuenta) })
  const [filtro, setFiltro] = useState<EstadoNotificacion | ''>('')
  const [busca, setBusca] = useState('')
  const [abriendo, setAbriendo] = useState<FilaBandeja | null>(null)
  const [alta, setAlta] = useState(false)
  const recargar = () => { qc.invalidateQueries({ queryKey: ['cyn-bandeja', cuenta] }) }
  const contestar = useMutation({ mutationFn: (id: string) => api.contestar(id), onSuccess: (t) => { setAviso({ ok: true, texto: t }); recargar() }, onError: (e) => setAviso({ ok: false, texto: msg(e) }) })

  const filas = useMemo(() => q.data ?? [], [q.data])
  const c = cifras(filas)
  const vistas = filas.filter((f) => (!filtro || f.estado === filtro) && (!busca || `${f.cliente ?? ''} ${f.nif ?? ''} ${f.asunto}`.toLowerCase().includes(busca.toLowerCase())))
  const cifra = (k: EstadoNotificacion | '', t: string, n: number, sub: string, color: string) => (
    <button type="button" aria-pressed={filtro === k} onClick={() => setFiltro(filtro === k ? '' : k)}
      style={{ ...caja, padding: '8px 12px', textAlign: 'left', cursor: 'pointer', borderColor: filtro === k ? AZUL : 'var(--g-dce3eb, #DCE3EB)', background: filtro === k ? 'var(--g-e7f0f7, #E7F0F7)' : '#fff' }}>
      <span style={{ fontSize: 12, color: GRIS }}>{t}</span>
      <b style={{ display: 'block', fontSize: 20, color }}>{n}</b><span style={peque}>{sub}</span>
    </button>
  )

  if (q.isLoading) return <p style={{ color: GRIS }}>Cargando…</p>
  if (q.isError) return <p role="alert" style={{ color: COLOR.rojo }}>{msg(q.error)}</p>
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
        {cifra('sin_abrir', 'Sin abrir', c.sin_abrir, `${c.urgentes} caducan en 3 días o menos`, COLOR.ambar)}
        {cifra('abierta', 'Abiertas, por contestar', c.abierta, 'con plazo en marcha', AZUL)}
        {cifra('contestada', 'Contestadas', c.contestada, 'últimos 90 días', COLOR.verde)}
        {cifra('caducada', 'Caducadas sin abrir', c.caducada, 'se dieron por notificadas', COLOR.rojo)}
        {cifra('', 'Todas', c.todas, 'en la lista', GRIS)}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input aria-label="Buscar cliente, NIF o asunto" placeholder="Cliente, NIF o asunto" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ ...campo, width: 260 }} />
        <button type="button" style={boton(true)} onClick={() => setAlta(!alta)}>{alta ? 'Cerrar' : 'Apuntar una notificación'}</button>
        {pendientes > 0 && (
          <button type="button" onClick={verPendientes} style={{ ...boton(), marginLeft: 'auto', color: COLOR.ambar, borderColor: '#F0D49A', background: '#FFF9EC' }}>
            {pendientes} {pendientes === 1 ? 'cliente' : 'clientes'} con vigilancia no llegan a esta bandeja: falta el apoderamiento
          </button>
        )}
      </div>
      {alta && <AltaNotificacion cuenta={cuenta} clientes={clientes} hecho={(t) => { setAviso({ ok: true, texto: t }); setAlta(false); recargar() }} fallo={(t) => setAviso({ ok: false, texto: t })} />}
      {abriendo && <AbrirNotificacion fila={abriendo} cerrar={() => setAbriendo(null)}
        hecho={(t) => { setAviso({ ok: true, texto: t }); setAbriendo(null); recargar() }} fallo={(t) => setAviso({ ok: false, texto: t })} />}
      <div style={{ ...caja, padding: 0, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Cliente</th><th style={th}>Organismo</th><th style={th}>Asunto</th><th style={th}>Puesta a disposición</th>
            <th style={th}>Para abrirla</th><th style={th}>Estado</th><th style={th}>Responsable</th><th style={th} /></tr></thead>
          <tbody>
            {vistas.length === 0 && <tr><td colSpan={8} style={{ ...td, textAlign: 'center', color: GRIS, height: 60 }}>
              {filas.length === 0 ? 'Todavía no hay notificaciones apuntadas.' : 'Ninguna notificación encaja con lo que buscas.'}</td></tr>}
            {vistas.map((f) => {
              const p = paraAbrirla(f)
              return (
                <tr key={f.id} data-testid="cyn-fila">
                  <td style={td}><button type="button" onClick={() => irACliente(f.party_id)} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: TINTA, fontWeight: 500, textAlign: 'left' }}>{f.cliente ?? '—'}</button><span style={peque}>{f.nif ?? ''}</span></td>
                  <td style={td}>{f.organismo}</td>
                  <td style={{ ...td, whiteSpace: 'normal', maxWidth: 340 }}>{f.asunto}<span style={peque}>{TIPOS_NOTIFICACION[f.tipo] ?? f.tipo}{f.referencia ? ` · ${f.referencia}` : ''}</span></td>
                  <td style={td}>{fecha(f.puesta_at)}</td>
                  <td style={td}><span style={{ fontWeight: 600, color: COLOR[p.color] }}>{p.texto}</span><span style={peque}>{p.detalle}</span></td>
                  <td style={td}><Etiqueta color={ESTADO_COLOR[f.estado]}>{ESTADOS[f.estado]}</Etiqueta>
                    {f.plazo_hasta && f.estado === 'abierta' && <span style={peque}>contestar hasta el {fecha(f.plazo_hasta)}</span>}</td>
                  <td style={td}>{f.responsable ?? <i style={{ color: COLOR.gris }}>Sin asignar</i>}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    {f.estado === 'sin_abrir' && <button type="button" style={boton(true)} onClick={() => setAbriendo(f)}>Abrir…</button>}
                    {f.estado === 'abierta' && <button type="button" style={boton()} disabled={contestar.isPending} onClick={() => contestar.mutate(f.id)}>Marcar contestada</button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11, color: COLOR.gris, margin: 0 }}>
        Hasta que el agente del despacho lea la DEHú, las notificaciones se apuntan a mano. «Abrir» aquí apunta que alguien la ha abierto (en la DEHú o en la sede): empieza el plazo para contestar.
      </p>
    </section>
  )
}

function AltaNotificacion({ cuenta, clientes, hecho, fallo }: { cuenta: string; clientes: api.Cliente[]; hecho: (t: string) => void; fallo: (t: string) => void }) {
  const [d, setD] = useState({ party_id: '', organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: '', referencia: '', puesta: new Date().toISOString().slice(0, 10) })
  const m = useMutation({
    mutationFn: () => api.altaNotificacion(cuenta, { party_id: d.party_id, organismo: d.organismo, via: d.via, tipo: d.tipo, asunto: d.asunto, referencia: d.referencia || undefined, puesta_at: `${d.puesta}T09:00:00+01:00` }),
    onSuccess: () => hecho(`Apuntada: ${d.asunto} de ${clientes.find((c) => c.party_id === d.party_id)?.nombre ?? 'el cliente'}. Sin abrir: tiene 10 días para abrirla desde el ${fecha(d.puesta)}.`),
    onError: (e) => fallo(msg(e)),
  })
  const listo = d.party_id && d.asunto.trim() && d.organismo.trim()
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (listo) m.mutate() }} style={{ ...caja, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
      <Campo etiqueta="Cliente"><select style={campo} value={d.party_id} onChange={(e) => setD({ ...d, party_id: e.target.value })}>
        <option value="">Elige…</option>{clientes.map((c) => <option key={c.party_id} value={c.party_id}>{c.nombre}</option>)}</select></Campo>
      <Campo etiqueta="Organismo"><input style={campo} value={d.organismo} onChange={(e) => setD({ ...d, organismo: e.target.value })} /></Campo>
      <Campo etiqueta="Llega por"><select style={campo} value={d.via} onChange={(e) => setD({ ...d, via: e.target.value })}>
        <option value="dehu">DEHú</option><option value="seg_social">Sede de la Seguridad Social</option><option value="otra">Otra</option></select></Campo>
      <Campo etiqueta="Puesta a disposición"><input type="date" style={campo} value={d.puesta} onChange={(e) => setD({ ...d, puesta: e.target.value })} /></Campo>
      <Campo etiqueta="Tipo"><select style={campo} value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}>
        {Object.entries(TIPOS_NOTIFICACION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
      <div style={{ gridColumn: 'span 2' }}><Campo etiqueta="Asunto"><input style={{ ...campo, width: '100%' }} value={d.asunto} onChange={(e) => setD({ ...d, asunto: e.target.value })} /></Campo></div>
      <Campo etiqueta="Referencia (opcional)"><input style={campo} value={d.referencia} onChange={(e) => setD({ ...d, referencia: e.target.value })} /></Campo>
      <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" style={boton(true)} disabled={!listo || m.isPending}>{m.isPending ? 'Apuntando…' : 'Apuntar sin abrir'}</button>
      </div>
    </form>
  )
}

function AbrirNotificacion({ fila, cerrar, hecho, fallo }: { fila: FilaBandeja; cerrar: () => void; hecho: (t: string) => void; fallo: (t: string) => void }) {
  const prop = useQuery({ queryKey: ['cyn-plazo', fila.id], queryFn: () => api.plazoPropuesto(fila.id) })
  const [hasta, setHasta] = useState<string | null>(null)
  const valor = hasta ?? prop.data?.hasta ?? ''
  const m = useMutation({
    mutationFn: () => api.abrir(fila.id, valor || null, hasta !== null && hasta !== prop.data?.hasta ? 'persona' : 'tabla'),
    onSuccess: hecho, onError: (e) => fallo(msg(e)),
  })
  return (
    <section role="dialog" aria-label="Abrir la notificación" style={{ ...caja, borderColor: '#F0D49A', background: '#FFFBF2', display: 'grid', gap: 8 }}>
      <b>¿Abrir esta notificación?</b>
      <span style={{ fontSize: 13 }}>{fila.asunto} · {fila.cliente} · {fila.organismo} · puesta a disposición el {fecha(fila.puesta_at)}</span>
      <span style={{ fontSize: 13, color: '#5B3A00' }}>
        <b>Al abrirla empieza a contar el plazo para contestar.</b>{' '}
        {prop.data ? `Para este tipo, el despacho tiene ${prop.data.dias} días ${prop.data.habiles ? 'hábiles' : 'naturales'}.` : ''} Cámbialo si el documento dice otro.
      </span>
      <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
        <Campo etiqueta="Plazo para contestar hasta"><input type="date" style={campo} value={valor} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <span style={{ fontSize: 12, color: GRIS, flex: 1 }}>Queda anotado que la abres tú, ahora. Se crea la tarea del CRM para {fila.responsable ?? 'ti'}, con margen antes del final. No se avisa al cliente.</span>
        <button type="button" style={boton()} onClick={cerrar}>Volver</button>
        <button type="button" style={boton(true)} disabled={m.isPending} onClick={() => m.mutate()}>Abrir y empezar el plazo</button>
      </div>
    </section>
  )
}

// ── Certificados que caducan ─────────────────────────────────────────────────────────────────────────────────────────

function Caducidades({ cuenta, irACliente }: { cuenta: string; irACliente: (p: string) => void }) {
  const [dias, setDias] = useState(90)
  const q = useQuery({ queryKey: ['cyn-caducidades', cuenta, dias], queryFn: () => api.leerCaducidades(cuenta, dias) })
  if (q.isLoading) return <p style={{ color: GRIS }}>Cargando…</p>
  if (q.isError) return <p role="alert" style={{ color: COLOR.rojo }}>{msg(q.error)}</p>
  const grupos = gruposCaducidad(q.data ?? [])
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: GRIS }}>Los ya caducados sin dar de baja y los que caducan en los próximos</span>
        <select aria-label="Días" style={campo} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          <option value={30}>30 días</option><option value={90}>90 días</option><option value={180}>180 días</option></select>
      </div>
      <div style={{ ...caja, padding: 0, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Cliente</th><th style={th}>Tipo</th><th style={th}>Titular</th><th style={th}>Caduca el</th><th style={th}>Quedan</th><th style={th}>Dónde está</th><th style={th}>Renovación</th></tr></thead>
          <tbody>
            {grupos.length === 0 && <tr><td colSpan={7} style={{ ...td, textAlign: 'center', color: GRIS, height: 60 }}>Ningún certificado caduca en este tiempo.</td></tr>}
            {grupos.map((g) => [
              <tr key={g.titulo}><td colSpan={7} style={{ ...td, background: 'var(--g-f7f9fb, #F7F9FB)', fontSize: 11, fontWeight: 600, color: GRIS }}>{g.titulo} · {g.filas.length}</td></tr>,
              ...g.filas.map((c) => (
                <tr key={c.id}>
                  <td style={td}><button type="button" onClick={() => irACliente(c.party_id)} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', fontWeight: 500, color: TINTA }}>{c.cliente ?? '—'}</button><span style={peque}>{c.nif ?? ''}</span></td>
                  <td style={td}>{TIPOS_CERTIFICADO[c.tipo] ?? c.tipo}</td>
                  <td style={td}>{c.titular_nombre}</td>
                  <td style={td}>{fecha(c.caduca_el)}</td>
                  <td style={{ ...td, fontWeight: 600, color: c.quedan < 0 || c.quedan <= 15 ? COLOR.rojo : c.quedan <= 30 ? COLOR.ambar : TINTA }}>
                    {c.quedan < 0 ? `Caducó hace ${-c.quedan} días` : `${c.quedan} días`}</td>
                  <td style={td}>{DONDE[c.donde] ?? c.donde}{c.donde_detalle ? <span style={peque}>{c.donde_detalle}</span> : null}</td>
                  <td style={td}>{c.renovacion_tarea ? `Tarea ${c.renovacion_estado ?? 'creada'}` : <span style={{ color: COLOR.gris }}>Sin tarea todavía</span>}
                    <span style={peque}>{c.emision_contratada ? 'Emisión contratada' : 'Sin servicio de emisión: se cobra aparte'}</span></td>
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11, color: COLOR.gris, margin: 0 }}>Cada mañana Sumied crea la tarea de renovación cuando un certificado entra en el primer aviso del despacho (ver Ajustes).</p>
    </section>
  )
}

// ── Apoderamientos pendientes ────────────────────────────────────────────────────────────────────────────────────────

function Pendientes({ cuenta, setAviso, irACliente }: { cuenta: string; setAviso: (a: Aviso) => void; irACliente: (p: string) => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cyn-pendientes', cuenta], queryFn: () => api.leerPendientes(cuenta) })
  const despacho = useQuery({ queryKey: ['cyn-despacho', cuenta], queryFn: () => leerDatosDeLaCuenta(cuenta) })
  const [abierto, setAbierto] = useState<string | null>(null)
  const pedir = useMutation({
    mutationFn: (party: string) => api.pedirApoderamiento(cuenta, party),
    onSuccess: (_r, party) => {
      const c = q.data?.find((x) => x.party_id === party)
      setAviso({ ok: true, texto: `Apuntado: apoderamiento pedido a ${c?.cliente ?? 'el cliente'} hoy. Sigue en esta lista hasta que lo marques vigente en su ficha.` })
      setAbierto(null); qc.invalidateQueries({ queryKey: ['cyn-pendientes', cuenta] })
    },
    onError: (e) => setAviso({ ok: false, texto: msg(e) }),
  })
  if (q.isLoading) return <p style={{ color: GRIS }}>Cargando…</p>
  if (q.isError) return <p role="alert" style={{ color: COLOR.rojo }}>{msg(q.error)}</p>
  const filas = q.data ?? []
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>
        Clientes con la vigilancia contratada que no tienen vigente el apoderamiento para recibir notificaciones (GENERALNOT en Hacienda o el del REA).
        Mientras falte, sus notificaciones no llegan al despacho.
      </p>
      <div style={{ ...caja, padding: 0, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Cliente</th><th style={th}>Vigilancia desde</th><th style={th}>Qué pasa</th><th style={th} /></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={4} style={{ ...td, textAlign: 'center', color: GRIS, height: 60 }}>Todos los clientes con vigilancia tienen el apoderamiento vigente (o el despacho aún no ha dicho en Ajustes qué servicio es la vigilancia).</td></tr>}
            {filas.map((f) => {
              const correo = correoApoderamiento({ cliente: f.cliente ?? 'tu empresa', despacho: despacho.data?.razonSocial ?? despacho.data?.nombre ?? 'el despacho', nifDespacho: despacho.data?.nif ?? null })
              return [
                <tr key={f.party_id}>
                  <td style={td}><button type="button" onClick={() => irACliente(f.party_id)} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', fontWeight: 500, color: TINTA }}>{f.cliente ?? '—'}</button><span style={peque}>{f.nif ?? ''}</span></td>
                  <td style={td}>{fecha(f.vigilancia_desde)}</td>
                  <td style={td}><span style={{ fontWeight: 500, color: f.que_pasa === 'pedido' ? COLOR.ambar : COLOR.rojo }}>{quePasa(f.que_pasa)}</span>
                    <span style={peque}>{f.pedido_at ? `pedido el ${fecha(f.pedido_at)}` : 'sus notificaciones no llegan'}</span></td>
                  <td style={{ ...td, textAlign: 'right' }}><button type="button" style={boton(f.que_pasa !== 'pedido')} onClick={() => setAbierto(abierto === f.party_id ? null : f.party_id)}>
                    {f.que_pasa === 'pedido' ? 'Volver a pedirlo…' : 'Pedir apoderamiento…'}</button></td>
                </tr>,
                abierto === f.party_id && (
                  <tr key={`${f.party_id}-correo`}><td colSpan={4} style={{ ...td, background: 'var(--g-f7f9fb, #F7F9FB)' }}>
                    <div style={{ display: 'grid', gap: 8 }}>
                      <b style={{ fontSize: 13 }}>Asunto: {correo.asunto}</b>
                      <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13 }}>{correo.cuerpo}</pre>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
                        <span style={{ fontSize: 12, color: GRIS, marginRight: 'auto' }}>Nada sale solo: ábrelo en tu correo, cámbialo si quieres y envíalo tú. Después, apúntalo como pedido.</span>
                        <a href={enlaceCorreo('', correo)} style={{ ...boton(), textDecoration: 'none' }}>Abrir en mi correo</a>
                        <button type="button" style={boton(true)} disabled={pedir.isPending} onClick={() => pedir.mutate(f.party_id)}>Apuntar como pedido</button>
                      </div>
                    </div>
                  </td></tr>
                ),
              ]
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// ── Por cliente ──────────────────────────────────────────────────────────────────────────────────────────────────────

function Cliente({ cuenta, clientes, cliente, setCliente, setAviso }: {
  cuenta: string; clientes: api.Cliente[]; cliente: string; setCliente: (p: string) => void; setAviso: (a: Aviso) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cyn-ficha', cuenta, cliente], queryFn: () => api.leerFicha(cuenta, cliente), enabled: !!cliente })
  const [cert, setCert] = useState({ tipo: 'representante_pj', titular_nombre: '', emisor: 'FNMT', caduca_el: '', donde: 'cliente', donde_detalle: '' })
  const [apo, setApo] = useState({ organismo: 'aeat', para: 'notificaciones', codigo: 'GENERALNOT', hasta: '' })
  const nombre = clientes.find((c) => c.party_id === cliente)?.nombre ?? 'el cliente'
  const recargar = () => { ['cyn-ficha', 'cyn-caducidades', 'cyn-pendientes'].forEach((k) => qc.invalidateQueries({ queryKey: [k, cuenta] })) }
  const fallo = (e: unknown) => setAviso({ ok: false, texto: msg(e) })
  const altaCert = useMutation({
    mutationFn: () => {
      if (pareceClave(cert.donde_detalle)) throw new Error('Eso parece una clave. Sumied no guarda claves ni archivos de certificados: apunta solo dónde está.')
      return api.altaCertificado(cuenta, { party_id: cliente, ...cert, donde_detalle: cert.donde_detalle || null })
    },
    onSuccess: () => { setAviso({ ok: true, texto: `Certificado de ${cert.titular_nombre} apuntado en ${nombre}: caduca el ${fecha(cert.caduca_el)}. Sumied avisará antes.` }); setCert({ ...cert, titular_nombre: '', caduca_el: '', donde_detalle: '' }); recargar() },
    onError: fallo,
  })
  const baja = useMutation({ mutationFn: (v: { id: string; m: 'renovado' | 'revocado' | 'no_se_usa' }) => api.bajaCertificado(v.id, v.m),
    onSuccess: () => { setAviso({ ok: true, texto: 'Certificado dado de baja: ya no avisa de su caducidad.' }); recargar() }, onError: fallo })
  const altaApo = useMutation({
    mutationFn: () => api.altaApoderamiento(cuenta, { party_id: cliente, organismo: apo.organismo, para: apo.para, codigo: apo.codigo || null, hasta: apo.hasta || null }),
    onSuccess: () => { setAviso({ ok: true, texto: `Apoderamiento vigente apuntado en ${nombre}${apo.hasta ? ` hasta el ${fecha(apo.hasta)}` : ', sin fecha de fin'}.` }); recargar() },
    onError: fallo,
  })
  const marcar = useMutation({ mutationFn: (v: { id: string; e: 'vigente' | 'revocado' }) => api.marcarApoderamiento(v.id, v.e),
    onSuccess: (_r, v) => { setAviso({ ok: true, texto: v.e === 'vigente' ? 'Apoderamiento marcado como vigente: sale de pendientes.' : 'Apoderamiento marcado como revocado.' }); recargar() }, onError: fallo })

  const f = q.data
  return (
    <section style={{ display: 'grid', gap: 12 }}>
      <select aria-label="Cliente" style={{ ...campo, width: 360 }} value={cliente} onChange={(e) => setCliente(e.target.value)}>
        <option value="">Elige un cliente…</option>{clientes.map((c) => <option key={c.party_id} value={c.party_id}>{c.nombre}{c.nif ? ` · ${c.nif}` : ''}</option>)}
      </select>
      {cliente && q.isLoading && <p style={{ color: GRIS }}>Cargando…</p>}
      {q.isError && <p role="alert" style={{ color: COLOR.rojo }}>{msg(q.error)}</p>}
      {f && (
        <>
          <div style={caja}>
            <h2 style={{ fontSize: 14, margin: '0 0 8px', color: AZUL }}>Servicio contratado</h2>
            <span style={{ fontSize: 13 }}>
              Vigilancia: <b>{f.servicio.vigilancia ? `sí${f.servicio.vigilancia_desde ? `, desde ${fecha(f.servicio.vigilancia_desde)}` : ''}` : 'no'}</b>
              {' · '}Emisión y renovación: <b>{f.servicio.emision ? 'sí' : 'no'}</b>
            </span>
            <span style={peque}>Sale de sus líneas de cuota (línea aparte, con el precio del despacho). Se cambia en Clientes y cuotas.</span>
          </div>
          <div style={caja}>
            <h2 style={{ fontSize: 14, margin: '0 0 8px', color: AZUL }}>Certificados · {f.certificados.length}</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Tipo</th><th style={th}>Titular</th><th style={th}>Emisor</th><th style={th}>Caduca el</th><th style={th}>Dónde está</th><th style={th} /></tr></thead>
              <tbody>
                {f.certificados.map((c) => (
                  <tr key={c.id} style={{ opacity: c.baja ? 0.55 : 1 }}>
                    <td style={td}>{TIPOS_CERTIFICADO[c.tipo] ?? c.tipo}{c.baja && <span style={peque}>baja: {c.baja.replace(/_/g, ' ')}</span>}</td>
                    <td style={td}>{c.titular_nombre}</td><td style={td}>{c.emisor}</td>
                    <td style={{ ...td, color: !c.baja && c.quedan <= 30 ? COLOR.rojo : TINTA }}>{fecha(c.caduca_el)}<span style={peque}>{c.quedan < 0 ? `caducó hace ${-c.quedan} días` : `quedan ${c.quedan} días`}</span></td>
                    <td style={td}>{DONDE[c.donde] ?? c.donde}{c.donde_detalle && <span style={peque}>{c.donde_detalle}</span>}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{!c.baja && <>
                      <button type="button" style={boton()} onClick={() => baja.mutate({ id: c.id, m: 'renovado' })}>Renovado</button>{' '}
                      <button type="button" style={boton()} onClick={() => baja.mutate({ id: c.id, m: 'revocado' })}>Revocado</button></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form onSubmit={(e) => { e.preventDefault(); altaCert.mutate() }} style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8, marginTop: 10, alignItems: 'end' }}>
              <Campo etiqueta="Tipo"><select style={campo} value={cert.tipo} onChange={(e) => setCert({ ...cert, tipo: e.target.value })}>
                {Object.entries(TIPOS_CERTIFICADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
              <Campo etiqueta="Titular"><input style={campo} value={cert.titular_nombre} onChange={(e) => setCert({ ...cert, titular_nombre: e.target.value })} /></Campo>
              <Campo etiqueta="Emisor"><input style={campo} value={cert.emisor} onChange={(e) => setCert({ ...cert, emisor: e.target.value })} /></Campo>
              <Campo etiqueta="Caduca el"><input type="date" style={campo} value={cert.caduca_el} onChange={(e) => setCert({ ...cert, caduca_el: e.target.value })} /></Campo>
              <Campo etiqueta="Dónde está"><select style={campo} value={cert.donde} onChange={(e) => setCert({ ...cert, donde: e.target.value })}>
                {Object.entries(DONDE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
              <button type="submit" style={boton(true)} disabled={!cert.titular_nombre.trim() || !cert.caduca_el || altaCert.isPending}>Añadir certificado</button>
              <div style={{ gridColumn: '1 / -1' }}><Campo etiqueta="Detalle de dónde está (opcional; nunca la clave ni la contraseña)">
                <input style={{ ...campo, width: '100%' }} value={cert.donde_detalle} onChange={(e) => setCert({ ...cert, donde_detalle: e.target.value })} /></Campo></div>
            </form>
          </div>
          <div style={caja}>
            <h2 style={{ fontSize: 14, margin: '0 0 8px', color: AZUL }}>Apoderamientos al despacho</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Para qué</th><th style={th}>Organismo</th><th style={th}>Estado</th><th style={th}>Vigente hasta</th><th style={th} /></tr></thead>
              <tbody>
                {f.apoderamientos.length === 0 && <tr><td colSpan={5} style={{ ...td, color: GRIS }}>Ninguno apuntado.</td></tr>}
                {f.apoderamientos.map((a) => (
                  <tr key={a.id}>
                    <td style={td}>{PARA[a.para] ?? a.para}{a.codigo && <span style={peque}>{a.codigo}</span>}</td>
                    <td style={td}>{ORGANISMOS_APODERAMIENTO[a.organismo] ?? a.organismo}</td>
                    <td style={td}><Etiqueta color={a.estado === 'vigente' ? COLOR.verde : a.estado === 'pedido' ? COLOR.ambar : COLOR.rojo}>{a.estado}</Etiqueta></td>
                    <td style={td}>{a.hasta ? fecha(a.hasta) : 'Sin fecha de fin'}</td>
                    <td style={{ ...td, textAlign: 'right' }}>
                      {a.estado === 'pedido' && <button type="button" style={boton(true)} onClick={() => marcar.mutate({ id: a.id, e: 'vigente' })}>Ya está vigente</button>}
                      {a.estado === 'vigente' && <button type="button" style={boton()} onClick={() => marcar.mutate({ id: a.id, e: 'revocado' })}>Revocado</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form onSubmit={(e) => { e.preventDefault(); altaApo.mutate() }} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8, marginTop: 10, alignItems: 'end' }}>
              <Campo etiqueta="Organismo"><select style={campo} value={apo.organismo} onChange={(e) => setApo({ ...apo, organismo: e.target.value, codigo: e.target.value === 'aeat' && apo.para === 'notificaciones' ? 'GENERALNOT' : '' })}>
                {Object.entries(ORGANISMOS_APODERAMIENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
              <Campo etiqueta="Para qué"><select style={campo} value={apo.para} onChange={(e) => setApo({ ...apo, para: e.target.value })}>
                {Object.entries(PARA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
              <Campo etiqueta="Código (opcional)"><input style={campo} value={apo.codigo} onChange={(e) => setApo({ ...apo, codigo: e.target.value })} /></Campo>
              <Campo etiqueta="Vigente hasta (opcional)"><input type="date" style={campo} value={apo.hasta} onChange={(e) => setApo({ ...apo, hasta: e.target.value })} /></Campo>
              <button type="submit" style={boton(true)} disabled={altaApo.isPending}>Apuntar vigente</button>
            </form>
          </div>
          <div style={caja}>
            <h2 style={{ fontSize: 14, margin: '0 0 8px', color: AZUL }}>Últimas notificaciones · {f.notificaciones.length}</h2>
            {f.notificaciones.length === 0 ? <span style={{ fontSize: 13, color: GRIS }}>
              {f.servicio.vigilancia ? 'Ninguna apuntada.' : 'Ninguna apuntada. Este cliente no tiene la vigilancia contratada.'}</span> : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>{f.notificaciones.map((n) => (
                  <tr key={n.id}><td style={td}>{fecha(n.puesta_at)}</td><td style={td}>{n.organismo}</td><td style={td}>{n.asunto}</td>
                    <td style={td}><Etiqueta color={ESTADO_COLOR[n.estado_ver]}>{ESTADOS[n.estado_ver]}</Etiqueta></td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  )
}

// ── Ajustes del despacho ─────────────────────────────────────────────────────────────────────────────────────────────

function Ajustes({ cuenta, setAviso }: { cuenta: string; setAviso: (a: Aviso) => void }) {
  const qc = useQueryClient()
  const aj = useQuery({ queryKey: ['cyn-ajuste', cuenta], queryFn: () => api.leerAjuste(cuenta) })
  const serv = useQuery({ queryKey: ['cyn-servicios', cuenta], queryFn: () => api.leerServicios(cuenta) })
  const [cambios, setCambios] = useState<{ aviso?: string; margen?: number; correo?: boolean; vig?: string[]; emi?: string[] }>({})
  const a = aj.data
  const aviso = cambios.aviso ?? (a?.aviso_dias ?? [60, 30]).join(', ')
  const margen = cambios.margen ?? a?.margen_dias ?? 3
  const correo = cambios.correo ?? a?.correo_un_dia ?? true
  const vig = cambios.vig ?? a?.servicios_vigilancia ?? []
  const emi = cambios.emi ?? a?.servicios_emision ?? []
  const guardar = useMutation({
    mutationFn: async (yo: boolean) => {
      const dias = aviso.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0).sort((x, y) => y - x)
      if (dias.length === 0) throw new Error('Pon al menos un aviso, en días (por ejemplo «60, 30»).')
      await api.guardarAjuste(cuenta, { aviso_dias: dias, margen_dias: margen, correo_un_dia: correo, servicios_vigilancia: vig, servicios_emision: emi,
        ...(yo ? { responsable_id: await api.miUsuario() } : {}) })
      return { dias, yo }
    },
    onSuccess: ({ dias, yo }) => {
      setAviso({ ok: true, texto: `Guardado: avisos a ${dias.join(' y ')} días, ${vig.length} servicio(s) de vigilancia y ${emi.length} de emisión.${yo ? ' Las tareas sin responsable irán a ti.' : ''}` })
      setCambios({}); qc.invalidateQueries({ queryKey: ['cyn-ajuste', cuenta] }); qc.invalidateQueries({ queryKey: ['cyn-pendientes', cuenta] })
    },
    onError: (e) => setAviso({ ok: false, texto: msg(e) }),
  })
  const marca = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])
  if (aj.isLoading || serv.isLoading) return <p style={{ color: GRIS }}>Cargando…</p>
  return (
    <section style={{ display: 'grid', gap: 12, maxWidth: 820 }}>
      <div style={{ ...caja, display: 'grid', gap: 10 }}>
        <Campo etiqueta="Avisar de la caducidad de un certificado (días antes, separados por comas)">
          <input style={{ ...campo, width: 160 }} value={aviso} onChange={(e) => setCambios({ ...cambios, aviso: e.target.value })} /></Campo>
        <Campo etiqueta="La tarea de contestar vence estos días antes del final del plazo">
          <input type="number" min={0} max={30} style={{ ...campo, width: 80 }} value={margen} onChange={(e) => setCambios({ ...cambios, margen: Number(e.target.value) })} /></Campo>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={correo} onChange={(e) => setCambios({ ...cambios, correo: e.target.checked })} />
          Avisar por correo al responsable cuando a una notificación le quede 1 día para abrirla
        </label>
        <span style={peque}>El correo al responsable llega con el envío de correos del módulo (siguiente paso); hoy lo dice la bandeja en rojo.</span>
      </div>
      <div style={caja}>
        <h2 style={{ fontSize: 14, margin: '0 0 4px', color: AZUL }}>Qué servicios de tu catálogo son cada cosa</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>Así sabe Sumied qué clientes tienen la vigilancia o la emisión contratadas. El precio es el de tus tarifas y se cobra en una línea aparte.</p>
        {(serv.data ?? []).length === 0 ? <span style={{ fontSize: 13, color: GRIS }}>No hay servicios en el catálogo.</span> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Servicio</th><th style={th}>Vigilancia</th><th style={th}>Emisión y renovación</th></tr></thead>
            <tbody>{(serv.data ?? []).map((s) => (
              <tr key={s.id}><td style={td}>{s.nombre}</td>
                <td style={td}><input type="checkbox" aria-label={`${s.nombre}: vigilancia`} checked={vig.includes(s.id)} onChange={() => setCambios({ ...cambios, vig: marca(vig, s.id) })} /></td>
                <td style={td}><input type="checkbox" aria-label={`${s.nombre}: emisión`} checked={emi.includes(s.id)} onChange={() => setCambios({ ...cambios, emi: marca(emi, s.id) })} /></td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" style={boton()} disabled={guardar.isPending} onClick={() => guardar.mutate(true)}>Guardar y que las tareas sin responsable vengan a mí</button>
        <button type="button" style={boton(true)} disabled={guardar.isPending} onClick={() => guardar.mutate(false)}>Guardar</button>
      </div>
    </section>
  )
}
