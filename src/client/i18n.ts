import { useSyncExternalStore } from 'react'
import {
  getLocale,
  getLocaleSnapshot,
  isSupportedLocale,
  resolveLocale,
  setLocale,
  subscribeLocale,
  t,
  type Locale,
} from '../shared/i18n'

export const LOCALE_STORAGE_KEY = 'dsh-ide-database:locale'

/** Minimal view of the DSH locale service used by the client bundle. */
export interface DshLocaleService {
  getLocale?: () => { active?: string }
  getSnapshot?: () => { active?: string }
  subscribe?: (listener: () => void) => (() => void) | void
  setLocale?: (id: string) => void
}

let dshLocale: DshLocaleService | undefined

function adoptDshLocale(): void {
  if (dshLocale === undefined) return
  const snapshot = dshLocale.getLocale?.() ?? dshLocale.getSnapshot?.()
  const active = snapshot?.active
  if (typeof active === 'string') setLocale(resolveLocale(active))
}

/**
 * Follow DSH's active locale instead of keeping a plugin-local preference.
 * DSH owns browser detection and persists locale.preference; this bundle only
 * maps its active id onto a registered dictionary. Safe to call once per
 * activation; the returned disposer unsubscribes on unload.
 */
export function bindDshLocale(service: DshLocaleService): () => void {
  if (!service) return () => {}
  dshLocale = service
  adoptDshLocale()
  const stop = service.subscribe?.(adoptDshLocale)
  return () => {
    if (dshLocale === service) dshLocale = undefined
    stop?.()
  }
}

/** Standalone fallback for tests and hosts without the DSH locale service. */
try {
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
  if (isSupportedLocale(stored)) setLocale(stored)
} catch {
  // Storage may be blocked; the in-memory default is still usable.
}

/** Subscribe a component to locale changes so its translated text re-renders. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocaleSnapshot)
}

/** Call this in any component that renders translated strings. */
export function useT(): typeof t {
  useLocale()
  return t
}

/** Change the interface language through DSH when available. */
export function changeLocale(locale: Locale): void {
  const resolved = resolveLocale(locale)
  setLocale(resolved)
  if (dshLocale !== undefined) {
    dshLocale.setLocale?.(resolved)
    return
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, resolved)
  } catch {
    // Best effort only.
  }
}

export { t, translateMessage, localizedRecord } from '../shared/i18n'
