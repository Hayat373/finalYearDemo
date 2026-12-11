import { useEffect, useState } from 'react'
import { kiosk } from './api'
import type { Catalogue } from './types'

let cache: Catalogue | null = null

export function useCatalogue(): Catalogue | null {
  const [c, setC] = useState<Catalogue | null>(cache)
  useEffect(() => {
    if (cache) return
    kiosk.forms().then((r) => {
      cache = r
      setC(r)
    })
  }, [])
  return c
}
