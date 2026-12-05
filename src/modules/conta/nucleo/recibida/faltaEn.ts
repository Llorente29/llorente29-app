// src/modules/conta/nucleo/recibida/faltaEn.ts
//
// E2 · La casilla donde está lo que falta (la del último aviso «Guardada, sin validar…» o «No se ha guardado: falta…»):
// la Caja de las piezas 17d la pinta en ámbar, con el aviso en su `title`. La usan la recibida y la expedida.

import { createContext } from 'react'

export const FaltaEn = createContext<{ sitio: string; texto: string } | null>(null)
