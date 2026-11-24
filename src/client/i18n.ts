import { useSyncExternalStore } from 'react'
import {
  getLocale,
  getLocaleSnapshot,
  isSupportedLocale,
  setLocale,
  subscribeLocale,
  t,
  type Locale,
} from '../shared/i18n'

export const LOCALE_STORAGE_KEY = 'dsh-ide-database:locale'

/** Restore a previously chosen language. Chinese stays the default otherwise. */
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

/** Change the interface language and remember it for the next panel start. */
export function changeLocale(locale: Locale): void {
  setLocale(locale)
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // Best effort only.
  }
}

export { t, translateMessage, localizedRecord } from '../shared/i18n'
