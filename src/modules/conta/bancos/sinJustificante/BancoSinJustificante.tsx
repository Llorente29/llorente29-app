// src/modules/conta/bancos/sinJustificante/BancoSinJustificante.tsx
//
// A22 · «Banco sin justificante» (Bancos › Sin justificante). Objetivo de Julio: contabilizar al día, sin fallos ni
// despistes. Se parte del banco: cada movimiento tiene que tener su factura o un documento que lo justifique.
//
// Para un administrativo, sin jerga y con frases cortas:
//   · Arriba, una línea: «Todo al día» o «Faltan 12 justificantes · 5.120,00 € · 1.020,00 € de IVA en riesgo», con lo
//     que la mide (más de 7 días sin justificante, documentos sin contabilizar de más de 2 días hábiles) y hasta cuándo
//     se presenta el IVA del trimestre.
//   · Estar contabilizado no basta (Julio, 24/12): si el asiento va contra un proveedor, un cliente o una nómina sin su
//     documento, también falta. Lo que está en los libros sin el papel se ve aparte: «Apuntado, falta el PDF».
//   · Lo que una persona revisó uno a uno contra sus documentos sale con lo que encontró (A22c), también lo de antes del día
//     de inicio: qué documento es o cuál falta, y su número en la lista del cliente.
//   · La lista: fecha, concepto del banco, importe, IVA en riesgo, días que lleva y estado. Primero lo que falta (más IVA
//     en riesgo arriba). Nada se esconde (regla 7): los filtros los elige la persona.
//   · Por fila: «No lleva factura» (con su motivo, de una lista; y si quiere, para siempre con ese texto) y «Pedir la
//     factura» (el enlace de Uber, Amazon o Repsol; para los demás, un borrador que SOLO envía la persona).
//   · Los fijos de cada mes (si desde el día 5 no ha llegado su factura, aviso), lo recibido sin contabilizar, las reglas
//     y la tarea de Bitrix24 con lo que se escribiría hoy (el ensayo: apagada, no se escribe nada).
// Ningún asiento se crea desde aquí.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta, CONTA } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { usePideAlCliente } from '@/modules/conta/crm/useCrmEnElMenu'
import { PedirAlCliente } from '@/modules/conta/nexo/pedir/PedirAlCliente'
import {
  apuntarNoLleva, deshacerNoLleva, leerJustificantes, ponerCorreoFacturas, ponerRegla, ponerTarea, type DatosPantalla,
} from '@/modules/conta/services/justificantesService'
import {
  MOTIVOS, NOMBRE_ESTADO, REGLAS_DE_SERIE, clasificar, esPendiente, euros, fijosPrevistos, ordenar, resumir, diasHabiles,
  type Estado, type FilaJustificante,
} from '../../../../../supabase/functions/_shared/justificantes/clasificar.ts'
import { parteDelDia, TITULO_TAREA } from '../../../../../supabase/functions/_shared/justificantes/parte.ts'
import { borradorDeCorreo, sitioConocido } from '../../../../../supabase/functions/_shared/justificantes/pedir.ts'

const fecha = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const miles = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

type Filtro = 'todos' | 'faltan' | 'apuntado' | 'casar' | 'documento' | 'no_lleva' | 'justificado'
const FILTROS: { id: Filtro; nombre: string; vale: (e: Estado) => boolean }[] = [
  { id: 'todos', nombre: 'Todos', vale: () => true },
  { id: 'faltan', nombre: 'Falta el justificante', vale: esPendiente },
  { id: 'apuntado', nombre: 'Apuntado, falta el PDF', vale: (e) => e === 'sin_papel' },
  { id: 'casar', nombre: 'Falta casar', vale: (e) => e === 'falta_casar' },
  { id: 'documento', nombre: 'Cargo con su factura sin contabilizar', vale: (e) => e === 'documento' },
  { id: 'no_lleva', nombre: 'No lleva factura', vale: (e) => e === 'no_lleva' },
  { id: 'justificado', nombre: 'Tiene su documento', vale: (e) => e === 'justificado' },
]

const TONO: Record<Estado, 'mal' | 'duda' | 'bien' | 'neutro'> = {
  sin_justificante: 'mal', sin_factura: 'mal', sin_papel: 'duda', documento: 'duda', falta_casar: 'duda', no_lleva: 'neutro', justificado: 'bien',
}

export default function BancoSinJustificantePage() {
  const { accountId, cargando, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const listo = !cargando && accountId && activa
  const d = useLeerConservando(listo ? () => leerJustificantes(activa.id) : null, `${accountId}:${activa?.id}:a22`, `${activa?.id}`)
  if (!listo) return <div className="a22"><p className="a22-gris">Cargando…</p></div>
  if (d.error) return <div className="a22"><p className="a22-mal" role="alert">No se ha podido leer el banco: {d.error}</p><button type="button" className="a22-boton" onClick={d.recargar}>Volver a intentarlo</button></div>
  if (!d.datos) return <div className="a22" aria-busy="true"><h1 className="a22-titulo">Banco sin justificante</h1><p className="a22-gris">Mirando cada movimiento del banco…</p></div>
  return <Vista datos={d.datos} cuenta={accountId} empresaId={activa.id} quien={userName ?? null} recargar={d.recargar} leyendo={d.cargando} />
}

export function Vista({ datos, cuenta, empresaId, quien, recargar, leyendo }: { datos: DatosPantalla; cuenta: string; empresaId: string; quien: string | null; recargar: () => void; leyendo: boolean }) {
  const hoy = datos.hoy ?? hoyEnMadrid()
  const filas = useMemo(() => ordenar(clasificar(datos, hoy)), [datos, hoy])
  const documentos = useMemo(() => datos.documentos ?? [], [datos])
  const resumen = useMemo(() => resumir(filas, documentos, hoy), [filas, documentos, hoy])
  const fijos = useMemo(() => fijosPrevistos(datos, filas, hoy), [datos, filas, hoy])
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [frase, setFrase] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [noLleva, setNoLleva] = useState<FilaJustificante | null>(null)
  const [pedir, setPedir] = useState<FilaJustificante | null>(null)
  // 26/12 · En un despacho, la factura la suele tener el cliente: se le pide por Nexo.
  const conNexo = usePideAlCliente()
  const [alCliente, setAlCliente] = useState<FilaJustificante | null>(null)
  const revisados = datos.revisiones?.length ?? 0
  const visibles = filas.filter((f) => FILTROS.find((x) => x.id === filtro)!.vale(f.estado))
  const cuantos = (x: (typeof FILTROS)[number]) => filas.filter((f) => x.vale(f.estado)).length
  const hecho = (texto: string) => { setFrase({ tono: 'bien', texto }); recargar() }
  const fallo = (e: unknown) => setFrase({ tono: 'mal', texto: msg(e) })

  return (
    <div className="a22" data-prueba="banco-sin-justificante">
      <p className="a22-migas">Bancos</p>
      <h1 className="a22-titulo">Banco sin justificante</h1>
      <p className="a22-intro">Cada movimiento del banco tiene que tener su asiento y su documento: la factura, la nómina, el modelo o el contrato. Una comisión o un traspaso no lo necesitan. Desde el {fecha(datos.desde)}.{revisados ? ` ${miles(revisados)} están revisados uno a uno con sus documentos.` : ''}</p>

      <section className="a22-estado" data-tono={resumen.alDia ? 'bien' : 'mal'} aria-label="Cómo vamos" data-prueba="a22-estado">
        <p className="a22-linea" role="status">{resumen.linea}</p>
        <ul className="a22-medidas">
          <li data-tono={resumen.viejos ? 'mal' : 'bien'}>{resumen.viejos === 0 ? 'Ninguno lleva más de 7 días sin justificante' : `${resumen.viejos} llevan más de 7 días sin justificante`}</li>
          <li data-tono={resumen.documentosViejos ? 'mal' : 'bien'}>{resumen.documentos === 0 ? 'No hay documentos sin contabilizar' : `${resumen.documentos} sin contabilizar (${resumen.documentosViejos} de más de 2 días hábiles)`}</li>
          <li>IVA del {resumen.plazo.trimestre}: se presenta hasta el {fecha(resumen.plazo.hasta)}</li>
        </ul>
      </section>

      {frase && <p className={frase.tono === 'bien' ? 'a22-bien' : 'a22-mal'} role={frase.tono === 'bien' ? 'status' : 'alert'} data-prueba="a22-frase">{frase.texto}</p>}

      <div className="a22-filtros" role="group" aria-label="Qué ver">
        {FILTROS.map((x) => (
          <button key={x.id} type="button" className="a22-filtro" aria-pressed={filtro === x.id} onClick={() => setFiltro(x.id)}>{x.nombre} · {cuantos(x)}</button>
        ))}
        {leyendo && <span className="a22-gris" role="status">Leyendo…</span>}
      </div>

      <div className="a22-rueda">
        <table className="a22-tabla" aria-label="Movimientos del banco y su justificante">
          <thead>
            <tr><th>Fecha</th><th>Concepto del banco</th><th className="a22-num">Importe</th><th className="a22-num">IVA en riesgo</th><th className="a22-num">Días</th><th>Estado</th><th><span className="a22-oculto">Qué hacer</span></th></tr>
          </thead>
          <tbody>
            {visibles.length === 0 && <tr><td colSpan={7} className="a22-gris">No hay movimientos con este filtro.</td></tr>}
            {visibles.map((f) => (
              <tr key={f.id} data-prueba="a22-fila" data-estado={f.estado}>
                <td className="a22-nowrap">{fecha(f.fecha)}</td>
                <td className="a22-concepto">{f.concepto}{f.banco ? <span className="a22-gris"> · {f.banco}</span> : null}</td>
                <td className="a22-num a22-nowrap">{euros(f.importe)}</td>
                <td className="a22-num a22-nowrap">{f.iva ? euros(f.iva) : '—'}</td>
                <td className="a22-num">{f.dias}</td>
                <td>
                  <span className="a22-chip" data-tono={TONO[f.estado]}>{f.motivo === 'Cargo devuelto' ? 'Cargo devuelto' : NOMBRE_ESTADO[f.estado]}</span>
                  {/* La frase de siempre («No hay factura…») no se repite en cada fila: el chip ya lo dice. */}
                  {!(f.estado === 'sin_justificante' && f.porque.startsWith('No hay factura')) && (
                    <span className="a22-porque">{f.motivo && f.estado === 'no_lleva' ? `${f.motivo}. ` : ''}{f.porque}{f.factura ? ` ${f.factura.nombre} · ${fecha(f.factura.fecha)}` : ''}</span>
                  )}
                </td>
                <td className="a22-acciones">
                  {esPendiente(f.estado) && <>
                    <button type="button" className="a22-boton" onClick={() => { setFrase(null); setNoLleva(f) }}>No lleva factura</button>
                    {f.importe < 0 && !f.otroPapel && <button type="button" className="a22-boton" data-principal="si" onClick={() => { setFrase(null); setPedir(f) }}>Pedir la factura</button>}
                  </>}
                  {f.estado === 'no_lleva' && f.aMano && <button type="button" className="a22-boton" onClick={() => { deshacerNoLleva(f.id).then(hecho, fallo) }}>Deshacer</button>}
                  {f.estado === 'falta_casar' && <Link className="a22-enlace" to={rutaConta(CONTA.rutas.conciliar)}>Casarla en Bancos</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Fijos fijos={fijos} hoy={hoy} />
      <Documentos documentos={documentos} hoy={hoy} />
      <Correo datos={datos} quien={quien} hecho={hecho} fallo={fallo} />
      <Reglas datos={datos} quien={quien} hecho={hecho} fallo={fallo} />
      <Tarea datos={datos} filas={filas} resumen={resumen} hoy={hoy} quien={quien} hecho={hecho} fallo={fallo} />

      {noLleva && <DialogoNoLleva fila={noLleva} cerrar={() => setNoLleva(null)} apuntar={async (motivo, regla) => { const t = await apuntarNoLleva(noLleva.id, motivo, regla, quien); setNoLleva(null); hecho(t) }} />}
      {pedir && <DialogoPedir fila={pedir} empresa={datos.empresa.nombre} correo={datos.empresa.correo} cerrar={() => setPedir(null)}
        alCliente={conNexo ? () => { setAlCliente(pedir); setPedir(null) } : null} />}
      {alCliente && <PedirAlCliente cuenta={cuenta} empresaId={empresaId} empresa={datos.empresa.nombre} alCerrar={() => setAlCliente(null)}
        que={{ tipo: 'movimiento', concepto: alCliente.concepto, importe: alCliente.importe, fecha: alCliente.fecha }} />}
    </div>
  )
}

// ── «No lleva factura» ─────────────────────────────────────────────────────────────────────────────────────────────────

const OTRO = 'Otro motivo'

function DialogoNoLleva({ fila, cerrar, apuntar }: { fila: FilaJustificante; cerrar: () => void; apuntar: (motivo: string, regla: string | null) => Promise<void> }) {
  const [motivo, setMotivo] = useState<string>('')
  const [otro, setOtro] = useState('')
  const [siempre, setSiempre] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const elegido = motivo === OTRO ? otro.trim() : motivo
  return (
    <div className="a22-velo" role="presentation">
      <div className="a22-dialogo" role="dialog" aria-modal="true" aria-label="No lleva factura" data-prueba="a22-no-lleva">
        <h2>No lleva factura</h2>
        <p className="a22-gris">{fecha(fila.fecha)} · {fila.concepto} · {euros(fila.importe)}</p>
        <label className="a22-campo">Por qué
          <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Elige el motivo</option>
            {MOTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
            <option value={OTRO}>{OTRO}…</option>
          </select>
        </label>
        {motivo === OTRO && <label className="a22-campo">Escribe el motivo<input value={otro} onChange={(e) => setOtro(e.target.value)} maxLength={200} /></label>}
        {fila.clave.length >= 3 && (
          <label className="a22-check"><input type="checkbox" checked={siempre} onChange={(e) => setSiempre(e.target.checked)} /> Hacer lo mismo siempre que el banco diga «{fila.clave}»</label>
        )}
        <p className="a22-gris">No se crea ningún asiento: solo se apunta que no lleva factura.</p>
        {error && <p className="a22-mal" role="alert">{error}</p>}
        <div className="a22-botones">
          <button type="button" className="a22-boton" onClick={cerrar} disabled={enviando}>Cancelar</button>
          <button type="button" className="a22-boton" data-principal="si" disabled={enviando || elegido.length < 2}
            onClick={() => { setEnviando(true); setError(null); apuntar(elegido, siempre ? fila.clave : null).catch((e) => { setError(msg(e)); setEnviando(false) }) }}>Apuntar</button>
        </div>
      </div>
    </div>
  )
}

// ── «Pedir la factura» ─────────────────────────────────────────────────────────────────────────────────────────────────

function DialogoPedir({ fila, empresa, correo, cerrar, alCliente }: {
  fila: FilaJustificante; empresa: string; correo: string | null; cerrar: () => void
  /** null: sin Nexo no hay a quién pedírsela, solo al proveedor. */
  alCliente: (() => void) | null
}) {
  const sitio = sitioConocido(fila.concepto)
  const borrador = borradorDeCorreo(fila, empresa, correo)
  const [copiado, setCopiado] = useState<string | null>(null)
  const aNexo = alCliente && <button type="button" className="a22-boton" data-prueba="a22-al-cliente" onClick={alCliente}>Pedírselo al cliente</button>
  return (
    <div className="a22-velo" role="presentation">
      <div className="a22-dialogo" role="dialog" aria-modal="true" aria-label="Pedir la factura" data-prueba="a22-pedir">
        <h2>Pedir la factura</h2>
        <p className="a22-gris">{fecha(fila.fecha)} · {fila.concepto} · {euros(fila.importe)}</p>
        {sitio ? (
          <>
            <p>La factura de {sitio.nombre} se descarga en su web. {sitio.como}</p>
            <div className="a22-botones">
              <button type="button" className="a22-boton" onClick={cerrar}>Cerrar</button>
              {aNexo}
              <a className="a22-boton" data-principal="si" href={sitio.enlace} target="_blank" rel="noreferrer">Abrir {sitio.nombre}</a>
            </div>
          </>
        ) : (
          <>
            <p>Este es el correo para el proveedor. <strong>No se envía solo:</strong> lo copias o lo abres en tu correo y lo envías tú.</p>
            <dl className="a22-correo">
              <dt>Para</dt><dd>{borrador.para || 'No tengo su correo: escríbelo tú.'}</dd>
              <dt>Asunto</dt><dd>{borrador.asunto}</dd>
            </dl>
            <textarea className="a22-texto" readOnly value={borrador.texto} aria-label="Texto del correo" rows={8} />
            {copiado && <p className="a22-bien" role="status">{copiado}</p>}
            <div className="a22-botones">
              <button type="button" className="a22-boton" onClick={cerrar}>Cerrar</button>
              {aNexo}
              <button type="button" className="a22-boton" onClick={() => { navigator.clipboard?.writeText(`${borrador.asunto}\n\n${borrador.texto}`).then(() => setCopiado('Copiado: pégalo en tu correo.'), () => setCopiado('No se ha podido copiar: selecciona el texto y cópialo.')) }}>Copiar el texto</button>
              <a className="a22-boton" data-principal="si" href={borrador.enlace}>Abrir en mi correo</a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Fijos, documentos, reglas y la tarea ───────────────────────────────────────────────────────────────────────────────

function Fijos({ fijos, hoy }: { fijos: ReturnType<typeof fijosPrevistos>; hoy: string }) {
  const avisos = fijos.filter((f) => f.aviso).length
  return (
    <section className="a22-bloque" aria-label="Fijos de cada mes" data-prueba="a22-fijos">
      <h2>Fijos de cada mes</h2>
      <p className="a22-gris">Los cargos que llegan todos los meses. Desde el día 5, si no ha llegado su factura del mes, avisa. {avisos ? `Faltan ${avisos}.` : ''}</p>
      {fijos.length === 0 ? <p className="a22-gris">No hay cargos que se repitan cada mes en los cuatro meses de antes.</p> : (
        <table className="a22-tabla" aria-label="Fijos de cada mes">
          <thead><tr><th>Cargo</th><th className="a22-num">Importe</th><th className="a22-num">Suele llegar el día</th><th>Factura de {hoy.slice(5, 7)}/{hoy.slice(0, 4)}</th></tr></thead>
          <tbody>
            {fijos.map((f) => (
              <tr key={f.clave} data-aviso={f.aviso ? 'si' : 'no'}>
                <td>{f.concepto}</td><td className="a22-num a22-nowrap">{euros(f.importe)}</td><td className="a22-num">{f.dia}</td>
                <td><span className="a22-chip" data-tono={f.tieneFactura ? 'bien' : f.aviso ? 'mal' : 'neutro'}>{f.tieneFactura ? 'Ha llegado' : f.aviso ? 'Falta' : 'Aún no toca'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function Documentos({ documentos, hoy }: { documentos: NonNullable<DatosPantalla['documentos']>; hoy: string }) {
  return (
    <section className="a22-bloque" aria-label="Documentos sin contabilizar" data-prueba="a22-documentos">
      <h2>Documentos sin contabilizar</h2>
      {documentos.length === 0 ? <p className="a22-gris">Ninguno: todo lo recibido está contabilizado.</p> : (
        <table className="a22-tabla" aria-label="Documentos sin contabilizar">
          <thead><tr><th>Llegó</th><th>Qué es</th><th className="a22-num">Importe</th><th className="a22-num">Días hábiles</th></tr></thead>
          <tbody>
            {documentos.map((x) => (
              <tr key={x.id}><td className="a22-nowrap">{fecha(x.llego.slice(0, 10))}</td><td>{x.nombre}{x.tipo === 'correo' ? <span className="a22-gris"> · por correo, sin leer</span> : null}</td>
                <td className="a22-num a22-nowrap">{x.importe === null ? '—' : euros(Number(x.importe))}</td><td className="a22-num">{diasHabiles(x.llego, hoy)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="a22-gris">El Drive de la empresa aún no está conectado: lo que esté solo allí no sale aquí.</p>
    </section>
  )
}

function Correo({ datos, quien, hecho, fallo }: { datos: DatosPantalla; quien: string | null; hecho: (t: string) => void; fallo: (e: unknown) => void }) {
  const [correo, setCorreo] = useState(datos.tarea?.correo_facturas ?? '')
  return (
    <section className="a22-bloque" aria-label="Adónde llegan las facturas" data-prueba="a22-correo">
      <h2>Adónde llegan las facturas</h2>
      <p className="a22-gris">Al pedir una factura, el correo pide al proveedor que la envíe a esta dirección.</p>
      <div className="a22-fila-campos">
        <label className="a22-campo">Dirección de facturas<input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} maxLength={120} placeholder="facturas@tuempresa.es" /></label>
        <button type="button" className="a22-boton" onClick={() => { ponerCorreoFacturas(datos.empresa.id, correo.trim() || null, quien).then(hecho, fallo) }}>Guardar la dirección</button>
      </div>
    </section>
  )
}

function Reglas({ datos, quien, hecho, fallo }: { datos: DatosPantalla; quien: string | null; hecho: (t: string) => void; fallo: (e: unknown) => void }) {
  const suyas = datos.reglas ?? []
  const apagada = (texto: string) => suyas.some((r) => !r.activa && r.contiene.toUpperCase() === texto)
  const propias = suyas.filter((r) => !REGLAS_DE_SERIE.some((s) => s.texto === r.contiene.toUpperCase()))
  return (
    <section className="a22-bloque" aria-label="Lo que no lleva factura" data-prueba="a22-reglas">
      <h2>Lo que no lleva factura</h2>
      <p className="a22-gris">Si el concepto del banco dice esto, no se pide factura. Se pueden apagar.</p>
      <table className="a22-tabla" aria-label="Reglas de lo que no lleva factura">
        <thead><tr><th>Si el banco dice</th><th>Motivo</th><th>Estado</th><th><span className="a22-oculto">Cambiar</span></th></tr></thead>
        <tbody>
          {REGLAS_DE_SERIE.map((r) => {
            const off = apagada(r.texto)
            return (
              <tr key={r.texto}><td>{r.texto}{r.emparejar ? <span className="a22-gris"> · con su devolución</span> : null}</td><td>{r.motivo}</td>
                <td><span className="a22-chip" data-tono={off ? 'neutro' : 'bien'}>{off ? 'Apagada' : 'De serie'}</span></td>
                <td><button type="button" className="a22-boton" onClick={() => { ponerRegla(datos.empresa.id, r.texto, r.motivo, off, quien).then(hecho, fallo) }}>{off ? 'Encender' : 'Apagar'}</button></td></tr>
            )
          })}
          {propias.map((r) => (
            <tr key={r.id}><td>{r.contiene}</td><td>{r.motivo}</td>
              <td><span className="a22-chip" data-tono={r.activa ? 'bien' : 'neutro'}>{r.activa ? 'De la empresa' : 'Apagada'}</span></td>
              <td><button type="button" className="a22-boton" onClick={() => { ponerRegla(datos.empresa.id, r.contiene, r.motivo, !r.activa, quien).then(hecho, fallo) }}>{r.activa ? 'Apagar' : 'Encender'}</button></td></tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Tarea({ datos, filas, resumen, hoy, quien, hecho, fallo }: {
  datos: DatosPantalla; filas: FilaJustificante[]; resumen: ReturnType<typeof resumir>; hoy: string; quien: string | null
  hecho: (t: string) => void; fallo: (e: unknown) => void
}) {
  const t = datos.tarea
  const [id, setId] = useState(t?.responsable_id ?? '')
  const [nombre, setNombre] = useState(t?.responsable_nombre ?? '')
  const parte = useMemo(() => parteDelDia({
    dia: hoy, filas, resumen, anterior: datos.ultimo_parte,
    tarea: { bitrixId: t?.bitrix_tarea_id ?? null, responsableId: t?.responsable_id ?? null, empresa: datos.empresa.nombre },
  }), [hoy, filas, resumen, datos, t])
  const encendida = !!t?.encendido && !!t?.actualizar_bitrix
  return (
    <section className="a22-bloque" aria-label="La tarea en Bitrix24" data-prueba="a22-tarea">
      <h2>La tarea en Bitrix24</h2>
      <p className="a22-gris">Una sola tarea, «{TITULO_TAREA}». Cada mañana, un punto por movimiento sin justificante, que se marca solo cuando llega, y un comentario del día.</p>
      <ul className="a22-medidas">
        <li data-tono={encendida ? 'bien' : 'neutro'} data-prueba="a22-tarea-estado">{encendida
          ? 'Encendida: cada mañana Sumied pone al día la tarea en Bitrix24.'
          : `Apagada: Sumied no escribe en Bitrix24. Abajo, lo que escribiría hoy (ensayo).${t?.encendido && !t.actualizar_bitrix ? ' Falta encender «Actualizar Bitrix24».' : ''}`}</li>
        <li>Responsable: {t?.responsable_nombre || (t?.responsable_id ? `usuario ${t.responsable_id}` : 'sin elegir')}{t?.responsable_id ? ` (usuario ${t.responsable_id} de Bitrix24)` : ' · falta su número de usuario de Bitrix24'}</li>
        {datos.ultimo_parte && <li>Último parte: {fecha(datos.ultimo_parte.dia)} · {datos.ultimo_parte.escrito ? 'escrito en Bitrix24' : `ensayo${datos.ultimo_parte.porque ? ` (${datos.ultimo_parte.porque})` : ''}`}</li>}
      </ul>
      <div className="a22-fila-campos">
        <label className="a22-campo">Número de usuario en Bitrix24<input inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} maxLength={12} /></label>
        <label className="a22-campo">Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} /></label>
        <button type="button" className="a22-boton" onClick={() => { ponerTarea(datos.empresa.id, id || null, nombre || null, null, quien).then(hecho, fallo) }}>Guardar el responsable</button>
        {t?.puede_encender && (
          <button type="button" className="a22-boton" data-principal={t.encendido ? undefined : 'si'} onClick={() => { ponerTarea(datos.empresa.id, null, null, !t.encendido, quien).then(hecho, fallo) }}>{t.encendido ? 'Apagar la tarea' : 'Encender la tarea'}</button>
        )}
        {!t?.puede_encender && <span className="a22-gris">Encenderla, solo Julio.</span>}
      </div>
      <div className="a22-ensayo" data-prueba="a22-ensayo" aria-label="Lo que se escribiría hoy">
        <h3>{encendida ? 'Lo que se escribe hoy' : 'Lo que se escribiría hoy (ensayo)'}</h3>
        <p><strong>Comentario del día:</strong> {parte.comentario}</p>
        <p className="a22-gris">{parte.nuevos.length} {parte.nuevos.length === 1 ? 'punto nuevo' : 'puntos nuevos'} · {parte.resueltos.length} {parte.resueltos.length === 1 ? 'se marca hecho' : 'se marcan hechos'} · {parte.pendientes.length} en la lista</p>
        {parte.pendientes.length + parte.resueltos.length > 0 && (
          <details className="a22-detalles">
          <summary>Ver la lista de comprobación ({parte.pendientes.length + parte.resueltos.length} puntos)</summary>
          <ul className="a22-lista">
            {parte.pendientes.map((p) => <li key={p.id}><span aria-hidden="true">☐</span> {p.texto}{parte.nuevos.some((n) => n.id === p.id) ? <span className="a22-nuevo"> nuevo</span> : null}</li>)}
            {parte.resueltos.map((p) => <li key={p.id} className="a22-hecho"><span aria-hidden="true">☑</span> {p.texto}</li>)}
          </ul>
          </details>
        )}
      </div>
    </section>
  )
}
