import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import type { CustomDriverStatus, DbSettings, DriverStatus, EnvStatus } from '../../shared/types'
import {
  SHORTCUTS,
  SHORTCUT_SCOPE_LABEL,
  bindingFromEvent,
  bindingOf,
  conflictingShortcut,
  formatBinding,
  shortcutDef,
  type ShortcutDef,
  type ShortcutScope,
} from '../../shared/keymap'
import { formatBytes } from '../format'
import { changeLocale, useLocale, t } from '../i18n'
import { getSupportedLocales } from '../../shared/i18n'
import { IS_MAC } from '../keymap'
import { ArrowDownIcon, ArrowUpIcon, DatabaseIcon, DownloadIcon, EditIcon, PlusIcon, RefreshIcon, TrashIcon } from '../icons'
import { CONSOLE_ACTION_LABEL, consoleActionIcon } from '../consoleactions'
import { orderConsoleActions, type ConsoleActionId } from '../../shared/consoleactions'
import { TOOLBAR_ACTION_LABEL, toolbarActionIcon } from '../toolbaractions'
import { orderToolbarActions, type ToolbarActionId } from '../../shared/toolbaractions'
import { Banner, Button, Field, Loading, Panel, Select, Switch, Tag, TextInput } from '../ui'

/** Panel order: the editor first, then everything the user reaches with a mouse. */
const SHORTCUT_SCOPES: ShortcutScope[] = ['console', 'result', 'table', 'tree', 'redis']

function ShortcutRow(props: {
  def: ShortcutDef
  overrides: Record<string, string>
  onChange: (binding: string | null) => void
}): ReactElement {
  const { def, overrides, onChange } = props
  const [recording, setRecording] = useState(false)
  const [problem, setProblem] = useState('')
  const binding = bindingOf(def.id, overrides)

  /** Record the keypress itself; Esc leaves, Delete clears the override. */
  const capture = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    const field = event.currentTarget
    if (event.key === 'Escape' || event.key === 'Tab') {
      setRecording(false)
      field.blur()
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      setProblem('')
      setRecording(false)
      onChange(null)
      field.blur()
      return
    }
    const next = bindingFromEvent(event)
    if (next === null) {
      setProblem(t("要带 Ctrl/⌘ 或 Alt，功能键（F1–F12）可以单独用"))
      return
    }
    const taken = conflictingShortcut(def.id, next, overrides)
    if (taken !== null) {
      setProblem(t("与「{name}」冲突", { name: shortcutDef(taken).label }))
      return
    }
    setProblem('')
    setRecording(false)
    onChange(next)
    field.blur()
  }

  return (
    <div className="dshdb-driver-row">
      <div className="dshdb-driver-main">
        <div className="dshdb-driver-name">{def.label}</div>
        {problem !== '' ? <div className="dshdb-field-error">{problem}</div> : null}
      </div>
      <TextInput
        readOnly
        data-owns-escape
        style={{ width: 168, textAlign: 'center' }}
        aria-label={t("{label} 的快捷键", { label: def.label })}
        title={t("点一下再按新的组合键（Esc 取消，Delete 恢复默认）")}
        value={recording ? t("按下组合键…") : formatBinding(binding, IS_MAC)}
        onFocus={() => {
          setRecording(true)
          setProblem('')
        }}
        onBlur={() => setRecording(false)}
        onKeyDown={capture}
      />
      <Button
        size="sm"
        variant="ghost"
        disabled={overrides[def.id] === undefined}
        onClick={() => onChange(null)}
      >
        
        {t("恢复默认")}
      </Button>
    </div>
  )
}

export interface SettingsViewProps {
  settings: DbSettings
  env: EnvStatus
  drivers: DriverStatus[]
  saving: boolean
  downloading: string
  downloadingJava: boolean
  onSave: (settings: DbSettings) => void
  onRefresh: () => void
  onDownload: (driverId: string) => void
  onDownloadJava: () => void
  onAddCustomDriver: () => void
  onEditCustomDriver: (driver: DriverStatus) => void
  onDeleteCustomDriver: (driver: DriverStatus) => void
}

const JAVA_SOURCE_LABEL: Record<string, string> = {
  setting: t("设置指定"),
  bundled: t("随包内置"),
  downloaded: t("已下载"),
  JAVA_HOME: 'JAVA_HOME',
  PATH: 'PATH',
  jdks: t("JDK 目录"),
  missing: t("未找到"),
}

function JavaBadge({ env }: { env: EnvStatus }): ReactElement {
  const java = env.java
  return (
    <div className="dshdb-kv" style={{ padding: 0 }}>
      <span className="dshdb-kv-key">Java</span>
      <span className="dshdb-kv-val dshdb-inline">
        {java.available ? <Tag tone="success">{t("可用")}</Tag> : <Tag tone="error">{t("未找到")}</Tag>}
        <span className="dshdb-mono">{java.version ?? java.message ?? t("未检测到 Java")}</span>
      </span>
      <span className="dshdb-kv-key">{t("来源")}</span>
      <span className="dshdb-kv-val dshdb-mono" title={java.source}>
        {JAVA_SOURCE_LABEL[java.source] ?? java.source}
      </span>
      {java.path ? (
        <>
          <span className="dshdb-kv-key">{t("路径")}</span>
          <span className="dshdb-kv-val dshdb-mono" title={java.path}>
            {java.path}
          </span>
        </>
      ) : null}
      <span className="dshdb-kv-key">{t("数据目录")}</span>
      <span className="dshdb-kv-val dshdb-mono" title={env.configPath}>
        {env.configPath}
      </span>
      <span className="dshdb-kv-key">{t("JDBC 桥")}</span>
      <span className="dshdb-kv-val dshdb-inline">
        {env.bridgeBuilt ? <Tag tone="success">{t("已构建")}</Tag> : <Tag tone="warn">{t("缺失")}</Tag>}
        <span className="dshdb-mono" title={env.bridgeJar}>
          {env.bridgeJar}
        </span>
      </span>
      <span className="dshdb-kv-key">{t("版本")}</span>
      <span className="dshdb-kv-val dshdb-mono">
        v{env.pluginVersion} · {env.platform}
      </span>
    </div>
  )
}

export function SettingsView(props: SettingsViewProps): ReactElement {
  const [draft, setDraft] = useState<DbSettings>(props.settings)
  const locale = useLocale()
  // Background refresh rebuilds the settings snapshot with the same content but
  // a fresh identity every 1.5s. Only re-seed the draft when the content actually
  // changes, otherwise every poll silently wipes the user's unsaved edits.
  const syncedSettings = useRef(JSON.stringify(props.settings))

  useEffect(() => {
    const next = JSON.stringify(props.settings)
    if (next === syncedSettings.current) return
    syncedSettings.current = next
    setDraft(props.settings)
  }, [props.settings])

  const update = <K extends keyof DbSettings>(key: K, value: DbSettings[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }))
  }

  const updateNumber = (
    key: 'maxRows' | 'queryTimeoutSec' | 'connectTimeoutSec' | 'redisScanCount',
    value: string,
    min: number,
    max: number,
  ) => {
    const parsed = Number.parseInt(value, 10)
    // Only clamp the upper bound while typing. Clamping the lower bound on
    // every keystroke makes small values in a field with a high minimum
    // (e.g. redisScanCount min=10) impossible to type: clearing gives 10 and
    // typing '2' clamps straight back to 10. The host re-validates the lower
    // bound on save (config.ts asInt), so intermediate drafts may be below min.
    const next = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), max) : min
    update(key, next)
  }

  const javaCandidates = props.env.java.candidates ?? []
  const knownJavaPaths = new Set(javaCandidates.map((candidate) => candidate.path))
  const customJavaPath =
    draft.javaPath.trim() !== '' && !knownJavaPaths.has(draft.javaPath) ? draft.javaPath : undefined
  const javaOptions = [
    { value: '', label: t("自动（按 JAVA_HOME、PATH、JDK 目录查找）") },
    ...javaCandidates.map((candidate, index) => ({
      value: candidate.path,
      label: t("Java {p1} · {p2}{p3}{p4}", { p1: candidate.major, p2: candidate.version, p3: candidate.source === 'bundled' ? t("（内置）") : candidate.source === 'downloaded' ? t("（已下载）") : '', p4: index === 0 ? t(" · 最新") : '' }),
    })),
    ...(customJavaPath !== undefined ? [{ value: customJavaPath, label: customJavaPath }] : []),
  ]

  const presets = props.drivers.filter((driver) => driver.preset !== null)
  const customs = props.drivers.filter((driver) => driver.preset === null)
  const keybindings = draft.keybindings ?? {}
  const actionOrder = orderConsoleActions(draft.consoleActions)
  /** Swap one step up or down; the header buttons are disabled at the ends. */
  const moveAction = (id: ConsoleActionId, offset: -1 | 1): void => {
    const index = actionOrder.indexOf(id)
    const target = index + offset
    if (index < 0 || target < 0 || target >= actionOrder.length) return
    const next = [...actionOrder]
    next.splice(index, 1)
    next.splice(target, 0, id)
    update('consoleActions', next)
  }
  const toolbarOrder = orderToolbarActions(draft.toolbarActions)
  const moveToolbarAction = (id: ToolbarActionId, offset: -1 | 1): void => {
    const index = toolbarOrder.indexOf(id)
    const target = index + offset
    if (index < 0 || target < 0 || target >= toolbarOrder.length) return
    const next = [...toolbarOrder]
    next.splice(index, 1)
    next.splice(target, 0, id)
    update('toolbarActions', next)
  }

  return (
    <div className="dshdb-scroll dshdb-scroll-thin" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Panel
        title={t("界面语言")}
        collapsible
        actions={
          <Select
            options={getSupportedLocales().map((item) => ({ value: item.locale, label: item.label }))}
            value={locale}
            onValueChange={(value) => changeLocale(value)}
          />
        }
      >
        <div className="dshdb-hint">{t("切换后立即生效，并记住选择")}</div>
      </Panel>
      <Panel
        title={t("运行环境")}
        collapsible
        actions={
          <div className="dshdb-inline">
            <Button size="sm" variant="ghost" loading={props.saving} onClick={() => props.onSave(draft)}>
              
              {t("保存")}
            </Button>
            {/* Downloading a JRE only helps when nothing usable was found; once a
                runtime exists (bundled, JAVA_HOME, PATH...) the button is noise. */}
            {props.env.java.available && props.env.java.source !== 'downloaded' ? null : (
              <Button
                size="sm"
                variant="primary"
                icon={<DownloadIcon size={12} />}
                loading={props.downloadingJava}
                disabled={props.downloadingJava}
                onClick={props.onDownloadJava}
              >
                {props.env.java.available ? t("重新下载 Java") : t("下载 Java")}
              </Button>
            )}
          </div>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <JavaBadge env={props.env} />
        <div style={{ marginTop: 8 }}>
          <Field
            label={t("Java 可执行文件")}
            hint={t("留空时优先使用随包内置或已下载的 Java，再按 JAVA_HOME、PATH、常见 JDK 目录查找")}
          >
            {javaOptions.length > 1 ? (
              <Select
                options={javaOptions}
                value={draft.javaPath}
                onValueChange={(value) => update('javaPath', value)}
              />
            ) : null}
            <TextInput
              value={draft.javaPath}
              placeholder={t("例如 C:\\\\\\\\Program Files\\\\\\\\Java\\\\\\\\jdk-21\\\\\\\\bin\\\\\\\\java.exe")}
              onChange={(event) => update('javaPath', event.target.value)}
            />
          </Field>
        </div>
        <div className="dshdb-muted" style={{ marginTop: 6, fontSize: 11 }}>
          
          {t("下载的 Java 运行环境保存在数据目录的 jre 文件夹，随面板一起升级，不会影响系统已有的 JDK。")}
        </div>
        {!props.env.bridgeBuilt ? (
          <div style={{ marginTop: 6 }}>
            <Banner tone="warn">{t("JDBC 桥接器缺失，SQL 连接将不可用。运行 `npm run build:bridge` 后重试。")}</Banner>
          </div>
        ) : null}
        {!props.env.java.available && presets.some((driver) => driver.needsJava) ? (
          <div style={{ marginTop: 6 }}>
            <Banner tone="warn">
              
              {t("未检测到 Java，关系型数据库驱动需要 Java 8 及以上运行环境。可点击右上角「下载 Java」自动安装。")}
            </Banner>
          </div>
        ) : null}
      </Panel>

      <Panel
        title={t("查询与安全")}
        collapsible
        defaultOpen={false}
        actions={
          <Button
            size="sm"
            variant="primary"
            loading={props.saving}
            onClick={() => props.onSave(draft)}
          >
            
            {t("保存")}
          </Button>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-form">
          <div className="dshdb-form-grid">
            <Field label={t("返回行数上限")} hint={t("面板与工具共用的硬上限")}>
              <TextInput
                type="number"
                min={1}
                max={5000}
                value={String(draft.maxRows)}
                onChange={(event) => updateNumber('maxRows', event.target.value, 1, 5000)}
              />
            </Field>
            <Field label={t("查询超时（秒）")}>
              <TextInput
                type="number"
                min={1}
                max={600}
                value={String(draft.queryTimeoutSec)}
                onChange={(event) => updateNumber('queryTimeoutSec', event.target.value, 1, 600)}
              />
            </Field>
            <Field label={t("连接超时（秒）")}>
              <TextInput
                type="number"
                min={1}
                max={120}
                value={String(draft.connectTimeoutSec)}
                onChange={(event) => updateNumber('connectTimeoutSec', event.target.value, 1, 120)}
              />
            </Field>
            <Field label={t("Redis 单次扫描数量")}>
              <TextInput
                type="number"
                min={10}
                max={2000}
                value={String(draft.redisScanCount)}
                onChange={(event) => updateNumber('redisScanCount', event.target.value, 10, 2000)}
              />
            </Field>
            <Field label={t("Maven 镜像")} hint={t("驱动 jar 下载源")}>
              <Select
                options={[
                  { value: 'central', label: 'Maven Central' },
                  { value: 'aliyun', label: t("阿里云镜像") },
                ]}
                value={draft.mavenMirror}
                onValueChange={(value) => update('mavenMirror', value === 'aliyun' ? 'aliyun' : 'central')}
              />
            </Field>
          </div>
          <div className="dshdb-list">
            <Switch
              checked={draft.allowAgentWrites}
              onChange={(checked) => update('allowAgentWrites', checked)}
              label={t("允许 Agent 工具执行写语句（仅非只读连接）")}
            />
            <Switch
              checked={draft.confirmDestructive}
              onChange={(checked) => update('confirmDestructive', checked)}
              label={t("执行破坏性操作前需要二次确认")}
            />
          </div>
        </div>
      </Panel>

      <Panel
        title={t("快捷键")}
        collapsible
        defaultOpen={false}
        actions={
          <div className="dshdb-inline">
            <Button size="sm" variant="ghost" onClick={() => update('keybindings', {})}>
              
              {t("恢复默认")}
            </Button>
            <Button size="sm" variant="primary" loading={props.saving} onClick={() => props.onSave(draft)}>
              
              {t("保存")}
            </Button>
          </div>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          
          {t("点一下组合键框，再按下新的组合键即可（Esc 取消，Delete 恢复这一项的默认）。组合键要带 Ctrl/⌘ 或 Alt，功能键可以单独用；同一区域里不能重复，改完点「保存」。")}
        </div>
        {SHORTCUT_SCOPES.map((scope) => (
          <div key={scope} style={{ marginTop: 8 }}>
            <div className="dshdb-qfilter-label">{SHORTCUT_SCOPE_LABEL[scope]}</div>
            <div className="dshdb-list">
              {SHORTCUTS.filter((def) => def.scope === scope).map((def) => (
                <ShortcutRow
                  key={def.id}
                  def={def}
                  overrides={keybindings}
                  onChange={(binding) => {
                    const next = { ...keybindings }
                    if (binding === null) delete next[def.id]
                    else next[def.id] = binding
                    update('keybindings', next)
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </Panel>

      <Panel
        title={t("数据源")}
        collapsible
        defaultOpen={false}
        actions={
          <Button size="sm" variant="primary" loading={props.saving} onClick={() => props.onSave(draft)}>
            
            {t("保存")}
          </Button>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-list">
          <Switch
            checked={draft.showTableComments === true}
            onChange={(checked) => update('showTableComments', checked)}
            label={t("在数据源树的表名后显示表注释")}
          />
        </div>
        <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          
          {t("默认开启。注释以更淡的颜色跟在表名后面，行宽不够时随表名一起截断。")}
        </div>
      </Panel>

      <Panel
        title={t("数据源工具栏")}
        collapsible
        defaultOpen={false}
        actions={
          <div className="dshdb-inline">
            <Button size="sm" variant="ghost" onClick={() => update('toolbarActions', [])}>
              
              {t("恢复默认")}
            </Button>
            <Button size="sm" variant="primary" loading={props.saving} onClick={() => props.onSave(draft)}>
              
              {t("保存")}
            </Button>
          </div>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          
          {t("数据源工具栏按钮的左右顺序；窗口太窄放不下时，末尾的按钮会收进「⋯」菜单。")}
        </div>
        <div className="dshdb-list">
          {toolbarOrder.map((id, index) => (
            <div className="dshdb-action-row" key={id}>
              <span className="dshdb-action-icon">{toolbarActionIcon(id, 13)}</span>
              <div className="dshdb-driver-main">
                <div className="dshdb-driver-name">{TOOLBAR_ACTION_LABEL[id]}</div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                icon={<ArrowUpIcon size={12} />}
                aria-label={t("上移 {label}", { label: TOOLBAR_ACTION_LABEL[id] })}
                title={t("上移")}
                disabled={index === 0}
                onClick={() => moveToolbarAction(id, -1)}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<ArrowDownIcon size={12} />}
                aria-label={t("下移 {label}", { label: TOOLBAR_ACTION_LABEL[id] })}
                title={t("下移")}
                disabled={index === toolbarOrder.length - 1}
                onClick={() => moveToolbarAction(id, 1)}
              />
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title={t("控制台")}
        collapsible
        defaultOpen={false}
        actions={
          <Button size="sm" variant="primary" loading={props.saving} onClick={() => props.onSave(draft)}>
            
            {t("保存")}
          </Button>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-list">
          <Switch
            checked={draft.consoleAutoComplete !== false}
            onChange={(checked) => update('consoleAutoComplete', checked)}
            label={t("输入字符后自动展开补全列表")}
          />
        </div>
        <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          
          {t("默认开启。关闭后仍可按补全快捷键手动展开表名、列名建议。")}
        </div>
      </Panel>

      <Panel
        title={t("控制台工具栏")}
        collapsible
        defaultOpen={false}
        actions={
          <div className="dshdb-inline">
            <Button size="sm" variant="ghost" onClick={() => update('consoleActions', [])}>
              
              {t("恢复默认")}
            </Button>
            <Button size="sm" variant="primary" loading={props.saving} onClick={() => props.onSave(draft)}>
              
              {t("保存")}
            </Button>
          </div>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          
          {t("控制台工具栏按钮的左右顺序；窗口太窄放不下时，末尾的按钮会收进「⋯」菜单。")}
        </div>
        <div className="dshdb-list">
          {actionOrder.map((id, index) => (
            <div className="dshdb-action-row" key={id}>
              <span className="dshdb-action-icon">{consoleActionIcon(id, 13)}</span>
              <div className="dshdb-driver-main">
                <div className="dshdb-driver-name">{CONSOLE_ACTION_LABEL[id]}</div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                icon={<ArrowUpIcon size={12} />}
                aria-label={t("上移 {label}", { label: CONSOLE_ACTION_LABEL[id] })}
                title={t("上移")}
                disabled={index === 0}
                onClick={() => moveAction(id, -1)}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<ArrowDownIcon size={12} />}
                aria-label={t("下移 {label}", { label: CONSOLE_ACTION_LABEL[id] })}
                title={t("下移")}
                disabled={index === actionOrder.length - 1}
                onClick={() => moveAction(id, 1)}
              />
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title={t("预置驱动")}
        collapsible
        defaultOpen={false}
        actions={
          <Button size="sm" variant="ghost" icon={<RefreshIcon size={12} />} onClick={props.onRefresh}>
            
            {t("重新检测")}
          </Button>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        <div className="dshdb-list">
          {presets.map((driver) => (
            <div className="dshdb-driver-row" key={driver.id}>
              <DatabaseIcon size={15} />
              <div className="dshdb-driver-main">
                <div className="dshdb-driver-name">
                  {driver.name}
                  <Tag>{driver.dialect}</Tag>
                  {driver.allJarsPresent ? <Tag tone="success">{t("已就绪")}</Tag> : <Tag tone="warn">{t("缺少驱动")}</Tag>}
                </div>
                <div className="dshdb-driver-sub" title={driver.jars.map((jar) => jar.coordinates).join(', ')}>
                  {driver.driverClass ?? '—'}
                  {driver.jars.length > 0 ? ` · ${driver.jars.map((jar) => jar.file).join(', ')}` : ''}
                </div>
                {driver.jars.length > 0 ? (
                  <div style={{ marginTop: 3 }}>
                    {driver.jars.map((jar) => (
                      <div className="dshdb-file-row" key={jar.coordinates}>
                        <span className={`dshdb-dot`} data-tone={jar.downloaded ? 'success' : 'warn'} />
                        <span className="dshdb-mono" title={jar.coordinates}>
                          {jar.file}
                        </span>
                        <span className="dshdb-muted">{jar.downloaded ? formatBytes(jar.sizeBytes) : t("未下载")}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              {driver.jars.length > 0 ? (
                <Button
                  size="sm"
                  icon={<DownloadIcon size={12} />}
                  loading={props.downloading === driver.id}
                  disabled={driver.allJarsPresent}
                  onClick={() => props.onDownload(driver.id)}
                >
                  {driver.allJarsPresent ? t("已安装") : t("下载")}
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title={t("自定义驱动")}
        collapsible
        defaultOpen={false}
        actions={
          <Button size="sm" icon={<PlusIcon size={12} />} onClick={props.onAddCustomDriver}>
            
            {t("新增")}
          </Button>
        }
        bodyClassName="dshdb-panel-body-pad"
      >
        {customs.length === 0 ? (
          <div className="dshdb-muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
            
            {t("没有自定义驱动。若数据库不在预置列表中，可填写 Maven 坐标、驱动类与 JDBC URL 模板自行扩展。")}
          </div>
        ) : (
          <div className="dshdb-list">
            {customs.map((driver) => (
              <div className="dshdb-driver-row" key={driver.id}>
                <DatabaseIcon size={15} />
                <div className="dshdb-driver-main">
                  <div className="dshdb-driver-name">
                    {driver.name}
                    <Tag>{driver.dialect}</Tag>
                  </div>
                  <div className="dshdb-driver-sub" title={driver.urlTemplate}>
                    {driver.driverClass} · {driver.urlTemplate}
                  </div>
                  <div className="dshdb-driver-sub">
                    {driver.jars.map((jar) => jar.coordinates).join(' · ') || t("未配置 jar")}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<EditIcon size={12} />}
                  aria-label={t("编辑 {name}", { name: driver.name })}
                  onClick={() => props.onEditCustomDriver(driver)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<TrashIcon size={12} />}
                  aria-label={t("删除 {name}", { name: driver.name })}
                  onClick={() => props.onDeleteCustomDriver(driver)}
                />
              </div>
            ))}
          </div>
        )}
      </Panel>

      {props.downloading !== '' ? (
        <Loading label={t("正在下载驱动依赖…")} />
      ) : null}
    </div>
  )
}

export type { CustomDriverStatus }