/**
 * Framework-agnostic internationalization core.
 *
 * - Chinese source strings are translation keys. Chinese is the built-in
 *   default, so the entire existing UI (and its tests) is unchanged until a
 *   language is explicitly selected.
 * - No navigator sniffing: DSH owns browser detection and the durable
 *   locale.preference; this core only follows the active locale it is given.
 * - Lookup follows DSH's rule: active locale, then English, then the key.
 * - Languages are registered in src/shared/locales/index.ts. Adding another
 *   language means adding one dictionary plus one registry entry; no UI code
 *   needs to know how many languages exist.
 */

import { builtinLocales } from './locales/index.js'

export type Locale = string

export const DEFAULT_LOCALE: Locale = 'zh'

/** DSH fallback locale when a registered dictionary misses a key. */
export const FALLBACK_LOCALE: Locale = 'en'

export type TranslationParams = Readonly<Record<string, string | number>>

export interface LocaleDefinition {
  /** Native name shown in the language picker, e.g. 中文 / English. */
  label: string
  dictionary: Readonly<Record<string, string>>
}

const definitions = new Map<Locale, LocaleDefinition>([
  [DEFAULT_LOCALE, { label: '中文', dictionary: {} }],
])

const messagePatternCache = new Map<Locale, MessagePattern[]>()

/** Register (or replace) a locale. Safe to call repeatedly. */
export function registerLocale(locale: Locale, definition: LocaleDefinition): void {
  if (locale.trim() === '') return
  definitions.set(locale, definition)
  messagePatternCache.clear()
}

/** Alias kept for code that only has a dictionary to register. */
export function registerTranslations(locale: Locale, dictionary: Readonly<Record<string, string>>): void {
  registerLocale(locale, { label: locale, dictionary })
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && definitions.has(value)
}

/** Preferred name for the supported-locale check used by the client. */
export const isSupportedLocale = isLocale

export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE
}

/** Map an external DSH locale id onto a dictionary this plugin can render. */
export function resolveLocale(value: unknown): Locale {
  if (typeof value !== 'string') return DEFAULT_LOCALE
  const lowered = value.toLowerCase()
  for (const locale of definitions.keys()) {
    if (locale.toLowerCase() === lowered) return locale
  }
  if (lowered === 'zh' || lowered.startsWith('zh-')) return DEFAULT_LOCALE
  return isLocale(FALLBACK_LOCALE) ? FALLBACK_LOCALE : DEFAULT_LOCALE
}

/** Ordered list for language pickers; Chinese is always first. */
export function getSupportedLocales(): { locale: Locale; label: string }[] {
  return [...definitions.entries()].map(([locale, definition]) => ({
    locale,
    label: definition.label,
  }))
}

let currentLocale: Locale = DEFAULT_LOCALE
const listeners = new Set<() => void>()

export function getLocale(): Locale {
  return currentLocale
}

/** Stable identity; suitable as a useSyncExternalStore server snapshot. */
export function getLocaleSnapshot(): Locale {
  return currentLocale
}

export function setLocale(next: unknown): void {
  const normalized = resolveLocale(next)
  if (normalized === currentLocale) return
  currentLocale = normalized
  for (const listener of [...listeners]) listener()
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function interpolate(text: string, params?: TranslationParams): string {
  if (params === undefined) return text
  let result = text
  for (const [name, value] of Object.entries(params)) {
    result = result.split('{' + name + '}').join(String(value))
  }
  return result
}

/** Translate a Chinese source string into the active locale. */
export function translate(key: string, params?: TranslationParams, locale: Locale = currentLocale): string {
  if (locale === DEFAULT_LOCALE) return interpolate(key, params)
  const own = definitions.get(locale)?.dictionary
  const fallback = definitions.get(FALLBACK_LOCALE)?.dictionary
  const found = own?.[key] ?? fallback?.[key]
  return interpolate(found ?? key, params)
}

/** Short alias used throughout the UI. */
export function t(key: string, params?: TranslationParams): string {
  return translate(key, params)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface MessagePattern {
  key: string
  pattern: RegExp
  params: string[]
}

function literalSpecificity(key: string): number {
  return key.replace(/\{p\d+\}/g, '').length
}

function messagePatterns(locale: Locale): MessagePattern[] {
  const cached = messagePatternCache.get(locale)
  if (cached !== undefined) return cached
  const own = definitions.get(locale)?.dictionary ?? {}
  const dictionary = locale === FALLBACK_LOCALE ? own : { ...(definitions.get(FALLBACK_LOCALE)?.dictionary ?? {}), ...own }
  const compiled = Object.keys(dictionary)
    .filter((key) => /\{p\d+\}/.test(key))
    .filter((key) => dictionary[key] !== key)
    .sort((a, b) => literalSpecificity(b) - literalSpecificity(a) || b.length - a.length)
    .map((key) => {
      const params: string[] = []
      let source = '^'
      let last = 0
      const placeholder = /\{p(\d+)\}/g
      let match: RegExpExecArray | null
      while ((match = placeholder.exec(key)) !== null) {
        source += escapeRegExp(key.slice(last, match.index))
        params.push('p' + match[1])
        source += '(.+?)'
        last = match.index + match[0].length
      }
      source += escapeRegExp(key.slice(last)) + '$'
      return { key, pattern: new RegExp(source), params }
    })
  messagePatternCache.set(locale, compiled)
  return compiled
}

/** Translate a message that may be a host-side template with substituted values. */
export function translateMessage(message: string, locale: Locale = currentLocale): string {
  const direct = translate(message, undefined, locale)
  if (direct !== message) return direct
  if (!/[\u3400-\u9fff]/.test(message)) return message
  for (const { key, pattern, params } of messagePatterns(locale)) {
    const match = pattern.exec(message)
    if (match === null) continue
    const values: Record<string, string> = {}
    params.forEach((name, index) => {
      values[name] = match[index + 1]
    })
    const result = translate(key, values, locale)
    if (result !== key && result !== message) return result
  }
  return message
}

/** Build a map whose values are translated on access, not at import time. */
export function localizedRecord<K extends string>(source: Record<K, string>): Record<K, string> {
  const result = {} as Record<K, string>
  for (const key of Object.keys(source) as K[]) {
    Object.defineProperty(result, key, {
      enumerable: true,
      configurable: true,
      get: () => t(source[key]),
    })
  }
  return result
}

for (const [locale, definition] of Object.entries(builtinLocales)) {
  registerLocale(locale, definition)
}
