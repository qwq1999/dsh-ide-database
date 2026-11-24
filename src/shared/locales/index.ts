import { en } from './en.js'

/** One entry here is all it takes to offer another interface language. */
export interface BuiltinLocale {
  label: string
  dictionary: Readonly<Record<string, string>>
}

export const builtinLocales: Readonly<Record<string, BuiltinLocale>> = {
  en: { label: 'English', dictionary: en },
}
