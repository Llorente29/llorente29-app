// src/modules/conta/bancos/directo/ConectarBanco.tsx
//
// CNX1 · CONECTAR EL BANCO, en Bancos › Cuentas. Dos piezas:
//   · TarjetaBancoDirecto: cómo está la conexión, «Leer ahora», «Cambiar el
//     fichero» y «Dejar de leer».
//   · AsistenteBanco: los tres pasos en una ventana. Se hace lo de la web de
//     open-banking.io, se sube el fichero, se ve qué cuentas trae y con qué
//     banco de la empresa va cada una, y se conecta. Nada se guarda hasta el
//     último botón.

import { useState } from 'react'
import { Dialogo } from '@/modules/conta/proveedor/piezas'
import { useBancos } from '@/modules/conta/bancos/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { altaBancoNuevo } from '@/modules/conta/services/bancosPantallas'
import { mensajeDeAlta } from '@/modules/conta/bancos/bancoNuevo'
import {
  bancoDirecto, destinoDeCuenta, leerConexionDirecta, lineaDirecta, nombreDeCuenta, primerDiaPosible, WEB_OBI, type CuentaDelBanco,
} from '@/modules/conta/bancos/directo/bancoDirecto'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

export function TarjetaBancoDirecto() {
  const { companyId, recargar } = useBancos()
  const lectura = useLeer(() => leerConexionDirecta(companyId).then((c) => ({ c })), `banco-directo:${companyId}`)
  const [abierto, setAbierto] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const hacer = async (accion: 'leer' | 'quitar') => {
    setAviso(null); setHaciendo(accion === 'leer' ? 'Leyendo el banco. Puede tardar un minuto.' : 'Quitando la conexión…')
    const r = await bancoDirecto(accion, { empresa: companyId })
    setHaciendo(null); setConfirmar(false)
    setAviso({ tipo: r.ok ? 'ok' : 'error', texto: r.texto ?? 'Hecho.' })
    lectura.recargar(); recargar()
  }

  if (!lectura.datos && !lectura.error) return null
  const l = lineaDirecta(lectura.datos?.c ?? null, cuando)
  return (
    <div className="cx-tarjeta cxb-revolut" aria-label="Conexión con el banco" data-prueba="banco-directo">
      <div className="cxb-revolut-cabeza">
        <span className="cxb-lista-texto"><strong>Conexión con tu banco</strong>
          {!lectura.error && <span className={l.nivel === 'error' ? 'cx-error' : 'cx-ayuda'} role={l.nivel === 'error' ? 'alert' : 'status'}>{l.texto}</span>}</span>
        {!lectura.error && <span className="cxb-revolut-botones">
          {!l.conectada && <button type="button" className="cx-boton" onClick={() => { setAviso(null); setAbierto(true) }}>Conectar mi banco</button>}
          {l.conectada && <>
            <button type="button" className="cx-boton-sec" disabled={!!haciendo} onClick={() => void hacer('leer')}>Leer ahora</button>
            <button type="button" className="cx-boton-sec" disabled={!!haciendo} onClick={() => { setAviso(null); setAbierto(true) }}>Cambiar el fichero</button>
            <button type="button" className="cx-boton-sec cx-peligro" disabled={!!haciendo} onClick={() => setConfirmar(true)}>Dejar de leer</button>
          </>}
        </span>}
      </div>
      {lectura.error && <div className="cx-error" role="alert">{lectura.error}</div>}
      {haciendo && <p className="cx-ayuda" role="status">{haciendo}</p>}
      {aviso && <div className={aviso.tipo === 'ok' ? 'cx-guardado' : 'cx-error'} role={aviso.tipo === 'ok' ? 'status' : 'alert'}>{aviso.texto}</div>}
      {confirmar && (
        <Dialogo titulo="¿Dejar de leer el banco?" alCerrar={() => setConfirmar(false)}>
          <p>Sumied borra el fichero de la conexión y deja de leer el banco. Los movimientos que ya entraron se quedan.</p>
          <div className="cx-pie">
            <button type="button" className="cx-boton-sec" onClick={() => setConfirmar(false)}>No, seguir leyendo</button>
            <button type="button" className="cx-boton cx-peligro" disabled={!!haciendo} onClick={() => void hacer('quitar')}>Dejar de leer</button>
          </div>
        </Dialogo>
      )}
      {abierto && <AsistenteBanco alCerrar={() => { setAbierto(false); recargar() }}
        alConectar={(a) => { setAbierto(false); setAviso(a); lectura.recargar(); recargar() }} />}
    </div>
  )
}

function AsistenteBanco({ alCerrar, alConectar }: { alCerrar: () => void; alConectar: (a: { tipo: 'ok' | 'error'; texto: string }) => void }) {
  const { companyId, quien, hoy } = useBancos()
  const [fichero, setFichero] = useState<string | null>(null)
  const [cuentas, setCuentas] = useState<CuentaDelBanco[] | null>(null)
  const [desde, setDesde] = useState('')
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const mirar = async (texto: string) => {
    setError(null); setHaciendo('Mirando qué cuentas trae…')
    const r = await bancoDirecto<{ cuentas: CuentaDelBanco[] }>('probar', { empresa: companyId, fichero: texto })
    setHaciendo(null)
    if (!r.ok) { setError(r.texto); return }
    setFichero(texto); setCuentas(r.cuentas)
  }

  const darDeAlta = async (c: CuentaDelBanco) => {
    setError(null); setHecho(null); setHaciendo('Dando de alta…')
    try {
      const nombre = nombreDeCuenta(c)
      const h = await altaBancoNuevo(companyId, { tipo: 'bank', nombre, iban: c.iban, localId: null, comun: true }, quien)
      setCuentas((cs) => (cs ?? []).map((x) => (x.id === c.id ? { ...x, va: nombre } : x)))
      setHecho(`${nombre} dada de alta${h.cuenta ? `, con su cuenta contable ${h.cuenta}` : ''}.`)
    } catch (e) { setError(mensajeDeAlta(e)) }
    setHaciendo(null)
  }

  const conectar = async () => {
    setError(null); setHecho(null); setHaciendo('Conectando y leyendo el banco. Puede tardar un minuto.')
    const r = await bancoDirecto<{ leido: boolean }>('conectar', { empresa: companyId, fichero, desde: desde || null })
    setHaciendo(null)
    if (!r.ok) { setError(r.texto); return }
    alConectar({ tipo: r.leido ? 'ok' : 'error', texto: r.texto ?? 'Banco conectado.' })
  }

  const alguna = (cuentas ?? []).some((c) => c.va)
  return (
    <Dialogo titulo={cuentas ? 'Estas son tus cuentas' : 'Conectar mi banco'} alCerrar={alCerrar}>
      {!cuentas && (
        <div className="cx-formulario">
          <p className="cx-ayuda">Quien habla con tu banco es <strong>open-banking.io</strong>, un servicio aparte que contratas y pagas tú. Solo puede leer: nadie puede mover dinero con esto.</p>
          <ol className="cx-ayuda cxb-revolut-instrucciones">
            <li>Entra en <a href={WEB_OBI} target="_blank" rel="noreferrer">open-banking.io</a>, crea tu cuenta y añade tu banco. Te pedirá el permiso en la web del banco, como siempre que entras.</li>
            <li>Ve a su página <strong>Developers</strong>, crea una clave y descarga el fichero <strong>credentials.json</strong>. Hazlo seguido: la clave solo se enseña una vez.</li>
            <li>Sube aquí ese fichero, sin abrirlo ni cambiarlo.</li>
          </ol>
          <label className="cx-campo"><span>El fichero de open-banking.io</span>
            <input className="cx-input" type="file" accept=".json,application/json" disabled={!!haciendo} data-prueba="banco-fichero"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(mirar) }} />
          </label>
          <p className="cx-ayuda">Ese fichero es la llave para leer tu banco: no lo mandes por correo. Sumied lo guarda cifrado y no se lo enseña a nadie.</p>
        </div>
      )}
      {cuentas && (
        <div className="cx-formulario" data-prueba="banco-cuentas">
          <p className="cx-ayuda">Solo se leen las que son de esta empresa.</p>
          {cuentas.map((c) => {
            const d = destinoDeCuenta(c)
            return (
              <div key={c.id} className="cxb-lista-fila">
                <span className="cxb-lista-texto"><strong>{nombreDeCuenta(c)}</strong>
                  <span className="cx-ayuda">{c.titular ? `${c.titular} · ` : ''}{d.texto}</span></span>
                {d.alta && <button type="button" className="cx-boton-sec" disabled={!!haciendo} onClick={() => void darDeAlta(c)}>Darla de alta</button>}
              </div>
            )
          })}
          <label className="cx-campo"><span>Traer los movimientos desde (opcional)</span>
            <input className="cx-input" type="date" value={desde} min={primerDiaPosible(hoy)} max={hoy} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <p className="cx-ayuda">Sin fecha, sigue desde tu último extracto. Si no hay ninguno, trae los últimos 30 días.</p>
        </div>
      )}
      {haciendo && <p className="cx-ayuda" role="status">{haciendo}</p>}
      {hecho && <div className="cx-guardado" role="status">{hecho}</div>}
      {error && <div className="cx-error" role="alert">{error}</div>}
      <div className="cx-pie">
        <button type="button" className="cx-boton-sec" disabled={!!haciendo} onClick={cuentas ? () => { setCuentas(null); setFichero(null); setError(null); setHecho(null) } : alCerrar}>{cuentas ? 'Subir otro fichero' : 'Cancelar'}</button>
        {cuentas && <button type="button" className="cx-boton" disabled={!alguna || !!haciendo} onClick={() => void conectar()}>Conectar</button>}
      </div>
    </Dialogo>
  )
}
