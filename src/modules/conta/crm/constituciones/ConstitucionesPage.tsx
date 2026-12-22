// src/modules/conta/crm/constituciones/ConstitucionesPage.tsx
//
// CIR1 · El tablero «Constituciones» (Julio, 22/12): abrir una constitución por CIRCE, llevarla por sus ocho pasos y ver
// cuál está parada. Cada paso trae lo que hay que comprobar; pasar con algo sin marcar avisa y no bloquea. El certificado
// del cliente no se pide ni se guarda: el DUE lo firma él.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Building2, CheckCircle2, Clock, Plus } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEscribir } from '@/modules/conta/crm/useCrm'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { moverFicha } from '@/modules/conta/crm/api'
import { rutaConta } from '@/config/navegacion'
import { Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import * as api from './api'
import { cifras, columnas, enDias, euros, gastosPrevistos, leerCapital, nombreDe, PASO_NUEVO, PREFIJO, type Estatutos } from './modelo'
import PanelConstitucion from './PanelConstitucion'
import './constituciones.css'

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))

function Nueva({ cuenta, yo, alAbrir, cerrar }: { cuenta: string; yo: string | null; alAbrir: (id: string, nombre: string) => void; cerrar: () => void }) {
  const { equipo } = useEquipo(cuenta)
  const [nombre, setNombre] = useState('')
  const [contacto, setContacto] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const [estatutos, setEstatutos] = useState<Estatutos>('tipo')
  const [capital, setCapital] = useState('')
  const [socioEmpresa, setSocioEmpresa] = useState(false)
  const [quien, setQuien] = useState(yo ?? '')
  const [error, setError] = useState<string | null>(null)
  const crear = useEscribir((n: api.Nueva) => api.abrir(cuenta, n))
  const cap = leerCapital(capital)
  const gastos = Number.isNaN(cap) ? null : gastosPrevistos({ estatutos, capital: cap, socio_empresa: socioEmpresa })

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribe el nombre de la sociedad, aunque sea provisional.')
    if (Number.isNaN(cap)) return setError('El capital tiene que ser un número mayor que cero.')
    setError(null)
    try {
      const id = await crear.mutateAsync({
        titulo: `${PREFIJO}${nombre.trim()}`, telefono: telefono.trim() || null, correo: correo.trim() || null, responsable_id: quien || null,
        datos: { estatutos, capital: cap, socio_empresa: socioEmpresa, contacto: contacto.trim(), hechos: [] },
      })
      alAbrir(id, nombre.trim())
    } catch (x) { setError(mensaje(x)) }
  }
  return (
    <form className="cir-nueva" aria-label="Nueva constitución" onSubmit={enviar}>
      <label>Nombre de la sociedad<input value={nombre} maxLength={180} autoFocus onChange={(e) => setNombre(e.target.value)} /></label>
      <label>Persona de contacto<input value={contacto} maxLength={120} onChange={(e) => setContacto(e.target.value)} /></label>
      <label>Teléfono<input type="tel" value={telefono} maxLength={30} onChange={(e) => setTelefono(e.target.value)} /></label>
      <label>Correo<input type="email" value={correo} maxLength={160} onChange={(e) => setCorreo(e.target.value)} /></label>
      <label>Estatutos
        <select value={estatutos} onChange={(e) => setEstatutos(e.target.value as Estatutos)}><option value="tipo">Tipo</option><option value="medida">A medida</option></select>
      </label>
      <label>Capital, en euros<input inputMode="decimal" value={capital} placeholder="3.000" onChange={(e) => setCapital(e.target.value)} /></label>
      <label>La lleva
        <select value={quien} onChange={(e) => setQuien(e.target.value)}>
          <option value="">Sin asignar</option>
          {equipo.filter((x) => x.user_id && x.con_acceso).map((x) => <option key={x.user_id!} value={x.user_id!}>{x.nombre ?? x.correo ?? 'Sin nombre'}</option>)}
        </select>
      </label>
      <label className="cir-casilla"><input type="checkbox" checked={socioEmpresa} onChange={(e) => setSocioEmpresa(e.target.checked)} /> Algún socio es una empresa</label>
      <p className="cir-nota">
        {gastos ? <>Gastos de terceros previstos: unos <b>{euros(gastos.cent)}</b>. Provisión recomendada: <b>{euros(gastos.provisionCent)}</b>, más honorarios.</>
          : cap == null ? 'Escribe el capital para ver los gastos previstos.'
          : 'Sin tarifa fija: pide presupuesto a la notaría.'}
      </p>
      {error && <p role="alert" className="cir-error">{error}</p>}
      <div className="cir-botones">
        <button type="submit" className="cir-boton cir-principal" disabled={crear.isPending}>{crear.isPending ? 'Abriendo…' : 'Abrir constitución'}</button>
        <button type="button" className="cir-boton" onClick={cerrar}>Cancelar</button>
      </div>
    </form>
  )
}

export default function ConstitucionesPage() {
  const { accountId: cuenta, esAdmin, userId } = useCuentaConta()
  const { persona } = useEquipo(cuenta)
  const [params, setParams] = useSearchParams()
  const [nueva, setNueva] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const qEmb = useQuery({ queryKey: ['crm', cuenta, 'constituciones', 'embudos'], queryFn: () => api.leerEmbudos(cuenta!), enabled: !!cuenta })
  const circe = qEmb.data?.circe ?? null
  const anterior = qEmb.data?.anterior ?? null
  const qFichas = useQuery({ queryKey: ['crm', cuenta, 'constituciones', circe?.id], queryFn: () => api.leerConstituciones(cuenta!, circe!.id), enabled: !!cuenta && !!circe, refetchInterval: 60_000 })
  const qAnt = useQuery({ queryKey: ['crm', cuenta, 'constituciones', anterior?.id], queryFn: () => api.leerConstituciones(cuenta!, anterior!.id), enabled: !!cuenta && !!circe && !!anterior })
  const fichas = useMemo(() => qFichas.data ?? [], [qFichas.data])
  const cols = useMemo(() => columnas(circe?.pasos ?? [], fichas, new Date()), [circe, fichas])
  const c = cifras(cols)
  const crear = useEscribir(() => api.crearTablero(cuenta!))
  const traer = useEscribir((x: { id: string; paso: string; nombre: string }) => moverFicha(cuenta!, x.id, x.paso, x.nombre))
  const abierta = fichas.find((f) => f.id === params.get('ficha')) ?? null
  const ver = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('ficha', id); else n.delete('ficha'); setParams(n, { replace: true }) }
  const decir = (ok: boolean, texto: string) => setAviso({ ok, texto })

  // Las que siguen vivas en el embudo de la vía tradicional y el paso de aquí que les toca.
  const deAntes = (qAnt.data ?? []).flatMap((f) => {
    const nuevo = PASO_NUEVO[anterior?.pasos.find((s) => s.id === f.paso_id)?.clave ?? '']
    const paso = circe?.pasos.find((s) => s.clave === nuevo)
    return paso ? [{ f, paso }] : []
  })
  const error = qEmb.error ?? qFichas.error ?? qAnt.error

  return (
    <MarcoCrm actual="constituciones">
      <Cabecera titulo="Constituciones" sub="Sociedades nuevas por CIRCE, de los primeros datos a la entrega. El despacho prepara y el cliente firma con su certificado."
        derecha={circe && <button type="button" className="cir-boton cir-principal" onClick={() => { setNueva(true); setAviso(null) }}><Plus size={14} aria-hidden /> Nueva constitución</button>} />
      <div className="crm-cuerpo">
        {aviso && !abierta && <p role={aviso.ok ? 'status' : 'alert'} className={aviso.ok ? 'cir-hecho' : 'cir-error'}>{aviso.texto}</p>}
        {error && <p role="alert" className="cir-error">{mensaje(error)}</p>}
        {qEmb.isLoading && <p className="cir-nota">Cargando el tablero…</p>}

        {qEmb.data && !circe && (
          <Vacio icono={Building2} titulo="El tablero de constituciones aún no está puesto">
            {esAdmin ? 'Crea sus ocho pasos, con los días máximos de cada uno. No cambia nada de lo que ya hay en el CRM.' : 'Lo pone un administrador del despacho.'}
            {esAdmin && (
              <button type="button" className="cir-boton cir-principal" disabled={crear.isPending}
                onClick={() => crear.mutate(undefined, { onSuccess: () => decir(true, 'Tablero puesto, con ocho pasos. Ya puedes abrir la primera constitución.'), onError: (e) => decir(false, mensaje(e)) })}>
                {crear.isPending ? 'Poniendo…' : 'Poner el tablero'}
              </button>
            )}
          </Vacio>
        )}

        {circe && cuenta && (
          <>
            {nueva && <Nueva cuenta={cuenta} yo={userId} cerrar={() => setNueva(false)} alAbrir={(id, nombre) => { setNueva(false); decir(true, `Constitución de ${nombre} abierta en «${cols[0]?.paso.nombre}».`); ver(id) }} />}
            {deAntes.length > 0 && (
              <section className="cir-antes" aria-label="Del embudo anterior">
                <b>Siguen en el embudo anterior</b>
                {deAntes.map(({ f, paso }) => (
                  <div key={f.id}>
                    <span>{nombreDe(f.titulo)}</span>
                    <button type="button" className="cir-boton" disabled={traer.isPending}
                      onClick={() => traer.mutate({ id: f.id, paso: paso.id, nombre: paso.nombre }, { onSuccess: () => decir(true, `${nombreDe(f.titulo)} está ahora en «${paso.nombre}».`), onError: (e) => decir(false, mensaje(e)) })}>
                      Traer a «{paso.nombre}»
                    </button>
                  </div>
                ))}
              </section>
            )}
            <section className="crm-totales" aria-label="Resumen">
              <Total icono={Building2} color="azul" etiqueta="En marcha" cifra={c.abiertas} />
              <Total icono={AlertTriangle} color="ambar" etiqueta="Paradas" cifra={c.paradas} sub="más días de los previstos" />
              <Total icono={CheckCircle2} color="verde" etiqueta="Terminadas" cifra={c.terminadas} />
              <Total icono={Clock} color="gris" etiqueta="De media" cifra={c.mediaDias == null ? '—' : enDias(c.mediaDias)} sub="de abrirla a terminarla" />
            </section>
            <div className="cir-tablero" role="list" aria-label="Tablero de constituciones">
              {cols.filter((x) => x.paso.cierre !== 'perdido' || x.tarjetas.length > 0).map((x) => (
                <section key={x.paso.id} className="cir-columna" role="listitem" aria-label={`${x.paso.nombre}: ${x.tarjetas.length}`}>
                  <h2 style={{ borderTopColor: x.paso.color ?? undefined }}><span>{x.paso.nombre}</span><span>{x.tarjetas.length}</span></h2>
                  {x.tarjetas.map((t) => (
                    <article key={t.id} className={`cir-tarjeta${t.parada ? ' cir-parada' : ''}`}>
                      <button type="button" onClick={() => { setAviso(null); ver(t.id) }}>{nombreDe(t.titulo)}</button>
                      {!x.paso.cierre && <span className="cir-linea">{t.hechos} de {t.puntos} puntos · {enDias(t.dias)} aquí</span>}
                      <span className="cir-linea">{persona(t.responsable_id)?.nombre ?? 'Sin asignar'}</span>
                      {t.parada && <Chip tono="ambar">Parada: el máximo son {enDias(x.paso.dias_max!)}</Chip>}
                      {t.party_id && <Link className="cir-linea" to={rutaConta(`crm/clientes/${t.party_id}`)}>Ficha del cliente</Link>}
                    </article>
                  ))}
                </section>
              ))}
            </div>
            {abierta && <PanelConstitucion key={abierta.id} cuenta={cuenta} c={abierta} pasos={circe.pasos} aviso={aviso} decir={decir} cerrar={() => ver(null)} />}
          </>
        )}
      </div>
    </MarcoCrm>
  )
}
