import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react'
import { ROUTE_PREFIX } from '../shared/presets'
import { useLocale, t, translateMessage } from './i18n'
import type { ClientConnection, ClientTrashedConnection, DbSettings, DriverStatus } from '../shared/types'
import { api } from './api'
import { downloadText } from './export'
import { useDataSources } from './hooks/useDataSources'
import { setKeybindings, shortcutLabel } from './keymap'
import { setConsoleActionOrder } from './consoleactions'
import { setConsoleAutoComplete } from './consoleprefs'
import {
  setToolbarActionOrder,
  toolbarActionIcon,
  useToolbarActionOrder,
} from './toolbaractions'
import { fitActionCount } from './toolbaroverflow'
import { usePopoverDismiss } from './popover'
import type { ToolbarActionId } from '../shared/toolbaractions'
import { copyText } from './colmenu'
import { MoreIcon } from './icons'
import { ConnectionModal } from './modals/ConnectionModal'
import { DriverModal } from './modals/DriverModal'
import { SettingsModal } from './modals/SettingsModal'
import { TrashModal, type TrashBusy } from './modals/TrashModal'
import { DataView } from './views/DataView'
import { openConsoleTab, openTableTab } from './tab-open'
import { tableSelectSql } from './tablesql'
import {
  Banner,
  Button,
  ConfirmDialog,
  Loading,
  Modal,
  StateDot,
  Toast,
  nextToast,
  type ConfirmRequest,
  type ToastState,
} from './ui'

export interface AppProps {
  useTabInfo?: () => { tab?: { visible?: boolean } } | undefined
  sessionId?: string
}

const noopTabInfo = (): undefined => undefined

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return translateMessage(message)
}

function ToolButton({
  title,
  icon,
  onClick,
  disabled,
  pressed,
  keepFocus,
  children,
}: {
  title: string
  icon: ReactElement
  onClick: () => void
  disabled?: boolean
  /** Marks a two-state button so screen readers announce "pressed". */
  pressed?: boolean
  /** Leave the keyboard focus alone: the button toggles a field it must not blur. */
  keepFocus?: boolean
  children: string
}): ReactElement {
  return (
    <button
      type="button"
      className="dshdb-toolbtn"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      onClick={onClick}
      onMouseDown={
        keepFocus === true
          ? (event) => {
              event.preventDefault()
            }
          : undefined
      }
      disabled={disabled}
    >
      {icon}
      <span>{children}</span>
    </button>
  )
}

export function App(props: AppProps): ReactElement {
  const info = (props.useTabInfo ?? noopTabInfo)()
  const locale = useLocale()
  const hidden = info?.tab?.visible === false

  const [toast, setToast] = useState<ToastState | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [downloading, setDownloading] = useState('')
  const [downloadingJava, setDownloadingJava] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashBusy, setTrashBusy] = useState<TrashBusy | null>(null)
  const [emptyingTrash, setEmptyingTrash] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  // 工具栏的「筛选」按钮只递增这个计数：筛选框本身的状态归 DataView 所有，
  // 在这里再存一份「开着/关着」会和 Ctrl+F 走成两条互相打架的路径。
  const [filterRequest, setFilterRequest] = useState(0)
  // 只给按钮的按下态与提示文案用；筛选框开着还是关着仍由 DataView 决定。
  const [treeFilterOpen, setTreeFilterOpen] = useState(false)
  const filterButtonRef = useRef<HTMLSpanElement | null>(null)
  const [confirm, setConfirm] = useState<{ request: ConfirmRequest; resolve: (ok: boolean) => void } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [connModal, setConnModal] = useState<{ open: boolean; editing: ClientConnection | null }>({
    open: false,
    editing: null,
  })
  const [driverModal, setDriverModal] = useState<{ open: boolean; editing: DriverStatus | null }>({
    open: false,
    editing: null,
  })
  const [ddlModal, setDdlModal] = useState<{
    open: boolean
    title: string
    text: string
    loading: boolean
    source: string
    warnings: string[]
  }>({
    open: false,
    title: '',
    text: '',
    loading: false,
    source: '',
    warnings: [],
  })

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast((previous) => nextToast(previous, text, tone))
  }, [])

  const {
    snapshot,
    loadError,
    selectedId,
    selectConnection,
    selected,
    server,
    servers,
    connectingId,
    connections,
    trash,
    schemas,
    objects,
    expanded,
    loadingSchemas,
    loadingObjects,
    cachedAt,
    descriptions,
    loadingDescriptions,
    detail,
    detailLoading,
    selectedKey,
    selectedSchema,
    redisKeys,
    redisCursor,
    loadingRedisKeys,
    redisDatabases,
    redisDbs,
    visibleSchemas,
    redisDetail,
    redisDetailDb,
    redisDetailLoading,
    refresh,
    connect,
    disconnect,
    reorderConnections,
    refreshSelected,
    toggleConnection,
    toggleFolder,
    toggleSchema,
    loadObjects,
    loadRedisKeys,
    toggleRedisDb,
    toggleKey,
    selectObject,
    selectSchema,
    selectFolder,
    selectRedisDb,
    selectRedisKey,
    toggleSchemaVisible,
    toggleAllSchemasVisible,
    toggleRedisDbVisible,
    toggleAllRedisDbsVisible,
    updateDrivers,
    applySettings,
    setupError,
    dismissSetupError,
    dismissNotice,
  } = useDataSources(notify)

  // 快捷键处理函数在下面的各个组件里，绑定统一在这里发布一次，
  // 免得为了一个 Record 把每一层组件的 props 都改一遍。
  useEffect(() => {
    setKeybindings(snapshot?.settings.keybindings)
  }, [snapshot?.settings.keybindings])

  // 控制台工具栏的顺序存在设置里，和快捷键一样统一发布给控制台标签页。
  useEffect(() => {
    setConsoleActionOrder(snapshot?.settings.consoleActions)
  }, [snapshot?.settings.consoleActions])

  // 控制台「输入时自动展开补全」开关同样从设置发布给控制台标签页。
  useEffect(() => {
    setConsoleAutoComplete(snapshot?.settings.consoleAutoComplete !== false)
  }, [snapshot?.settings.consoleAutoComplete])

  // 数据源工具栏的顺序也存在设置里：本组件既发布它，也按它渲染按钮。
  useEffect(() => {
    setToolbarActionOrder(snapshot?.settings.toolbarActions)
  }, [snapshot?.settings.toolbarActions])

  const toolbarOrder = useToolbarActionOrder()
  const [visibleToolbarActions, setVisibleToolbarActions] = useState(toolbarOrder.length)
  const [toolbarOverflowOpen, setToolbarOverflowOpen] = useState(false)
  const toolbarActionsRef = useRef<HTMLSpanElement | null>(null)
  const toolbarOverflowRef = useRef<HTMLSpanElement | null>(null)
  const ddlRequest = useRef(0)
  // Closing must invalidate an in-flight ddl() request: otherwise a late
  // success reopens the dialog the user just dismissed.
  const closeDdl = useCallback(() => {
    ddlRequest.current += 1
    setDdlModal({ open: false, title: '', text: '', loading: false, source: '', warnings: [] })
  }, [])

  const closeToolbarOverflow = useCallback(() => setToolbarOverflowOpen(false), [])
  usePopoverDismiss(toolbarOverflowOpen, closeToolbarOverflow, toolbarOverflowRef)

  /** 放不下的按钮只隐藏不移除，宽度仍可测量，所以先按完整顺序排版再决定切点。 */
  const measureToolbar = useCallback((): void => {
    const container = toolbarActionsRef.current
    if (container === null) return
    const slots = Array.from(container.querySelectorAll<HTMLElement>('[data-toolbar-action]'))
    if (slots.length === 0) return
    const widths = slots.map((slot) => slot.getBoundingClientRect().width || slot.offsetWidth)
    const overflow = container.querySelector<HTMLElement>('[data-toolbar-overflow]')
    const overflowWidth = overflow === null ? 0 : overflow.getBoundingClientRect().width || overflow.offsetWidth
    // .dshdb-toolbar-top 的按钮间距是 2px，和样式里的 gap 保持一致。
    const next = fitActionCount(widths, container.clientWidth, overflowWidth, 2)
    setVisibleToolbarActions(next)
    if (next === toolbarOrder.length) setToolbarOverflowOpen(false)
  }, [toolbarOrder.length])

  useLayoutEffect(() => {
    measureToolbar()
  })

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const container = toolbarActionsRef.current
    if (container === null) return undefined
    const observer = new ResizeObserver(() => measureToolbar())
    observer.observe(container)
    return () => observer.disconnect()
  }, [measureToolbar])

  const askConfirm = useCallback((message: string, detail?: string): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setConfirm({
        request: { title: t("确认操作"), message, detail, danger: true, confirmLabel: t("继续") },
        resolve,
      })
    })
  }, [])

  const resolveConfirm = (ok: boolean): void => {
    confirm?.resolve(ok)
    setConfirm(null)
  }

  /** 双击表 / DDL 按钮：读取表或视图的建表语句。 */
  async function showDdl(connectionId: string, schema: string, table: string, kind: string): Promise<void> {
    const request = ++ddlRequest.current
    const title = `${schema}.${table} · DDL`
    setDdlModal({ open: true, title, text: '', loading: true, source: '', warnings: [] })
    try {
      const result = await api.ddl(connectionId, schema, table, kind)
      if (ddlRequest.current !== request) return
      setDdlModal({ open: true, title, text: result.ddl, loading: false, source: result.source, warnings: result.warnings })
    } catch (error) {
      if (ddlRequest.current !== request) return
      setDdlModal({ open: false, title: '', text: '', loading: false, source: '', warnings: [] })
      notify(t("读取 DDL 失败：{error}", { error: errorText(error) }), 'error')
    }
  }

  async function copyDdl(): Promise<void> {
    const copied = await copyText(ddlModal.text)
    notify(copied ? t("DDL 已复制") : t("复制失败：这个环境不允许访问剪贴板"), copied ? 'success' : 'error')
  }

  async function saveSettings(next: DbSettings): Promise<void> {
    setSavingSettings(true)
    try {
      const result = await api.updateSettings(next)
      applySettings(result.settings, result.env)
      notify(t("设置已保存"), 'success')
      void refresh()
    } catch (error) {
      notify(t("保存设置失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setSavingSettings(false)
    }
  }

  async function downloadDriver(driverId: string): Promise<void> {
    setDownloading(driverId)
    try {
      const status = await api.downloadDriver(driverId)
      updateDrivers((snapshot?.drivers ?? []).map((driver) => (driver.id === status.id ? status : driver)))
      notify(t("驱动依赖已就绪"), 'success')
    } catch (error) {
      notify(t("下载失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setDownloading('')
    }
  }

  async function downloadJava(): Promise<void> {
    setDownloadingJava(true)
    try {
      const env = await api.downloadJava()
      if (snapshot != null) applySettings(snapshot.settings, env)
      if (env.java.available) notify(t("Java 运行环境已就绪"), 'success')
      else notify(t("Java 已下载，但没有检测到可执行文件"), 'error')
    } catch (error) {
      notify(t("下载 Java 失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setDownloadingJava(false)
    }
  }

  async function deleteCustomDriver(driver: DriverStatus): Promise<void> {
    const ok = await askConfirm(t("删除自定义驱动「{name}」？使用它的连接将无法连接。", { name: driver.name }))
    if (!ok) return
    try {
      const result = await api.deleteCustomDriver(driver.id)
      updateDrivers(result.drivers)
      notify(t("自定义驱动已删除"), 'success')
    } catch (error) {
      notify(t("删除失败：{error}", { error: errorText(error) }), 'error')
    }
  }

  async function deleteConnection(connection: ClientConnection): Promise<void> {
    const ok = await askConfirm(t("删除连接「{name}」？它会先移到回收站，可随时恢复。", { name: connection.name }))
    if (!ok) return
    setDeleting(true)
    try {
      await api.deleteConnection(connection.id)
      setConnModal({ open: false, editing: null })
      notify(t("连接已移入回收站"), 'success')
      await refresh()
    } catch (error) {
      notify(t("删除失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setDeleting(false)
    }
  }

  async function restoreConnection(item: ClientTrashedConnection): Promise<void> {
    setTrashBusy({ id: item.id, action: 'restore' })
    try {
      await api.restoreConnection(item.id)
      notify(t("连接「{name}」已恢复", { name: item.name }), 'success')
      await refresh()
    } catch (error) {
      notify(t("恢复失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setTrashBusy(null)
    }
  }

  async function purgeConnection(item: ClientTrashedConnection): Promise<void> {
    const ok = await askConfirm(t("彻底删除连接「{name}」？保存的密码与结构缓存也会删除，且无法恢复。", { name: item.name }))
    if (!ok) return
    setTrashBusy({ id: item.id, action: 'purge' })
    try {
      await api.purgeConnection(item.id)
      notify(t("连接已彻底删除"), 'success')
      await refresh()
    } catch (error) {
      notify(t("删除失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setTrashBusy(null)
    }
  }

  async function emptyTrash(): Promise<void> {
    const ok = await askConfirm(t("清空回收站中的 {n} 个连接？保存的密码与结构缓存也会删除，且无法恢复。", { n: String(trash.length) }))
    if (!ok) return
    setEmptyingTrash(true)
    try {
      const result = await api.emptyTrash()
      notify(t("已清空回收站（{n} 个连接）", { n: String(result.purged) }), 'success')
      await refresh()
    } catch (error) {
      notify(t("清空回收站失败：{error}", { error: errorText(error) }), 'error')
    } finally {
      setEmptyingTrash(false)
    }
  }

  const toolbarActions: {
    id: ToolbarActionId
    label: string
    title: string
    disabled?: boolean
    /** 两态按钮用它告诉辅助技术当前是开还是关。 */
    pressed?: boolean
    /** 按下时不要把焦点从它要操作的那个输入框上抢走。 */
    keepFocus?: boolean
    onClick: () => void
  }[] = [
    {
      id: 'add',
      label: t("新增"),
      title: t("新增数据源"),
      onClick: () => setConnModal({ open: true, editing: null }),
    },
    {
      id: 'edit',
      label: t("编辑"),
      title: t("编辑选中的数据源"),
      disabled: !selected || deleting,
      onClick: () => {
        if (selected) setConnModal({ open: true, editing: selected })
      },
    },
    {
      id: 'refresh',
      label: t("刷新"),
      title: t("刷新选中的数据源"),
      disabled: connectingId !== '' || refreshing,
      onClick: () => {
        if (refreshing) return
        setRefreshing(true)
        void refreshSelected().finally(() => setRefreshing(false))
      },
    },
    {
      id: 'delete',
      label: t("删除"),
      title: t("删除选中的数据源"),
      disabled: !selected || deleting,
      onClick: () => {
        if (selected) void deleteConnection(selected)
      },
    },
    {
      id: 'filter',
      label: t("筛选"),
      // 打开后按钮变成「关闭筛选框」：再点一次就是收起，不用自己猜。
      title: treeFilterOpen
        ? t("关闭筛选框")
        : t("{p1}（{p2}）", { p1: selected?.dialect === 'redis' ? t("筛选键") : t("筛选库表"), p2: shortcutLabel('tree.filter') }),
      disabled: connections.length === 0,
      pressed: treeFilterOpen,
      keepFocus: true,
      onClick: () => setFilterRequest((count) => count + 1),
    },
    {
      id: 'console',
      label: t("控制台"),
      title: selectedSchema === '' ? t("查询控制台") : t("查询控制台（{selectedSchema}）", { selectedSchema }),
      onClick: () =>
        openConsoleTab({ connectionId: selected?.id, ...(selectedSchema === '' ? {} : { schema: selectedSchema }) }),
    },
    {
      id: 'trash',
      label: t("回收站"),
      title: trash.length > 0 ? t("回收站（{n}）", { n: String(trash.length) }) : t("回收站"),
      onClick: () => setTrashOpen(true),
    },
    {
      id: 'settings',
      label: t("设置"),
      title: t("设置"),
      onClick: () => setSettingsOpen(true),
    },
  ]
  const toolbarActionById = new Map(toolbarActions.map((action) => [action.id, action]))
  const orderedToolbarActions = toolbarOrder.flatMap((id) => {
    const action = toolbarActionById.get(id)
    return action === undefined ? [] : [action]
  })
  const visibleToolbarCount = Math.min(visibleToolbarActions, orderedToolbarActions.length)
  const hiddenToolbarActions = orderedToolbarActions.slice(visibleToolbarCount)

  // Show the background walk only for the data source being looked at; other
  // connections keep caching quietly without stealing the status bar.
  const prefetchEntry = (snapshot?.prefetch ?? []).find((entry) => entry.connectionId === selectedId)

  const rootStyle: CSSProperties = {
    display: hidden ? 'none' : 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
  }

  // The tree hands these callbacks to memoized object rows, so they must keep
  // one identity across renders. `useDataSources` already stabilizes the hook
  // side; these wrappers only adapt its promise-returning API for the view.
  const openAddConnection = useCallback((): void => setConnModal({ open: true, editing: null }), [])
  const connectTree = useCallback((id: string): void => void connect(id), [connect])
  const refreshTree = useCallback((): void => void refreshSelected(), [refreshSelected])
  const toggleTreeSchema = useCallback(
    (connectionId: string, schema: string): void => void toggleSchema(connectionId, schema),
    [toggleSchema],
  )
  const loadTreeObjects = useCallback(
    (connectionId: string, schema: string): void => void loadObjects(connectionId, schema),
    [loadObjects],
  )
  const selectTreeObject = useCallback(
    (...args: Parameters<typeof selectObject>): void => void selectObject(...args),
    [selectObject],
  )
  const selectTreeRedisKey = useCallback(
    (...args: Parameters<typeof selectRedisKey>): void => void selectRedisKey(...args),
    [selectRedisKey],
  )
  const loadTreeRedisKeys = useCallback(
    (...args: Parameters<typeof loadRedisKeys>): void => void loadRedisKeys(...args),
    [loadRedisKeys],
  )
  const showDdlTree = useCallback(
    (...args: Parameters<typeof showDdl>): void => void showDdl(...args),
    [showDdl],
  )
  const readDdlTree = useCallback(
    async (
      connectionId: string,
      schema: string,
      table: string,
      kind: Parameters<typeof showDdl>[3],
    ): Promise<string | null> => {
      try {
        return (await api.ddl(connectionId, schema, table, kind)).ddl
      } catch {
        return null
      }
    },
    [],
  )
  const downloadTreeScript = useCallback(
    (filename: string, text: string): void => {
      downloadText(filename, 'application/sql', text)
      notify(t("已导出 {filename}", { filename }), 'success')
    },
    [notify],
  )
  const openTableFromTree = useCallback(
    (connectionId: string, schema: string, object: { name: string; kind: string }): void => {
      selectConnection(connectionId)
      openTableTab({ connectionId, schema, table: object.name, kind: object.kind === 'view' ? 'view' : 'table' })
    },
    [selectConnection],
  )
  const openConsoleTabFromTree = useCallback(
    (connectionId: string): void => {
      selectConnection(connectionId)
      openConsoleTab({ connectionId })
    },
    [selectConnection],
  )
  const openConsoleFromTree = useCallback(
    (connectionId: string, schema: string, table: string): void => {
      const connection = connections.find((item) => item.id === connectionId)
      if (connection === undefined) return
      selectConnection(connectionId)
      openConsoleTab({ connectionId, sql: tableSelectSql(connection.dialect, schema, table, '', '', 500) })
    },
    [connections, selectConnection],
  )

  return (
    <div key={locale} className="dshdb-root" style={rootStyle} data-plugin-route={ROUTE_PREFIX}>
      {/* IDEA 风格工具窗口：工具栏左对齐，下面是数据源列表 */}
      <div className="dshdb-toolbar dshdb-toolbar-top" role="toolbar" aria-label={t("数据库工具栏")}>
        <span className="dshdb-toolbar-actions" ref={toolbarActionsRef}>
          {orderedToolbarActions.map((action, index) => (
            <span
              key={action.id}
              className={'dshdb-toolbar-slot' + (index >= visibleToolbarCount ? ' dshdb-toolbar-slot-hidden' : '')}
              data-toolbar-action={action.id}
              ref={action.id === 'filter' ? filterButtonRef : undefined}
            >
              <ToolButton
                title={action.title}
                icon={toolbarActionIcon(action.id)}
                onClick={action.onClick}
                disabled={action.disabled}
                pressed={action.pressed}
                keepFocus={action.keepFocus}
              >
                {action.label}
              </ToolButton>
            </span>
          ))}
          <span
            className={
              'dshdb-menu-wrap dshdb-toolbar-slot dshdb-toolbar-more' +
              (hiddenToolbarActions.length === 0 ? ' dshdb-toolbar-slot-hidden' : '')
            }
            data-toolbar-overflow="true"
            ref={toolbarOverflowRef}
          >
            <button
              type="button"
              className="dshdb-toolbtn"
              aria-label={t("更多操作")}
              title={t("更多操作")}
              aria-expanded={toolbarOverflowOpen}
              onClick={() => setToolbarOverflowOpen((open) => !open)}
            >
              <MoreIcon size={14} />
            </button>
            {toolbarOverflowOpen && hiddenToolbarActions.length > 0 ? (
              <span className="dshdb-menu" role="menu">
                {hiddenToolbarActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    role="menuitem"
                    disabled={action.disabled === true}
                    onClick={() => {
                      setToolbarOverflowOpen(false)
                      action.onClick()
                    }}
                  >
                    <span className="dshdb-menu-icon">{toolbarActionIcon(action.id, 13)}</span>
                    {action.label}
                  </button>
                ))}
              </span>
            ) : null}
          </span>
        </span>
      </div>

      <main className="dshdb-main">
        {loadError ? (
          <div className="dshdb-scroll">
            <Banner
              tone="error"
              actions={
                <Button
                  size="sm"
                  variant="ghost"
                  title={t("复制错误信息")}
                  onClick={() => void copyText(t("加载插件状态失败：") + loadError)}
                >
                  
                  {t("复制")}
                </Button>
              }
            >
              
              {t("加载插件状态失败：")}{loadError}
            </Banner>
          </div>
        ) : null}

        {!snapshot && !loadError ? (
          <div className="dshdb-empty">
            <Loading size={18} label={t("正在加载数据源…")} />
          </div>
        ) : null}

        {snapshot ? (
          <div className="dshdb-view" style={{ padding: '8px 10px 12px', minHeight: 0 }}>
            {(snapshot.notices ?? []).length === 0 ? null : (
              <div className="dshdb-notices">
                {(snapshot.notices ?? []).map((notice) => (
                  <Banner
                    key={notice.id}
                    tone={notice.level}
                    onClose={() => dismissNotice(notice.id)}
                    actions={
                      notice.settingsAction === true ? (
                        <Button size="sm" onClick={() => setSettingsOpen(true)}>
                          
                          {t("去设置")}
                        </Button>
                      ) : undefined
                    }
                  >
                    <strong>{notice.title}</strong>
                    {notice.body === '' ? null : ` ${notice.body}`}
                  </Banner>
                ))}
              </div>
            )}
            {setupError ? (
              <Banner
                tone="error"
                onClose={dismissSetupError}
                actions={
                  <Button size="sm" variant="primary" onClick={() => setSettingsOpen(true)}>
                    
                    {t("去设置")}
                  </Button>
                }
              >
                {setupError.message}
              </Banner>
            ) : null}
            {setupError === null && !snapshot.env.java.available && snapshot.drivers.some((driver) => driver.needsJava) ? (
              <Banner
                tone="warn"
                actions={
                  <Button size="sm" onClick={() => setSettingsOpen(true)}>
                    
                    {t("去设置")}
                  </Button>
                }
              >
                
                {t("未检测到 Java，关系型数据库暂时无法连接。可在「运行环境」里下载 Java 或填写已有的 java 路径。")}
              </Banner>
            ) : null}
            {setupError === null && !snapshot.env.bridgeBuilt ? (
              <Banner
                tone="warn"
                actions={
                  <Button size="sm" onClick={() => setSettingsOpen(true)}>
                    
                    {t("去设置")}
                  </Button>
                }
              >
                
                {t("JDBC 桥接器缺失，SQL 连接将不可用。可在插件目录运行 npm run build:bridge。")}
              </Banner>
            ) : null}
            <DataView
              connections={connections}
              selectedId={selectedId}
              servers={servers}
              connectingId={connectingId}
              schemas={schemas}
              objects={objects}
              expanded={expanded}
              loadingSchemas={loadingSchemas}
              loadingObjects={loadingObjects}
              showTableComments={snapshot?.settings.showTableComments === true}
              cachedAt={cachedAt}
              descriptions={descriptions}
              loadingDescriptions={loadingDescriptions}
              detail={detail}
              detailLoading={detailLoading}
              selectedKey={selectedKey}
              redisKeys={redisKeys}
              redisCursor={redisCursor}
              loadingRedisKeys={loadingRedisKeys}
              redisDatabases={redisDatabases}
              redisDbs={redisDbs}
              visibleSchemas={visibleSchemas}
              redisDetail={redisDetail}
              redisDetailDb={redisDetailDb}
              redisDetailLoading={redisDetailLoading}
              filterRequest={filterRequest}
              filterTrigger={filterButtonRef}
              onFilterOpenChange={setTreeFilterOpen}
              onAddConnection={openAddConnection}
              onSelectConnection={selectConnection}
              onToggleConnection={toggleConnection}
              onReorderConnections={reorderConnections}
              onConnect={connectTree}
              onRefresh={refreshTree}
              onToggleSchema={toggleTreeSchema}
              onLoadObjects={loadTreeObjects}
              onToggleFolder={toggleFolder}
              onToggleKey={toggleKey}
              onSelectObject={selectTreeObject}
              onSelectSchema={selectSchema}
              onSelectFolder={selectFolder}
              onSelectRedisDb={selectRedisDb}
              onSelectRedisKey={selectTreeRedisKey}
              onToggleRedisDb={toggleRedisDb}
              onLoadRedisKeys={loadTreeRedisKeys}
              onToggleSchemaVisible={toggleSchemaVisible}
              onToggleAllSchemasVisible={toggleAllSchemasVisible}
              onToggleRedisDbVisible={toggleRedisDbVisible}
              onToggleAllRedisDbsVisible={toggleAllRedisDbsVisible}
              onShowDdl={showDdlTree}
              onReadDdl={readDdlTree}
              onDownloadScript={downloadTreeScript}
              onOpenTable={openTableFromTree}
              onOpenConsoleTab={openConsoleTabFromTree}
              onOpenConsole={openConsoleFromTree}
            />
          </div>
        ) : null}
      </main>

      <footer className="dshdb-statusbar">
        {selected ? (
          <>
            <StateDot tone={server ? 'success' : connectingId === selectedId ? 'warn' : 'idle'} />
            <span title={selected.name}>{selected.name}</span>
            <span>·</span>
            <span className="dshdb-mono dshdb-muted" title={t("连接 ID：{id}", { id: selected.id })}>
              {selected.id}
            </span>
            <span>·</span>
            <span className="dshdb-mono">
              {selected.host}:{selected.port}
            </span>
            {selected.dialect === 'redis' ? (
              <span className="dshdb-mono">/db{selected.redisDb}</span>
            ) : selected.database ? (
              <span className="dshdb-mono">/{selected.database}</span>
            ) : null}
            {server ? (
              <Button size="sm" variant="ghost" onClick={() => void disconnect(selected.id)}>
                
                {t("断开")}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                loading={connectingId === selected.id}
                onClick={() => void connect(selected.id)}
              >
                
                {t("连接")}
              </Button>
            )}
          </>
        ) : (
          <span>{t("尚未选择数据源")}</span>
        )}
        <span className="dshdb-statusbar-spacer" />
        {prefetchEntry !== undefined ? (
          <span
            className="dshdb-statusbar-prefetch"
            title={t("后台正在缓存 {name} 的表结构描述", { name: selected?.name ?? t("该数据源") })}
          >
            <Loading
              bare
              size={11}
              label={
                prefetchEntry.total > 0
                  ? t("缓存结构 {done}/{total}", { done: prefetchEntry.done.toLocaleString(), total: prefetchEntry.total.toLocaleString() })
                  : t("正在缓存结构…")
              }
            />
          </span>
        ) : null}
        {snapshot ? (
          <span title={snapshot.env.configPath}>
            Java{' '}
            {snapshot.env.java.available ? (
              snapshot.env.java.version ?? t("可用")
            ) : (
              <button
                type="button"
                className="dshdb-link"
                title={t("打开设置 → 运行环境")}
                onClick={() => setSettingsOpen(true)}
              >
                
                {t("未找到 · 去设置")}
              </button>
            )}{' '}
            · v{snapshot.env.pluginVersion}
          </span>
        ) : null}
      </footer>

      <TrashModal
        open={trashOpen}
        items={trash}
        busy={trashBusy}
        emptying={emptyingTrash}
        onClose={() => setTrashOpen(false)}
        onRestore={(item) => void restoreConnection(item)}
        onPurge={(item) => void purgeConnection(item)}
        onEmpty={() => void emptyTrash()}
      />
      <ConnectionModal
        open={connModal.open}
        editing={connModal.editing}
        drivers={snapshot?.drivers ?? []}
        onClose={() => setConnModal({ open: false, editing: null })}
        onSaved={() => void refresh()}
        onDelete={(connection) => void deleteConnection(connection)}
        notify={notify}
      />
      <DriverModal
        open={driverModal.open}
        editing={driverModal.editing}
        onClose={() => setDriverModal({ open: false, editing: null })}
        onSaved={updateDrivers}
        notify={notify}
      />
      {snapshot ? (
        <SettingsModal
          open={settingsOpen}
          settings={snapshot.settings}
          env={snapshot.env}
          drivers={snapshot.drivers}
          saving={savingSettings}
          downloading={downloading}
          downloadingJava={downloadingJava}
          onClose={() => setSettingsOpen(false)}
          onSave={(next) => void saveSettings(next)}
          onRefresh={() => void refresh()}
          onDownload={(driverId) => void downloadDriver(driverId)}
          onDownloadJava={() => void downloadJava()}
          onAddCustomDriver={() => setDriverModal({ open: true, editing: null })}
          onEditCustomDriver={(driver) => setDriverModal({ open: true, editing: driver })}
          onDeleteCustomDriver={(driver) => void deleteCustomDriver(driver)}
        />
      ) : null}
      <Modal
        open={ddlModal.open}
        title={ddlModal.title}
        width={760}
        onClose={closeDdl}
        footer={
          <>
            <span className="dshdb-muted">
              {ddlModal.source === 'generated' ? t("按结构重建的 DDL") : ddlModal.source === 'server' ? t("服务器返回的 DDL") : ''}
            </span>
            <span className="dshdb-toolbar-spacer" />
            <Button size="sm" onClick={() => void copyDdl()} disabled={ddlModal.text === ''}>
              
              {t("复制")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={closeDdl}
            >
              
              {t("关闭")}
            </Button>
          </>
        }
      >
        {ddlModal.loading ? (
          <div className="dshdb-empty">
            <Loading size={16} label={t("正在读取 DDL…")} />
          </div>
        ) : (
          <>
            {ddlModal.warnings.length > 0 ? (
              <Banner tone="warn">{ddlModal.warnings.join(t("；"))}</Banner>
            ) : null}
            <pre className="dshdb-ddl">{ddlModal.text}</pre>
          </>
        )}
      </Modal>
      <ConfirmDialog request={confirm?.request ?? null} onConfirm={() => resolveConfirm(true)} onCancel={() => resolveConfirm(false)} />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}