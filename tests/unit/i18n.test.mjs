import { afterEach, describe, expect, it } from 'vitest'

import {
  DEFAULT_LOCALE,
  getLocale,
  normalizeLocale,
  localizedRecord,
  setLocale,
  subscribeLocale,
  t,
  translate,
} from '../../lib/shared/i18n.js'

afterEach(() => {
  setLocale(DEFAULT_LOCALE)
})

describe('i18n core', () => {
  it('starts in Chinese and returns the source string verbatim', () => {
    expect(getLocale()).toBe('zh')
    expect(t('新增数据源')).toBe('新增数据源')
    expect(t('共 {n} 条', { n: 12 })).toBe('共 12 条')
  })

  it('translates and interpolates in English', () => {
    setLocale('en')
    expect(t('新增数据源')).toBe('Add data source')
    expect(t('查找{label}…', { label: '数据源' })).toBe('Find 数据源…')
    expect(translate('设置', undefined, 'en')).toBe('Settings')
  })

  it('falls back to the key for untranslated strings', () => {
    setLocale('en')
    expect(t('这个键根本不存在')).toBe('这个键根本不存在')
  })

  it('normalizes malformed values to Chinese', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('fr')).toBe('zh')
    expect(normalizeLocale(null)).toBe('zh')
    setLocale('fr')
    expect(getLocale()).toBe('zh')
  })

  it('keeps the English dictionary clean and complete', async () => {
    const { en } = await import('../../lib/shared/locales/en.js')
    const keys = Object.keys(en)
    expect(keys.length).toBeGreaterThan(700)
    for (const [key, value] of Object.entries(en)) {
      expect(key === 'English' || /[\u3400-\u9fff]/.test(key) || key.includes('{p')).toBe(true)
      expect(value.length).toBeGreaterThan(0)
      expect(value).not.toMatch(/[\u3400-\u9fff]/)
    }
  })

  it('notifies subscribers only on a real change', () => {
    let calls = 0
    const stop = subscribeLocale(() => { calls += 1 })
    setLocale('en')
    setLocale('en')
    setLocale('zh')
    stop()
    setLocale('en')
    expect(calls).toBe(2)
  })

  it('translates localized records at access time', () => {
    const labels = localizedRecord({ add: '新增数据源', settings: '设置' })
    expect(labels.add).toBe('新增数据源')
    setLocale('en')
    expect(labels.add).toBe('Add data source')
    expect(labels.settings).toBe('Settings')
  })

  it('covers the previously unwrapped action and completion messages', () => {
    setLocale('en')
    expect(t('读取 DDL 失败：{error}', { error: 'boom' })).toBe('Failed to read DDL: boom')
    expect(t('清空回收站中的 {n} 个连接？保存的密码与结构缓存也会删除，且无法恢复。', { n: '3' })).toBe(
      'Empty 3 connections from Trash? The saved passwords and structure caches will also be deleted and cannot be recovered.',
    )
    expect(t('查询控制台（{selectedSchema}）', { selectedSchema: 'demo' })).toBe('SQL Console (demo)')
    expect(t('回收站（{n}）', { n: '2' })).toBe('Trash (2)')
    expect(t('关联 {table}.{column}', { table: 'users', column: 'id' })).toBe('Related to users.id')
  })
})
