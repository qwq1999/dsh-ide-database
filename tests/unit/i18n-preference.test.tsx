// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'

import { changeLocale, useLocale } from '../../src/client/i18n'
import { DEFAULT_LOCALE, setLocale } from '../../src/shared/i18n'

function LocaleLabel(): JSX.Element {
  return createElement('span', null, useLocale())
}

afterEach(() => {
  changeLocale(DEFAULT_LOCALE)
  window.localStorage.clear()
  cleanup()
})

describe('locale preference', () => {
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
})
