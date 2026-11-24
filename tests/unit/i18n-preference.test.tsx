// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'

import { bindDshLocale, changeLocale, t, useLocale } from '../../src/client/i18n'
import { DEFAULT_LOCALE, setLocale } from '../../src/shared/i18n'

function LocaleLabel(): JSX.Element {
  return createElement('span', null, useLocale())
}

function LocaleText(): JSX.Element {
  useLocale()
  return createElement('span', null, t('数据库'))
}

afterEach(() => {
  changeLocale(DEFAULT_LOCALE)
  window.localStorage.clear()
  cleanup()
})

describe('locale preference', () => {
  it('follows DSH locale service instead of local preference', async () => {
    let active = 'zh'
    const listeners = new Set<() => void>()
    const calls: string[] = []
    const service = {
      getLocale: () => ({ active }),
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
      setLocale: (id: string) => {
        calls.push(id)
        active = id
        for (const fn of listeners) fn()
      },
    }
    const dispose = bindDshLocale(service)
    try {
      render(createElement(LocaleLabel))
      expect(screen.getByText('zh')).toBeTruthy()
      expect(window.localStorage.getItem('dsh-ide-database:locale')).toBeNull()

      active = 'ja'
      for (const fn of listeners) fn()
      await waitFor(() => expect(screen.getByText('en')).toBeTruthy())
      expect(window.localStorage.getItem('dsh-ide-database:locale')).toBeNull()

      changeLocale('zh')
      expect(calls).toEqual(['zh'])
      await waitFor(() => expect(screen.getByText('zh')).toBeTruthy())
    } finally {
      dispose()
    }
  })

  it('persists the chosen locale and updates hook consumers', async () => {
    changeLocale(DEFAULT_LOCALE)
    render(createElement(LocaleLabel))
    expect(screen.getByText('zh')).toBeTruthy()

    changeLocale('en')
    await waitFor(() => expect(screen.getByText('en')).toBeTruthy())
    expect(window.localStorage.getItem('dsh-ide-database:locale')).toBe('en')

    changeLocale(DEFAULT_LOCALE)
    await waitFor(() => expect(screen.getByText('zh')).toBeTruthy())
    expect(window.localStorage.getItem('dsh-ide-database:locale')).toBe('zh')
  })

  it('re-renders translated text in place when the locale changes', async () => {
    changeLocale(DEFAULT_LOCALE)
    render(createElement(LocaleText))
    expect(screen.getByText('数据库')).toBeTruthy()
    changeLocale('en')
    await waitFor(() => expect(screen.getByText('Database')).toBeTruthy())
  })
})
