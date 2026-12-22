// src/modules/conta/crm/indicadores/IndicadoresPage.tsx
//
// IND0 · Dirección › Indicadores, en /conta/crm/indicadores: el panel del primer año de los indicadores del despacho
// (docs/conta/despacho/indicadores_diseno_v2.md §5.2; maqueta indicadores_maqueta_v2.html, vista «panel»).
//   · C1 arriba, con su serie de 13 meses, el ritmo del objetivo y el puente del mes (altas, subidas, bajadas, bajas).
//   · Seis tarjetas: C3, C5, R0, R2 (24 meses sin tocar), S1 y K2. Cada semáforo lleva su umbral escrito; sin historia,
//     «Sin serie todavía» y lo que le falta, nunca un cero.
//   · El coste de R0 se escribe a mano (fase 0: vive en este navegador; la fase 2 lo guarda en el cierre).
//   · Los avisos (concentración, deuda de más de 60 días, días de cobro), todos a la vista (regla 7).
//   · «Llegan después»: lo que aún no tiene dato (R1, E1, el cierre…), con lo que le falta y cuándo llega.
// Solo lee: desde aquí no se cambia nada de facturación ni de cobros.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, Lock, XCircle } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cabecera, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { leerIndicadores } from '@/modules/conta/crm/indicadores/api'
import {
  AVISO_PRUEBAS, COSTE_VACIO, LLEGAN_DESPUES, PEGA_CUOTA, SIN_SERIE, sinFicha, avisos, conSigno, euros, filasDelPuente, leerCoste, mesAnterior, mesCorto,
  cifrasConDato, mesDelAnioAnterior, mesDelAnioAnteriorLargo, miles, moverMes, nombreMes, tarjetas, type Coste, type Estado, type Indicadores, type Marca, type Tarjeta,
} from '@/modules/conta/crm/indicadores/modelo'
import './indicadores.css'

const CLAVE_COSTE = 'sumied.indicadores.coste'

function leerCosteGuardado(cuenta: string | null): Coste {
  try { return leerCoste(localStorage.getItem(`${CLAVE_COSTE}.${cuenta ?? ''}`)) } catch { return COSTE_VACIO }
}
function guardarCoste(cuenta: string | null, c: Coste) {
  try { localStorage.setItem(`${CLAVE_COSTE}.${cuenta ?? ''}`, JSON.stringify(c)) } catch { /* sin almacenamiento: vale para esta visita */ }
}

const ICONO_ESTADO = { bien: CheckCircle2, vigilar: AlertTriangle, fuera: XCircle } as const
const TEXTO_ESTADO = { bien: 'En objetivo', vigilar: 'Vigilar', fuera: 'Fuera' } as const

function Semaforo({ estado, objetivo, umbral }: { estado: Estado | null; objetivo: string; umbral: string }) {
  if (!estado) return <span className="ind-estado ind-e-nada" title={umbral}>Objetivo {objetivo.replace(/^objetivo /, '')}</span>
  const I = ICONO_ESTADO[estado]
  return <span className={`ind-estado ind-e-${estado}`} title={umbral}><I size={12} aria-hidden />{TEXTO_ESTADO[estado]} · {objetivo}</span>
}

function MarcaFiabilidad({ m }: { m: Marca }) {
  const t = m === 'A' ? 'Dato contable, de cobro o coste declarado: exacto' : m === 'B' ? 'Uso del CRM' : 'Depende de pesos o supuestos'
  return <span className={`ind-marca ind-marca-${m.toLowerCase()}`} title={t} aria-label={t}>{m}</span>
}

function Chispa({ serie }: { serie: number[] | null }) {
  if (!serie) return <span className="ind-sin-serie">{SIN_SERIE}</span>
  const W = 92, H = 28, mn = Math.min(...serie), mx = Math.max(...serie), r = (mx - mn) || 1
  const x = (i: number) => 2 + (i * (W - 6)) / (serie.length - 1), y = (v: number) => 3 + ((mx - v) / r) * (H - 8)
  return (
    <svg className="ind-chart ind-chispa" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <path className="ind-serie" fill="none" vectorEffect="non-scaling-stroke" d={`M${serie.map((v, i) => `${x(i)},${y(v)}`).join('L')}`} />
    </svg>
  )
}

/** La serie de C1: 13 meses, el área, el punto del mes y la línea del ritmo del objetivo (+8 % al año). */
function GraficoCuota({ x }: { x: Indicadores }) {
  const puntos = x.serie.map((p, i) => ({ i, mes: p.mes, v: p.c1 })).filter((p): p is { i: number; mes: string; v: number } => p.v != null)
  if (puntos.length < 2) {
    return <div className="ind-grafico-vacio"><span className="ind-sin-serie">{SIN_SERIE}</span><span>La serie aparece con dos meses de cuota en DiezREC{x.historia_desde ? ` (hay desde ${nombreMes(x.historia_desde).toLowerCase()})` : ''}.</span></div>
  }
  const W = 520, H = 150, L = 8, R = 8, T = 18, B = 22
  const vals = puntos.map((p) => p.v)
  const primero = puntos[0]
  const objetivoFinal = primero.v * Math.pow(1.08, (12 - primero.i) / 12)
  const min = Math.min(...vals, primero.v) * 0.98, max = Math.max(...vals, objetivoFinal) * 1.01
  const px = (i: number) => L + (i * (W - L - R)) / 12, py = (v: number) => T + ((max - v) / (max - min || 1)) * (H - T - B)
  const d = `M${puntos.map((p) => `${px(p.i)},${py(p.v)}`).join('L')}`
  const ultimo = puntos[puntos.length - 1]
  return (
    <svg className="ind-chart ind-g-cuota" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cuota recurrente de los últimos 13 meses">
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="ind-eje" />
      <line x1={px(primero.i)} y1={py(primero.v)} x2={px(12)} y2={py(objetivoFinal)} className="ind-ref" />
      <path d={`${d}L${px(ultimo.i)},${H - B}L${px(primero.i)},${H - B}Z`} className="ind-area" />
      <path d={d} className="ind-serie" />
      <circle cx={px(ultimo.i)} cy={py(ultimo.v)} r={4.5} className="ind-punto" />
      {x.serie.map((p, i) => (i % 3 === 0 || i === 12) && (
        <text key={p.mes} x={px(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === 12 ? 'end' : 'middle'}>{mesCorto(p.mes)}{i === 0 || i === 12 ? ` ${p.mes.slice(2, 4)}` : ''}</text>
      ))}
      {puntos.map((p) => (
        <rect key={p.mes} x={px(p.i) - 18} y={T} width={36} height={H - T - B} fill="transparent"><title>{`${mesCorto(p.mes)} ${p.mes.slice(0, 4)}: ${euros(p.v)}/mes`}</title></rect>
      ))}
    </svg>
  )
}

function Protagonista({ x }: { x: Indicadores }) {
  const c = x.c1
  const puente = filasDelPuente(c.puente)
  const neto = c.valor != null && c.anterior != null ? c.valor - c.anterior : null
  const dAnt = neto != null && c.anterior ? `${conSigno(neto)} (${conSigno((100 * neto) / c.anterior, '%')})` : null
  const dAnio = c.valor != null && c.anio_anterior ? `${conSigno(c.valor - c.anio_anterior)} (${conSigno(c.crec_anual_pct ?? 0, '%')})` : null
  return (
    <article className="ind-bloque ind-prota" aria-label="Cuota recurrente mensual">
      <div className="ind-prota-izq">
        <div className="ind-et"><MarcaFiabilidad m="A" />Cuota recurrente mensual · sin IVA{c.valor != null ? ` · ${c.clientes} clientes` : ''}</div>
        {c.valor != null
          ? <div className="ind-cifra-xl">{miles(c.valor)} <small>€/mes</small></div>
          : <div className="ind-cifra-xl ind-cifra-nada">—<small>{SIN_SERIE}</small></div>}
        <div className="ind-deltas">
          <span>vs {mesAnterior(x.mes)} {dAnt ? <b className={neto! >= 0 ? 'ind-sube' : 'ind-baja'}>{dAnt}</b> : <b className="ind-tenue">sin dato</b>}</span>
          <span>vs {mesDelAnioAnterior(x.mes)} {dAnio ? <b className={(c.crec_anual_pct ?? 0) >= 0 ? 'ind-sube' : 'ind-baja'}>{dAnio}</b> : <b className="ind-tenue">sin dato</b>}</span>
          <Semaforo estado={c.estado} objetivo="≥ +8 % al año" umbral={c.umbral} />
        </div>
        <GraficoCuota x={x} />
        <div className="ind-leyenda">
          <span><svg width="18" height="8" aria-hidden style={{ display: 'inline-block', verticalAlign: 1, marginRight: 5 }}><line x1="0" y1="4" x2="18" y2="4" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" /></svg>Ritmo del objetivo (+8 % al año)</span>
          <span>Historia: DiezREC{x.historia_desde ? ` desde ${mesCorto(x.historia_desde)} ${x.historia_desde.slice(0, 4)}` : ', sin leer todavía'} y lo emitido desde Sumied · cuotas de Sumied (GoCardless)</span>
        </div>
        <p className="ind-umbral">{c.umbral}</p>
        {/* INDCR · La pega de la definición, en una línea (Julio, 19/12). */}
        <p className="ind-xs ind-apoyo">{PEGA_CUOTA}{sinFicha(x)}</p>
      </div>
      <div className="ind-prota-der">
        <div className="ind-et">De dónde sale el cambio del mes</div>
        {puente ? (
          <>
            <div className="ind-puente">
              {puente.map((f) => (
                <div key={f.et} className="ind-puente-fila">
                  <span>{f.et} · {f.n}</span>
                  <div><div className={`ind-puente-barra${f.resta ? ' ind-neg' : ''}`} style={{ width: `${f.ancho}%` }} /></div>
                  <span className={`ind-num${f.et === 'Bajas' && f.eur < 0 ? ' ind-baja' : ''}`}>{f.eur === 0 ? '0 €' : conSigno(f.eur)}</span>
                </div>
              ))}
              <div className="ind-puente-fila ind-puente-total"><span>Neto</span><span /><span className={`ind-num ${neto! >= 0 ? 'ind-sube' : 'ind-baja'}`}>{conSigno(neto ?? 0)}</span></div>
            </div>
            <p className="ind-xs ind-apoyo">Relleno: lo que suma · contorno: lo que resta. Cuota de {mesAnterior(x.mes)} frente a {nombreMes(x.mes).toLowerCase()}.</p>
          </>
        ) : (
          <div className="ind-grafico-vacio"><span className="ind-sin-serie">{SIN_SERIE}</span><span>El puente necesita la cuota de {mesAnterior(x.mes)} y la de {nombreMes(x.mes).toLowerCase()}.</span></div>
        )}
      </div>
    </article>
  )
}

function TarjetaCifra({ t }: { t: Tarjeta }) {
  return (
    <article className="ind-tarjeta" aria-label={t.nombre}>
      <div className="ind-tarjeta-cab"><span className="ind-tarjeta-bl">{t.bloque}</span><Semaforo estado={t.estado} objetivo={t.objetivo} umbral={t.umbral} /></div>
      <div className="ind-cifra-nombre"><span>{t.nombre}</span><MarcaFiabilidad m={t.marca} /><span className="ind-s">{t.sub}</span></div>
      {t.valor != null
        ? <div className="ind-cifra-valor">{t.valor}<span>{t.unidad}</span></div>
        : <div className="ind-cifra-valor ind-cifra-nada">—<span>{t.falta ?? SIN_SERIE}</span></div>}
      {/* Sin cifra, lo que falta ya lo dice todo: ni chispa vacía ni «sin comparación» repetidos. */}
      {t.valor != null && <Chispa serie={t.serie} />}
      {t.valor != null && <div className="ind-cifra-d">{t.deltas.length ? t.deltas.map((d) => <span key={d}>{d}</span>) : <span>sin comparación todavía</span>}</div>}
      <p className="ind-umbral">{t.umbral}</p>
    </article>
  )
}

function CosteAMano({ coste, alGuardar }: { coste: Coste; alGuardar: (c: Coste) => void }) {
  const [p, setP] = useState(coste.personal?.toString() ?? '')
  const [e, setE] = useState(coste.estructura?.toString() ?? '')
  const [o, setO] = useState(coste.objetivo.toString())
  const [dicho, setDicho] = useState<string | null>(null)
  const num = (s: string) => { const v = Number(s.replace(/\./g, '').replace(',', '.')); return s.trim() === '' || !Number.isFinite(v) || v < 0 ? null : v }
  const enviar = (ev: FormEvent) => {
    ev.preventDefault()
    const c: Coste = { personal: num(p), estructura: num(e), objetivo: num(o) ?? 25 }
    alGuardar(c)
    setDicho(c.personal != null && c.estructura != null
      ? `Coste guardado en este dispositivo: ${euros(c.personal + c.estructura)} en 12 meses (personal ${euros(c.personal)}, estructura ${euros(c.estructura)}). Margen recalculado con objetivo ${miles(c.objetivo)} %.`
      : 'Falta una de las dos líneas: el margen no se calcula hasta tener personal y estructura.')
  }
  return (
    <article className="ind-bloque">
      <div className="ind-bloque-cab"><h2>El coste de los últimos 12 meses</h2><span className="ind-xs ind-apoyo ind-ocultar-movil">Para el margen · a mano hasta el cierre del mes (fase 2)</span></div>
      <form className="ind-coste" onSubmit={enviar}>
        <label>Personal<input inputMode="decimal" value={p} onChange={(ev) => setP(ev.target.value)} placeholder="p. ej. 392.300" aria-label="Coste de personal de 12 meses, en euros" /><span>€</span></label>
        <label>Estructura<input inputMode="decimal" value={e} onChange={(ev) => setE(ev.target.value)} placeholder="p. ej. 86.600" aria-label="Coste de estructura de 12 meses, en euros" /><span>€</span></label>
        <label>Margen objetivo<input inputMode="decimal" value={o} onChange={(ev) => setO(ev.target.value)} aria-label="Margen objetivo, en porcentaje" /><span>%</span></label>
        <div className="ind-coste-boton">
          <button type="submit" className="ind-btn ind-btn-prim">Calcular el margen</button>
          <span className="ind-xs ind-tenue">Se guarda solo en este dispositivo</span>
        </div>
      </form>
      {dicho && <p className="ind-dicho" role="status">{dicho}</p>}
    </article>
  )
}

function Avisos({ x }: { x: Indicadores }) {
  return (
    <article className="ind-bloque">
      <div className="ind-bloque-cab"><h2>Avisos para el cierre</h2><span className="ind-xs ind-apoyo ind-ocultar-movil">Todos a la vista; en el cierre solo saltan los que pasan su umbral</span></div>
      <ul className="ind-avisos">
        {avisos(x).map((a) => (
          <li key={a.id} className={a.salta === true ? 'ind-aviso-salta' : a.salta == null ? 'ind-aviso-nada' : ''}>
            <b>{a.salta === true ? <AlertTriangle size={13} aria-hidden /> : a.salta === false ? <CheckCircle2 size={13} aria-hidden /> : null}{a.titulo}</b>
            <span>{a.texto}</span>
            <span className="ind-xs ind-tenue">Salta: {a.umbral.charAt(0).toLowerCase() + a.umbral.slice(1)}</span>
          </li>
        ))}
      </ul>
    </article>
  )
}

function LleganDespues() {
  return (
    <article className="ind-despues">
      <div className="ind-bloque-cab"><h2>Llegan después</h2><span className="ind-xs ind-apoyo">Aparecen solas cuando tengan datos suficientes</span></div>
      <ul className="ind-despues-lista">
        {LLEGAN_DESPUES.map((d) => (
          <li key={d.nombre}>
            <b>{d.nombre}</b><span className="ind-apoyo">{d.falta}</span>
            <span className="ind-meses" title={`${d.llevados} de ${d.necesarios} meses`}>{Array.from({ length: d.necesarios }, (_, i) => <i key={i} className={i < d.llevados ? 'ind-l' : ''} />)}</span>
            <span className="ind-cuando">{d.cuando}</span>
          </li>
        ))}
      </ul>
    </article>
  )
}

export default function IndicadoresPage() {
  const { accountId: cuenta, esAdmin } = useCuentaConta()
  const [coste, setCoste] = useState<Coste>(() => leerCosteGuardado(cuenta))
  const [mes, setMes] = useState<string | null>(null)
  const q = useQuery({
    queryKey: ['conta', 'desp-indicadores', cuenta, mes, coste],
    queryFn: () => leerIndicadores(cuenta!, mes, coste),
    enabled: !!cuenta && esAdmin,
    // Al cambiar el coste o el mes, se queda lo de antes mientras llega lo nuevo: el panel no parpadea y el aviso del
    // coste (regla 8) no se pierde al desmontarse.
    placeholderData: keepPreviousData,
  })
  const x = q.data
  // Los 13 últimos meses cerrados (el de hoy aún no lo está).
  const meses = useMemo(() => { const hoy = new Date(); const este = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`; return Array.from({ length: 13 }, (_, i) => moverMes(este, -1 - i)) }, [])
  const sub = !x ? 'Las siete cifras del primer año'
    : x.meses_de_historia === 0
      ? `${nombreMes(x.mes)} · aún no hay facturas de DiezREC en Sumied: cada cifra dice qué le falta`
      : `${nombreMes(x.mes)} · las siete cifras que tienen historia o no la necesitan, comparadas con ${mesAnterior(x.mes)} y con ${mesDelAnioAnteriorLargo(x.mes)}`

  if (!esAdmin) {
    return (
      <MarcoCrm actual="indicadores">
        <Cabecera titulo="Indicadores del despacho" />
        <div className="crm-cuerpo"><Vacio icono={Lock} titulo="Los indicadores los ve el administrador del despacho">Son las cuentas del despacho: cuota, margen y cobros.</Vacio></div>
      </MarcoCrm>
    )
  }
  return (
    <MarcoCrm actual="indicadores">
      <div className="ind">
        <header className="ind-cabecera">
          <div>
            <div className="ind-miga">Dirección</div>
            <h1>Indicadores del despacho</h1>
            <p className="ind-sub">{sub}</p>
          </div>
          <div className="ind-der">
            {x && (
              <select className="ind-select" aria-label="Mes" value={mes ?? x.mes} onChange={(ev) => setMes(ev.target.value)}>
                {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
              </select>
            )}
            {x && <span className="ind-pestana" aria-current="page" title="Cifras con dato de las siete del panel">Ahora · {cifrasConDato(x)} de 7</span>}
          </div>
        </header>
        <div className="ind-cuerpo">
          {q.isLoading && <div className="ind-bloque ind-cargando" aria-busy>Calculando las cifras del despacho…</div>}
          {q.error && <div className="ind-bloque ind-error" role="alert"><XCircle size={15} aria-hidden />No se han podido leer los indicadores: {(q.error as Error).message}</div>}
          {x && (
            <>
              {/* 19/12 · IND-C1: la cuota ya sale de las cuotas de Sumied (GoCardless) y suma lo emitido desde Sumied. El aviso se quita cuando
                  noviembre cuadre con lo emitido en QBO (scripts/conta/despacho/indicadores/contraste_cuota.sql, tras el real). */}
              <div className="ind-pruebas" role="note">
                <AlertTriangle size={15} aria-hidden />
                <span><b>En pruebas con datos reales.</b> {AVISO_PRUEBAS}</span>
              </div>
              <Protagonista x={x} />
              <div className="ind-tarjetas">{tarjetas(x).map((t) => <TarjetaCifra key={t.id} t={t} />)}</div>
              <CosteAMano coste={coste} alGuardar={(c) => { guardarCoste(cuenta, c); setCoste(c) }} />
              <Avisos x={x} />
              <LleganDespues />
            </>
          )}
        </div>
        <p className="ind-pie">
          Marcas: <span className="ind-marca ind-marca-a">A</span> dato contable, de cobro o coste declarado · <span className="ind-marca ind-marca-b">B</span> uso del CRM · <span className="ind-marca ind-marca-r">R</span> depende de pesos o supuestos.
          {' '}Ninguna fila se esconde: el umbral ordena. {x ? `Calculado el ${new Date(x.calculado_at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}
        </p>
      </div>
    </MarcoCrm>
  )
}
