// src/modules/conta/crm/hoy/api.ts
//
// CRM12 · Lo que «Hoy» pide a la base que no pedía ninguna otra pantalla: las fichas abiertas, lo que hay en juego y
// las paradas sin tarea abierta (20261213T0645, con la RLS de quien llama). Las tareas y los mensajes se leen con lo de
// siempre (tareas/api y canal).
import { rpc } from '@/modules/conta/services/bd'
import type { FichasHoy, Quien } from '@/modules/conta/crm/hoy/modelo'

export const POR_PAGINA = 50

export const leerFichasHoy = (cuenta: string, quien: Quien, desde = 0, limite = POR_PAGINA) =>
  rpc<FichasHoy>('conta_crm_hoy_fichas', { p_cuenta: cuenta, p_quien: quien, p_desde: desde, p_limite: limite })
