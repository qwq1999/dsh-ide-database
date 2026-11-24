import { t, translateMessage } from '../i18n'
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { PRESET_LABEL, PRESET_ORDER, PRESETS, presetOf } from '../../shared/presets'
import type {
  ClientConnection,
  ConnectionDraft,
  ConnectionTestResult,
  DriverStatus,
  PresetId,
} from '../../shared/types'
import { api } from '../api'
import { copyText } from '../colmenu'
import { dialectLabel, formatMs } from '../format'
import { DatabaseIcon, PlusIcon, TrashIcon } from '../icons'
import { Banner, Button, Field, Loading, Modal, Select, Switch, Tag, TextArea, TextInput } from '../ui'

export interface ConnectionModalProps {
  open: boolean
  editing: ClientConnection | null
  drivers: DriverStatus[]
  onClose: () => void
  onSaved: () => void
  onDelete: (connection: ClientConnection) => void
  notify: (text: string, tone?: 'info' | 'success' | 'error') => void
}

function toParamsText(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
}

function parseParamsText(text: string): Record<string, string> {
  // A JDBC property may legitimately be named `__proto__`; a plain object
  // would send that assignment to the prototype setter instead of keeping it.
  const params: Record<string, string> = Object.create(null)
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    params[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
  }
  return params
}

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return translateMessage(message)
}

export function ConnectionModal(props: ConnectionModalProps): ReactElement | null {
  const [choice, setChoice] = useState<string>('mysql')
  const [name, setName] = useState('')
  const [host, setHost] = useState('127.0.0.1')
  const [port, setPort] = useState('3306')
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [database, setDatabase] = useState('')
  const [redisDb, setRedisDb] = useState('0')
  const [paramsText, setParamsText] = useState('')
  const [readOnly, setReadOnly] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)
  const [error, setError] = useState('')
  // A save/test in flight must not act on a different modal instance after the
  // user closes this one and opens another while the request is pending.
  const requestRef = useRef(0)
  // Editing invalidates a displayed banner, but it must NOT invalidate an
  // in-flight test/save: those use requestRef (bumped only when the modal
  // instance changes). Keeping the two tokens separate lets a late test
  // result reset its own loading state while still hiding a stale banner.
  const bannerVersion = useRef(0)

  const customDrivers = useMemo(() => props.drivers.filter((driver) => driver.preset === null), [props.drivers])
  const editing = props.editing

  useEffect(() => {
    requestRef.current += 1
    setError('')
    setTestResult(null)
    setSaving(false)
    setTesting(false)
    if (!props.open) return
    if (editing) {
      setChoice(editing.driver === 'custom' ? `custom:${editing.customDriverId ?? ''}` : editing.driver)
      setName(editing.name)
      setHost(editing.host)
      setPort(String(editing.port))
      setUser(editing.user)
      setDatabase(editing.database)
      setRedisDb(String(editing.redisDb))
      setParamsText(toParamsText(editing.params))
      setReadOnly(editing.readOnly)
      setPassword('')
      setClearPassword(false)
      return
    }
    setChoice('mysql')
    setName('')
    setHost('127.0.0.1')
    setPort(String(PRESETS.mysql.defaultPort))
    setUser('')
    setDatabase('')
    setRedisDb('0')
    setParamsText('')
    setReadOnly(false)
    setPassword('')
    setClearPassword(false)
  }, [props.open, editing])

  if (!props.open) return null

  const isCustom = choice.startsWith('custom:')
  const customId = isCustom ? choice.slice('custom:'.length) : undefined
  const customDriver = customDrivers.find((driver) => driver.id === customId)
  const preset = !isCustom ? presetOf(choice) : undefined
  /** File based engines have no host, port or credentials to fill in. */
  const fileBased = preset?.hostOptional === true
  const dialect = isCustom ? customDriver?.dialect : preset?.dialect
  const isRedis = dialect === 'redis'

  const driverOptions = [
    ...PRESET_ORDER.map((id) => ({
      value: id as string,
      label: `${PRESET_LABEL[id]}${PRESETS[id].needsJava ? '' : ''}`,
    })),
    ...customDrivers.map((driver) => ({ value: `custom:${driver.id}`, label: t("{p1}（自定义）", { p1: driver.name }) })),
  ]

  // A test result or validation error only describes the draft that produced
  // it. Editing any field invalidates both, otherwise a stale 'connected'
  // banner sits next to a new validation error.
  const clearFeedback = (): void => {
    // Only invalidate the banner, not the operation token: a test/save already
    // in flight must still be able to reset its loading state and fire its
    // callbacks when it resolves.
    bannerVersion.current += 1
    setTestResult(null)
    setError('')
  }

  const changeChoice = (value: string) => {
    setChoice(value)
    clearFeedback()
    if (value.startsWith('custom:')) return
    const spec = presetOf(value)
    if (spec) setPort(String(spec.defaultPort))
  }

  const buildDraft = (): ConnectionDraft => ({
    id: editing?.id,
    name: name.trim(),
    driver: isCustom ? 'custom' : (choice as PresetId),
    customDriverId: isCustom ? customId : undefined,
    // File based engines keep no host; do not persist whatever the previous preset left behind.
    host: fileBased ? '' : host.trim(),
    port: fileBased ? 0 : Number.parseInt(port, 10) || 0,
    user: user.trim(),
    ...(password !== '' ? { password } : {}),
    ...(clearPassword ? { clearPassword: true } : {}),
    database: isRedis ? '' : database.trim(),
    redisDb: Number.parseInt(redisDb, 10) || 0,
    params: isRedis ? {} : parseParamsText(paramsText),
    // The read-only flag is chosen once, when the connection is created; an edit
    // always keeps the stored value (the switch is disabled for existing rows).
    readOnly: editing ? editing.readOnly : readOnly,
  })

  const validate = (draft: ConnectionDraft): string => {
    if (draft.name === '') return t("请填写连接名称")
    const spec = isCustom ? undefined : PRESETS[choice as PresetId]
    const hostOptional = spec?.hostOptional === true
    if (draft.host === '' && !hostOptional) return t("请填写主机地址")
    if (!hostOptional && (!Number.isInteger(draft.port) || draft.port < 1 || draft.port > 65535)) {
      return t("端口需在 1-65535 之间")
    }
    if (hostOptional && draft.database === '') return t("请填写数据库文件路径")
    if (isCustom && !customDriver) return t("请选择或先新增一个自定义驱动")
    return ''
  }

  const test = async () => {
    const draft = buildDraft()
    const problem = validate(draft)
    if (problem) {
      setTestResult(null)
      setError(problem)
      return
    }
    if (isRedis) {
      setTestResult(null)
      setError(t("Redis 连接请在保存后通过面板连接验证"))
      return
    }
    const request = requestRef.current
    const banner = bannerVersion.current
    setTesting(true)
    setError('')
    try {
      // Pass the draft as-is, including its id: the host uses the id only to
      // resolve a stored password when the field is left blank (probeId is a
      // separate random id, so this cannot evict a live session).
      const result = await api.testConnection(draft)
      if (requestRef.current === request && bannerVersion.current === banner) setTestResult(result)
    } catch (cause) {
      if (requestRef.current === request && bannerVersion.current === banner) {
        setTestResult(null)
        setError(errorText(cause))
      }
    } finally {
      if (requestRef.current === request) setTesting(false)
    }
  }

  const save = async () => {
    const draft = buildDraft()
    const problem = validate(draft)
    if (problem) {
      setTestResult(null)
      setError(problem)
      return
    }
    const request = requestRef.current
    setSaving(true)
    setError('')
    try {
      await api.saveConnection(draft)
      if (requestRef.current !== request) return
      props.notify(editing ? t("连接已更新") : t("连接已创建"), 'success')
      props.onSaved()
      props.onClose()
    } catch (cause) {
      if (requestRef.current === request) setError(errorText(cause))
    } finally {
      if (requestRef.current === request) setSaving(false)
    }
  }

  return (
    <Modal
      open={props.open}
      title={
        <span className="dshdb-inline">
          <DatabaseIcon size={14} />
          {editing ? t("编辑连接 · {p1}", { p1: editing.name }) : t("新建数据源连接")}
        </span>
      }
      onClose={props.onClose}
      footer={
        <>
          {editing ? (
            <Button variant="danger" size="sm" icon={<TrashIcon size={12} />} onClick={() => props.onDelete(editing)}>
              
              {t("删除")}
            </Button>
          ) : null}
          <div className="dshdb-modal-foot-spacer" />
          {!isRedis ? (
            <Button onClick={() => void test()} loading={testing}>
              
              {t("测试连接")}
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => void save()} loading={saving}>
            
            {t("保存")}
          </Button>
        </>
      }
    >
      <div className="dshdb-form">
        <div className="dshdb-form-grid">
          <Field label={t("名称")} required span>
            <TextInput
              value={name}
              autoFocus
              placeholder={t("例如 本地 MySQL")}
              onChange={(event) => { setName(event.target.value); clearFeedback() }}
            />
          </Field>
          <Field label={t("驱动")} required span hint={dialect ? t("方言：{p1}", { p1: dialectLabel(dialect) }) : undefined}>
            <Select options={driverOptions} value={choice} onValueChange={changeChoice} />
          </Field>
          {isCustom && !customDriver ? (
            <div className="dshdb-span-2">
              <Banner tone="warn">{t("还没有自定义驱动，请先在「设置」标签页新增。")}</Banner>
            </div>
          ) : null}
          {fileBased ? null : (
            <>
              <Field label={t("主机")} required>
                <TextInput value={host} onChange={(event) => { setHost(event.target.value); clearFeedback() }} placeholder="127.0.0.1" />
              </Field>
              <Field label={t("端口")} required>
                <TextInput
                  value={port}
                  inputMode="numeric"
                  onChange={(event) => { setPort(event.target.value.replace(/[^0-9]/g, '')); clearFeedback() }}
                />
              </Field>
              <Field label={t("用户名")}>
                <TextInput value={user} onChange={(event) => { setUser(event.target.value); clearFeedback() }} placeholder={isRedis ? 'default' : t("用户名")} />
              </Field>
              <Field label={t("密码")} hint={editing?.hasPassword ? t("已保存密码，留空则保持不变") : undefined}>
                <TextInput
                  type="password"
                  value={password}
                  autoComplete="new-password"
                  onChange={(event) => { setPassword(event.target.value); clearFeedback() }}
                  placeholder={editing?.hasPassword ? t("留空则保持不变") : t("密码")}
                />
              </Field>
              {editing?.hasPassword ? (
                <div className="dshdb-span-2">
                  <Switch checked={clearPassword} onChange={(value) => { setClearPassword(value); clearFeedback() }} label={t("清除已保存的密码")} />
                </div>
              ) : null}
            </>
          )}
          {isRedis ? (
            <Field label={t("逻辑库序号")} hint={t("Redis 数据库编号，默认 0")}>
              <TextInput
                value={redisDb}
                inputMode="numeric"
                onChange={(event) => { setRedisDb(event.target.value.replace(/[^0-9]/g, '')); clearFeedback() }}
              />
            </Field>
          ) : (
            <Field label={t("数据库 / 服务名")} span={fileBased} hint={preset?.databaseHint ?? t("可留空，连接后再选择 schema")}>
              <TextInput
                value={database}
                onChange={(event) => { setDatabase(event.target.value); clearFeedback() }}
                placeholder={fileBased ? t("例如 ./data/app.db") : t("可留空")}
              />
            </Field>
          )}
          {!isRedis ? (
            <Field label={t("额外 JDBC 参数")} span hint={t("每行一个 key=value，例如 useSSL=false")}>
              <TextArea
                value={paramsText}
                onChange={(event) => { setParamsText(event.target.value); clearFeedback() }}
                placeholder={'useSSL=false\nconnectTimeout=10000'}
              />
            </Field>
          ) : null}
          <div className="dshdb-span-2 dshdb-list">
            <Switch
              checked={readOnly}
              onChange={(value) => { setReadOnly(value); clearFeedback() }}
              disabled={editing != null}
              label={
                editing == null
                  ? t("只读连接（面板与 Agent 均拒绝写操作）")
                  : t("只读连接（仅新建时设置，创建后不能修改；需变更请新建连接）")
              }
            />
          </div>
        </div>

        {testResult ? (
          <Banner tone={testResult.ok ? 'success' : 'error'}>
            {testResult.ok
              ? t("连接成功 · {p1} {p2} · {p3}{p4}", { p1: testResult.server?.product ?? '', p2: testResult.server?.version ?? '', p3: formatMs(testResult.latencyMs), p4: testResult.note === undefined ? '' : ` · ${translateMessage(testResult.note)}` })
              : t("连接失败：{error}", { error: testResult.message === undefined ? t("未知错误") : translateMessage(testResult.message) })}
          </Banner>
        ) : null}
        {error ? (
          <Banner
            tone="error"
            actions={
              <Button size="sm" variant="ghost" title={t("复制错误信息")} onClick={() => void copyText(error)}>
                
                {t("复制")}
              </Button>
            }
          >
            {error}
          </Banner>
        ) : null}
        {testing ? (
          <span className="dshdb-muted dshdb-inline" style={{ fontSize: 11 }}>
            <Loading label={t("正在测试连接…")} />
          </span>
        ) : null}
        {isCustom ? <Tag tone="business">{t("自定义驱动")}</Tag> : null}
        {!isRedis && dialect ? (
          <span className="dshdb-muted" style={{ fontSize: 11 }}>
            
            {t("驱动类：")}{customDriver?.driverClass ?? preset?.driverClass ?? '—'}
          </span>
        ) : null}
        {!editing ? null : (
          <span className="dshdb-muted" style={{ fontSize: 11 }}>
            
            {t("连接 ID：")}{editing.id}
          </span>
        )}
      </div>
    </Modal>
  )
}