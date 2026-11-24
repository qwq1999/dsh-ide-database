import { t, translateMessage, useLocale } from './i18n'
/**
 * One table's data in its own right Sidebar tab, IDEA style: a WHERE box, an
 * ORDER BY box, a result grid, and a pager under it.
 *
 * Double-clicking a table in the data tree opens this page with the table's
 * coordinates as navigation parameters. The first read opens the connection when
 * it is closed; a restored tab carries no parameters, so it reports that the
 * table has to be opened again instead of guessing.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import type { CellValue, ClientConnection, ColumnInfo, QueryResult, Row } from '../shared/types'
import { ApiError, api } from './api'
import { DataGrid, type CellMenuTarget } from './DataGrid'
import { MenuGroupList, type MenuGroupSpec } from './menugroups'
import { formatCell, formatCount, formatMs } from './format'
import { CopyIcon, DownloadIcon, FilterIcon, PlayIcon, RefreshIcon, TableIcon, TerminalIcon } from './icons'
import { downloadText, exportFilename, renderExport, toCsv, toJson, toMarkdown, toTsv, type ExportFormat } from './export'
import { openConsoleTab, readTableTabParams, type TableTabParams } from './tab-open'
import { columnValues, commaValues, copyText, type ColumnMenuItem } from './colmenu'
import { cellCopyText, rowToTsv } from './cellmenu'
import { columnSignature, identityOrder, moveColumn, orderColumns, orderRows } from './columnOrder'
import { hasHidden, hideColumns, onlyColumn, pruneHidden, readHidden, toggleHidden, writeHidden } from './columnhide'
import { migrateWidths, moveWidthsForColumns } from './columnWidths'
import { collectRows } from './pagedrows'
import { nextOrderBy, parseOrderBy, quoteSortColumn, stripOrderBy } from './sorting'
import { cellWhere, columnFilter, columnNames, composeWhere, groupCountSql, inListOf, insertStatement, insertStatements, isBinaryCell, isBinaryType, orderByForPaging, pageClause, qualifiedName, selectColumnsSql, stripWhere, tableSelectSql, withColumnFilter, type ColumnFilter, type ColumnFilters } from './tablesql'
import { usePopoverDismiss } from './popover'
import { shortcutHit, shortcutLabel } from './keymap'
import { Banner, Button, EmptyState, Loading, Spinner, Tag } from './ui'
import { CellValueModal } from './CellValueModal'
import { DdlModal } from './DdlModal'
import { cellValueView, expandTruncatedRows, type CellValueView } from './cellvalue'
import { tableDumpText } from './tabledump'

/** What the tab body receives: the framework's tab reader. */
export interface TableTabProps {
  useTabInfo?: () => { tab?: { navigation?: { params?: unknown } } } | undefined
}

interface Failure {
  message: string
  detail?: string
}

import { TABLE_PAGE_KEY, readPageSize, writePageSize } from './pagesize'
import { readAllowedNumber, readFlag, readText, writeFlag, writeNumber, writeText } from './prefs'

const PAGE_SIZES = [100, 200, 500, 1000, 2000, 5000]
const AUTO_REFRESH_KEY = 'dsh-ide-database.auto-refresh.v1'
const FILTERS_OPEN_KEY = 'dsh-ide-database.table.filters-open.v1'
const ORDER_KEY = 'dsh-ide-database.table-order.v1'
const AUTO_REFRESH_OPTIONS = [0, 5000, 10000, 30000] as const

const noTabInfo = (): undefined => undefined

/**
 * Move a preference saved before table view keys included the connection.
 * Mixing `public.users` from two data sources used to hide the same columns in
 * both; the old key is migrated once and then removed so clearing the new
 * preference cannot bring it back.
 */
function readMigratedText(primary: string, legacy: string): string {
  try {
    if (window.localStorage.getItem(primary) !== null) return readText(primary)
  } catch {
    // Storage disabled: behave like a fresh table.
  }
  const previous = readText(legacy)
  if (previous !== '') {
    writeText(primary, previous)
    writeText(legacy, '')
  }
  return previous
}

function readMigratedHidden(primary: string, legacy: string): string[] | null {
  if (hasHidden(primary)) return readHidden(primary)
  const previous = readHidden(legacy)
  if (previous !== null) {
    writeHidden(primary, previous)
    writeHidden(legacy, null)
  }
  return previous
}


function failureText(error: unknown): Failure {
  if (error instanceof ApiError) return { message: translateMessage(error.message), ...(error.detail ? { detail: translateMessage(error.detail) } : {}) }
  return { message: translateMessage(error instanceof Error ? error.message : String(error)) }
}

/** What a failed reload or query copies out, matching what the banner shows. */
function failureMessage(error: Failure): string {
  return error.detail === undefined ? error.message : error.message + '\n' + error.detail
}

/**
 * A column filter: `like` is the text typed into the filter row, `eq` is an
 * exact value picked from a cell, `isnull` comes from clicking a NULL cell.
 */
async function runSql(id: string, sql: string, maxRows: number): Promise<QueryResult> {
  try {
    return await api.query({ id, sql, maxRows })
  } catch (error) {
    // A tab opened from a cold app has no bridge connection yet; open it once.
    if (error instanceof ApiError && error.code === 'not-connected') {
      await api.connect(id)
      return await api.query({ id, sql, maxRows })
    }
    throw error
  }
}

function PagerButton({
  label,
  title,
  onClick,
  disabled,
}: {
  label: string
  title: string
  onClick: () => void
  disabled: boolean
}): ReactElement {
  return (
    <button type="button" className="dshdb-pager-btn" title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      {label}
    </button>
  )
}

function TableGrid({ params }: { params: TableTabParams }): ReactElement {
  const [connection, setConnection] = useState<ClientConnection | null>(null)
  const [columns, setColumns] = useState<ColumnInfo[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState<number | undefined>(undefined)
  /** Counting is optional (permissions, timeouts); say so instead of a bare empty total. */
  const [countUnknown, setCountUnknown] = useState(false)
  const [elapsed, setElapsed] = useState<number | undefined>(undefined)
  const [sqlText, setSqlText] = useState('')
  const [loading, setLoading] = useState(false)
  /** Auto-refresh period in ms; 0 means off. */
  const [autoMs, setAutoMs] = useState(() => readAllowedNumber(AUTO_REFRESH_KEY, AUTO_REFRESH_OPTIONS, 0))
  const [error, setError] = useState<Failure | null>(null)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(() => readPageSize(TABLE_PAGE_KEY, PAGE_SIZES, 500))
  const [pageDraft, setPageDraft] = useState('1')
  const [whereText, setWhereText] = useState('')
  /** Two table tabs open at once must not share one datalist id. */
  const columnsListId = `dshdb-columns-${encodeURIComponent(
    JSON.stringify([params.connectionId, params.schema, params.table]),
  )}`
  /** Sort order survives closing the tab, the same way column widths do. */
  const tableScope = `${params.connectionId}:${params.schema}.${params.table}`
  // A dot in either name makes the old `connection:schema.table` key ambiguous:
  // (`a`, `b.c`) and (`a.b`, `c`) would share it. Keep the old key for ordinary
  // names so existing preferences still apply, and append the exact pair only
  // when the dotted key could collide. Those old ambiguous keys are not
  // migrated because they cannot be attributed to one table.
  const dottedTableName = params.schema.includes('.') || params.table.includes('.')
  const preferenceScope = dottedTableName
    ? `${tableScope}#${encodeURIComponent(JSON.stringify([params.schema, params.table]))}`
    : tableScope
  const legacyTableScope = `${params.schema}.${params.table}`
  const orderStorageKey = `${ORDER_KEY}:${preferenceScope}`
  const gridStorageKey = `table:${preferenceScope}`
  const legacyGridStorageKey = `table:${legacyTableScope}`
  const [orderText, setOrderText] = useState(() =>
    dottedTableName ? readText(orderStorageKey) : readMigratedText(orderStorageKey, `${ORDER_KEY}:${legacyTableScope}`),
  )
  const [filters, setFilters] = useState<ColumnFilters>({})
  const [filtersOpen, setFiltersOpen] = useState(() => readFlag(FILTERS_OPEN_KEY, false))
  const [order, setOrder] = useState<number[] | null>(null)
  // The ordering saved with the tab is only applied after the first page tells us
  // which columns exist; a column that was dropped or renamed is simply dropped.
  useEffect(() => {
    if (columns.length === 0 || storedOrderApplied.current) return
    storedOrderApplied.current = true
    const remembered = readText(orderStorageKey)
    if (remembered === '') return
    const parsed = parseOrderBy(stripOrderBy(remembered))
    if (parsed === undefined) return
    if (!columns.some((column) => column.name === parsed.column)) {
      writeText(orderStorageKey, '')
      return
    }
    setOrderText(remembered)
    applyRef.current({ orderBy: remembered, page: 0, recount: false })
  }, [columns, orderStorageKey])
  const hiddenStorageKey = `table:${preferenceScope}`
  const [hiddenColumns, setHiddenColumns] = useState<string[] | null>(() =>
    dottedTableName ? readHidden(hiddenStorageKey) : readMigratedHidden(hiddenStorageKey, `table:${legacyTableScope}`),
  )
  const [cellView, setCellView] = useState<CellValueView | null>(null)
  const objectKind = params.kind === 'view' ? 'view' : 'table'
  const [ddl, setDdl] = useState<{ title: string; text: string; warnings: string[] } | null>(null)
  const [ddlBusy, setDdlBusy] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const exportingRef = useRef(false)
  const [exportNote, setExportNote] = useState('')
  /** Checked rows of the current page (indices into shownRows). */
  const [selectedRows, setSelectedRows] = useState<Set<number>>(() => new Set())
  const selectionAnchor = useRef<number | null>(null)
  /** Copy and export notes clear themselves so the footer does not stale. */
  useEffect(() => {
    if (exportNote === '') return undefined
    const timer = setTimeout(() => setExportNote(''), 2500)
    return () => clearTimeout(timer)
  }, [exportNote])
  /** Copies from the export menu and reports it in the bar, like the toolbar copies do. */
  const noteCopied = useCallback(
    (label: string) =>
      (ok: boolean): void => {
        setExportNote(ok ? t("{p1} 已复制", { p1: label }) : t("复制失败：这个环境不允许访问剪贴板"))
      },
    [],
  )
  const exportCancelled = useRef(false)
  // Leaving the tab should stop walking pages, otherwise the server keeps answering a tab nobody sees.
  useEffect(() => {
    return () => {
      exportCancelled.current = true
    }
  }, [])


  const exportAnchor = useRef<HTMLSpanElement>(null)
  const closeExport = useCallback(() => setExportOpen(false), [])
  usePopoverDismiss(exportOpen, closeExport, exportAnchor)
  const applyRef = useRef<
    (next: { page?: number; size?: number; where?: string; orderBy?: string; recount?: boolean }, override?: ColumnFilters) => void
  >(() => undefined)
  const whereRef = useRef<HTMLInputElement | null>(null)
  /** Latest load wins: an older page must not overwrite a newer one. */
  const loadToken = useRef(0)
  /** Remembers what the last load asked for so the error banner can retry it. */
  const lastLoad = useRef<{
    found: ClientConnection
    target: { page: number; size: number; where: string; orderBy: string; recount: boolean }
  } | null>(null)
  const storedOrderApplied = useRef(false)
  const filterRowRef = useRef<HTMLTableRowElement | null>(null)

  // Column drag order is display-only; reset it only when the result set changes
  // shape. Re-running the same query stores a fresh columns array but the names
  // (the signature) are unchanged, so the user's order must survive a refresh,
  // page change, filter or auto-refresh — same split as ConsoleTab.
  const signature = columnSignature(columns)
  useEffect(() => {
    setOrder(null)
  }, [signature])
  useEffect(() => {
    // Keep the remembered hidden set while the first page is still loading;
    // pruning against an empty column list would forget it before it is useful.
    if (columns.length > 0) setHiddenColumns((current) => pruneHidden(current, columns))
  }, [signature, columns])
  useEffect(() => {
    writeHidden(hiddenStorageKey, hiddenColumns)
  }, [hiddenColumns, hiddenStorageKey])
  const displayColumns = useMemo(() => orderColumns(columns, order), [columns, order])
  const displayRows = useMemo(() => orderRows(rows, order), [rows, order])
  // Hiding only narrows what the grid renders; positions map back for drag order.
  const hiddenView = useMemo(() => hideColumns(displayColumns, displayRows, hiddenColumns), [displayColumns, displayRows, hiddenColumns])
  const shownColumns = hiddenView.columns
  const shownRows = hiddenView.rows
  const hiddenCount = displayColumns.length - shownColumns.length
  // Widths are indexed by the columns the grid actually paints, so use the
  // visible count both for migration and for the DataGrid storage key.
  const widthStorageKey = useMemo(
    () =>
      dottedTableName
        ? gridStorageKey
        : migrateWidths(gridStorageKey, legacyGridStorageKey, shownColumns.length),
    [dottedTableName, gridStorageKey, legacyGridStorageKey, shownColumns.length],
  )

  // Reordering while a column is hidden is handled by the page, not the grid:
  // the grid only knows the visible columns, so it cannot move the saved
  // width list for the hidden ones.
  const previousFullColumns = useRef(displayColumns)
  useEffect(() => {
    const previous = previousFullColumns.current
    previousFullColumns.current = displayColumns
    if (shownColumns.length < displayColumns.length) {
      moveWidthsForColumns(previous, displayColumns, widthStorageKey)
    }
  }, [displayColumns, shownColumns.length, widthStorageKey])

  // A reload, page change or filter shows different rows; old checkboxes would point nowhere.
  useEffect(() => {
    setSelectedRows(new Set())
    selectionAnchor.current = null
  }, [rows, page])

  const load = useCallback(
    async (found: ClientConnection, target: { page: number; size: number; where: string; orderBy: string; recount: boolean }): Promise<void> => {
      const token = ++loadToken.current
      lastLoad.current = { found, target }
      setLoading(true)
      setError(null)
      try {
        const dialect = found.dialect
        const from = qualifiedName(dialect, params.schema, params.table)
        const where = stripWhere(target.where)
        const orderBy = stripOrderBy(target.orderBy)
        const whereSql = where === '' ? '' : ` WHERE ${where}`
        const orderSql = orderByForPaging(dialect, orderBy)
        const offset = target.page * target.size
        const pageSql = `SELECT * FROM ${from}${whereSql}${orderSql} ${pageClause(dialect, target.size, offset)}`
        // The total is only a pager label, so it runs alongside the page instead of after it.
        const countPromise = target.recount
          ? runSql(params.connectionId, `SELECT COUNT(*) FROM ${from}${whereSql}`, 1).then(
              (counted) => {
                const first = counted.rows[0]?.[0]
                const value = typeof first === 'number' ? first : Number(first)
                return Number.isFinite(value) ? value : undefined
              },
              () => undefined,
            )
          : undefined
        const result = await runSql(params.connectionId, pageSql, target.size)
        if (token !== loadToken.current) return
        setColumns(result.columns)
        setRows(result.rows)
        setElapsed(result.elapsedMs)
        setSqlText(result.sql === '' ? pageSql : result.sql)
        setPage(target.page)
        if (countPromise !== undefined) {
          // Already running alongside the page query; a failed count just hides the total.
          const counted = await countPromise
          if (token === loadToken.current) {
            setTotal(counted)
            setCountUnknown(counted === undefined)
          }
        }
      } catch (caught) {
        if (token !== loadToken.current) return
        setError(failureText(caught))
      } finally {
        if (token === loadToken.current) setLoading(false)
      }
    },
    [params.connectionId, params.schema, params.table],
  )

  useEffect(() => {
    let cancelled = false
    setConnection(null)
    setRows([])
    setColumns([])
    setTotal(undefined)
    setPage(0)
    setWhereText('')
    setOrderText('')
    setFilters({})
    // A filter belongs to the table it was typed on; clearing it here also
    // keeps the debounce effect from re-querying the next table with it.
    previousActive.current = 0
    setError(null)
    void (async () => {
      try {
        const status = await api.status()
        const found = status.config.connections.find((item) => item.id === params.connectionId)
        if (found === undefined) throw new ApiError('not-found', t("该数据源已不存在，请重新连接后再打开数据表"))
        if (found.dialect === 'redis') throw new ApiError('unsupported', t("数据表只能在关系型数据源中打开"))
        if (cancelled) return
        setConnection(found)
        await load(found, { page: 0, size: pageSize, where: '', orderBy: '', recount: true })
      } catch (caught) {
        if (!cancelled) setError(failureText(caught))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [load, params.connectionId])

  const offset = page * pageSize
  const activeSort = useMemo(() => parseOrderBy(stripOrderBy(orderText)), [orderText])

  const apply = useCallback(
    (
      next: { page?: number; size?: number; where?: string; orderBy?: string; recount?: boolean },
      override?: ColumnFilters,
    ): void => {
      if (connection === null) return
      const manualWhere = next.where ?? whereText
      const orderBy = next.orderBy ?? orderText
      writeText(orderStorageKey, orderBy)
      void load(connection, {
        page: next.page ?? page,
        size: next.size ?? pageSize,
        where: composeWhere(connection.dialect, manualWhere, columns, override ?? filters),
        orderBy,
        recount: next.recount ?? (next.where !== undefined || next.size !== undefined || next.page === 0),
      })
    },
    [columns, connection, filters, load, orderStorageKey, orderText, page, pageSize, whereText],
  )
  applyRef.current = apply
  const orderTextRef = useRef(orderText)
  orderTextRef.current = orderText
  const loadingRef = useRef(loading)
  loadingRef.current = loading

  // Stable grid callbacks: typing into the WHERE / ORDER BY boxes must not
  // repaint the whole result grid on every keystroke.
  const sortTable = useCallback(
    (column: ColumnInfo): void => {
      const dialect = connection?.dialect ?? 'mysql'
      const next = nextOrderBy(stripOrderBy(orderTextRef.current), column.name, quoteSortColumn(dialect, column.name))
      setOrderText(next)
      applyRef.current({ orderBy: next, page: 0 })
    },
    [connection?.dialect],
  )
  const sortBy = useCallback(
    (column: ColumnInfo, direction: 'asc' | 'desc'): void => {
      const dialect = connection?.dialect ?? 'mysql'
      const next = `${quoteSortColumn(dialect, column.name)} ${direction.toUpperCase()}`
      setOrderText(next)
      applyRef.current({ orderBy: next, page: 0 })
    },
    [connection?.dialect],
  )
  const clearSort = useCallback((): void => {
    setOrderText('')
    applyRef.current({ orderBy: '', page: 0 })
  }, [])
  const columnMenu = useCallback(
    (column: ColumnInfo): ColumnMenuItem[] => {
      const active = activeSort?.column === column.name ? activeSort.direction : null
      const index = columns.findIndex((item) => item.name === column.name)
      const binary =
        isBinaryType(column.typeName, connection?.dialect) ||
        (index >= 0 && rows.some((row) => isBinaryCell(column, row[index] ?? null, connection?.dialect)))
      return [
        { label: t("按此列升序"), disabled: active === 'asc', run: () => sortBy(column, 'asc') },
        { label: t("按此列降序"), disabled: active === 'desc', run: () => sortBy(column, 'desc') },
        { label: t("清除排序"), disabled: activeSort === undefined, run: clearSort },
        { label: t("复制列名「{p1}」", { p1: column.name }), run: () => void copyText(column.name).then(noteCopied(t("列名"))) },
        {
          label: t("复制本列值（{p1} 行）", { p1: rows.length }),
          disabled: rows.length === 0 || index < 0,
          run: () => void copyText(columnValues(rows, index)).then(noteCopied(t("本列值"))),
        },
        {
          label: binary ? t("复制为 IN 列表（二进制列无法匹配）") : t("复制为 IN 列表"),
          disabled: rows.length === 0 || index < 0 || binary,
          run: () => void copyText(inListOf(connection?.dialect ?? 'mysql', rows, index, column)).then(noteCopied(t("IN 列表"))),
        },
        {
          label: t("复制本列（逗号分隔）"),
          disabled: rows.length === 0 || index < 0,
          run: () => void copyText(commaValues(rows, index)).then(noteCopied(t("逗号分隔"))),
        },
        {
          label: t("复制全部列名"),
          disabled: displayColumns.length === 0,
          run: () => void copyText(columnNames(connection?.dialect ?? 'mysql', displayColumns)).then(noteCopied(t("全部列名"))),
        },
        {
          label: t("复制查询语句（{p1} 列）", { p1: displayColumns.length }),
          disabled: displayColumns.length === 0,
          run: () => void copyText(selectColumnsSql(connection?.dialect ?? 'mysql', params.schema, params.table, displayColumns)).then(noteCopied(t("查询语句"))),
        },
        {
          label: t("隐藏列「{name}」", { name: column.name }),
          disabled: shownColumns.length <= 1,
          run: () => setHiddenColumns((current) => toggleHidden(current, column.name)),
        },
        {
          label: t("只看这一列"),
          disabled: displayColumns.length <= 1,
          run: () => setHiddenColumns(onlyColumn(displayColumns, column.name)),
        },
        {
          label: hiddenCount === 0 ? t("显示全部列") : t("显示全部列（已隐藏 {p1} 列）", { p1: hiddenCount }),
          disabled: hiddenCount === 0,
          run: () => setHiddenColumns(null),
        },
      ]
    },
    [activeSort, clearSort, columns, displayColumns, hiddenCount, rows, shownColumns.length, sortBy],
  )
  const gridReorder = useCallback(
    (from: number, to: number): void => {
      const positions = hiddenView.positions
      const source = positions[from] ?? from
      const target = positions[to] ?? to
      setOrder((current) => moveColumn(current ?? identityOrder(displayColumns.length), source, target))
    },
    [displayColumns.length, hiddenView.positions],
  )
  // Auto refresh reuses the current page/filter/sort; a tick is skipped while
  // the previous load is still running so slow queries do not pile up.
  useEffect(() => {
    if (autoMs === 0 || connection === null) return undefined
    const tick = (): void => {
      // An export is already walking the table page by page; refreshing the
      // grid underneath it would only churn the view.
      if (exportingRef.current) return
      if (!loadingRef.current) applyRef.current({ recount: false })
    }
    const timer = setInterval(() => {
      // A hidden tab is not being read: skip the tick so the database is not
      // re-queried while the user is looking at something else.
      if (document.visibilityState !== 'visible') return
      tick()
    }, autoMs)
    // Coming back to the tab should not wait up to a full interval for the
    // first refresh, otherwise the page can look stale for half a minute.
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [autoMs, connection])

  const openDdl = useCallback(async (): Promise<void> => {
    if (connection === null) return
    setDdlBusy(true)
    try {
      const result = await api.ddl(params.connectionId, params.schema, params.table, objectKind)
      setDdl({
        title: t("{p1}.{p2} 的{p3}", { p1: params.schema, p2: params.table, p3: objectKind === 'view' ? t("视图定义") : t("建表语句") }),
        text: result.ddl,
        warnings: result.warnings,
      })
    } catch (caught) {
      setError(failureText(caught))
    } finally {
      setDdlBusy(false)
    }
  }, [connection, objectKind, params.connectionId, params.schema, params.table])

  const gridCellOpen = useCallback((column: ColumnInfo, value: CellValue): void => {
    setCellView(cellValueView(column.name, value))
  }, [])
  const gridCellClass = useCallback(
    (): string | undefined => (filtersOpen ? 'dshdb-cell-filterable' : undefined),
    [filtersOpen],
  )
  const gridCellMenu = useCallback(
    (cell: CellMenuTarget): ColumnMenuItem[] => {
      // The bridge shows binary columns as a placeholder, not their bytes; an
      // equality/WHERE built from that text would never match the real value.
      const binary = isBinaryCell(cell.column, cell.value, connection?.dialect)
      return [
            {
              label: t("查看完整值"),
              run: () => setCellView(cellValueView(cell.column.name, cell.value)),
            },
            {
              label: t("复制单元格值"),
              run: () => void copyText(cellCopyText(cell.value)).then(noteCopied(t("单元格值"))),
            },
            {
              label: t("复制整行（{p1} 列，制表符分隔）", { p1: displayColumns.length }),
              run: () => void copyText(rowToTsv(displayColumns, displayRows[cell.rowIndex] ?? cell.row)).then(noteCopied(t("整行"))),
            },
            {
              label: t("复制 INSERT 语句"),
              run: () => {
                if (connection === null) return
                const full = displayRows[cell.rowIndex] ?? cell.row
                void copyText(insertStatement(connection.dialect, params.schema, params.table, displayColumns, full)).then(noteCopied('INSERT'))
              },
            },
            {
              label: binary ? t("复制 WHERE 条件（二进制值无法匹配）") : t("复制 WHERE 条件"),
              disabled: binary,
              run: () => {
                if (connection === null) return
                void copyText(`WHERE ${cellWhere(connection.dialect, cell.column, cell.value)}`).then(noteCopied(t("WHERE 条件")))
              },
            },
            {
              label: t("按此列分组计数"),
              run: () => {
                if (connection === null) return
                openConsoleTab({
                  connectionId: params.connectionId,
                  sql: groupCountSql(connection.dialect, params.schema, params.table, cell.column),
                })
              },
            },
            {
              label: binary ? t("在控制台按该值查询（二进制值无法匹配）") : t("在控制台按该值查询"),
              disabled: binary,
              run: () => {
                if (connection === null) return
                const where = cellWhere(connection.dialect, cell.column, cell.value)
                openConsoleTab({
                  connectionId: params.connectionId,
                  sql: tableSelectSql(connection.dialect, params.schema, params.table, where, '', pageSize),
                })
              },
            },
            {
              label: binary ? t("按此值筛选（二进制值无法匹配）") : t("按此值筛选"),
              disabled: binary,
              run: () => {
                setFiltersOpen(true)
                setColumnFilter(
                  cell.column,
                  cell.value === null ? { text: '', op: 'isnull' } : { text: formatCell(cell.value), op: 'eq' },
                )
              },
            },
            {
              label: t("取消「{p1}」列的筛选", { p1: cell.column.name }),
              disabled: columnFilter(filters, cell.column.name) === undefined,
              run: () => {
                // Pass the cleared filters explicitly: `apply` closes over the
                // pre-clear `filters`, so without the override the re-query
                // would still carry the filter just removed from the UI.
                const next = withColumnFilter(filters, cell.column.name, undefined)
                setFilters(next)
                apply({ page: 0 }, next)
              },
            },
      ]
    },
    [connection, displayColumns, displayRows, filters, pageSize, params.schema, params.table],
  )
  const hasPrevious = page > 0
  const lastPage = total === undefined ? undefined : Math.max(Math.ceil(total / pageSize) - 1, 0)

  // Rows can disappear under the current page (deleted elsewhere, or a wider
  // WHERE than when the total was measured): fall back to the last real page.
  useEffect(() => {
    if (loading || connection === null || total === undefined) return
    if (rows.length > 0 || page === 0) return
    const last = Math.max(Math.ceil(total / pageSize) - 1, 0)
    if (last >= page) return
    void load(connection, {
      page: last,
      size: pageSize,
      where: composeWhere(connection.dialect, whereText, columns, filters),
      orderBy: orderText,
      recount: false,
    })
  }, [columns, connection, filters, load, loading, orderText, page, pageSize, rows.length, total, whereText])
  useEffect(() => {
    setPageDraft(String(page + 1))
  }, [page])
  const jumpToPage = useCallback((): void => {
    const wanted = Number.parseInt(pageDraft, 10)
    const target = Number.isFinite(wanted) && wanted >= 1 ? wanted - 1 : page
    const bounded = lastPage === undefined ? target : Math.min(target, lastPage)
    if (bounded === page) {
      setPageDraft(String(page + 1))
      return
    }
    apply({ page: bounded })
  }, [apply, lastPage, page, pageDraft])
  const hasNext = lastPage === undefined ? rows.length >= pageSize : page < lastPage
  const rangeStart = rows.length === 0 ? 0 : offset + 1
  const rangeEnd = offset + rows.length
  const totalText = total !== undefined ? `/${formatCount(total)}` : hasNext ? `/${formatCount(offset + pageSize)}+` : ''

  // Typing in a column filter re-queries on a short delay so each keystroke does
  // not hit the server. Emptying the last filter re-queries at once, otherwise
  // the grid would keep showing the narrowed rows.
  //
  // `columns` is deliberately read through a ref: every successful query stores
  // a fresh columns array, so depending on it here made the effect re-run after
  // each load and schedule the next query forever (a filter would poll).
  const columnsRef = useRef<ColumnInfo[]>([])
  columnsRef.current = columns
  const previousActive = useRef(0)
  // A typed filter whose debounce has not fired yet. Closing the filter row
  // cancels the timer, so flush it on close instead of silently dropping the
  // filter while activeFilterCount still advertises it as active.
  const pendingFilter = useRef(false)
  useEffect(() => {
    if (connection === null) return
    const active = columnsRef.current.filter((column) => columnFilter(filters, column.name) !== undefined).length
    const hadFilters = previousActive.current > 0
    previousActive.current = active
    if (active === 0) {
      if (hadFilters) applyRef.current({ page: 0 }, {})
      pendingFilter.current = false
      return
    }
    if (!filtersOpen) {
      // The row was closed while a debounce was pending: apply now so the data
      // matches the badge. Already-applied filters (pending=false) need no work.
      if (pendingFilter.current) {
        applyRef.current({ page: 0 })
        pendingFilter.current = false
      }
      return
    }
    pendingFilter.current = true
    const timer = setTimeout(() => {
      applyRef.current({ page: 0 })
      pendingFilter.current = false
    }, 400)
    return () => clearTimeout(timer)
  }, [filters, filtersOpen, connection])

  // Opening the filter row should land the caret in the first box.
  useEffect(() => {
    if (!filtersOpen) return
    filterRowRef.current?.querySelector('input')?.focus()
  }, [filtersOpen])

  const activeFilterCount = columns.filter((column) => columnFilter(filters, column.name) !== undefined).length

  /** Drop every per-column filter at once and re-query the first page. */
  const clearColumnFilters = useCallback((): void => {
    setFilters({})
    if (connection !== null) apply({ where: composeWhere(connection.dialect, whereText, columns, {}), page: 0 })
  }, [apply, columns, connection, whereText])
  /** 跳到 WHERE 框、刷新当前页这两个键都能在设置里改。 */
  const handleShortcuts = useCallback((event: KeyboardEvent<HTMLDivElement>): void => {
    if (shortcutHit(event, 'table.where')) {
      event.preventDefault()
      whereRef.current?.focus()
      return
    }
    if (shortcutHit(event, 'table.refresh')) {
      // 浏览器默认会把这个组合键当成刷新整页，这里只刷当前页的行。
      event.preventDefault()
      applyRef.current({ recount: true })
    }
  }, [])

  const conditioned = whereText.trim() !== '' || activeFilterCount > 0
  const setColumnFilter = (column: ColumnInfo, filter: ColumnFilter | undefined): void => {
    setFilters((previous) => withColumnFilter(previous, column.name, filter))
  }

  /**
   * Export what the grid currently shows ("page") or page through the whole
   * filtered result set, capped so a huge table cannot freeze the browser.
   */
  const EXPORT_LIMIT = 50000
  /** Read every row of the current filtered result, capped like the exports. */
  const collectAllRows = async (label: string): Promise<{ columns: ColumnInfo[]; rows: Row[] }> => {
    if (connection === null) return { columns: displayColumns, rows: [] }
    const dialect = connection.dialect
    const from = qualifiedName(dialect, params.schema, params.table)
    const where = composeWhere(dialect, whereText, columns, filters)
    const whereSql = where === '' ? '' : ` WHERE ${where}`
    const orderBy = stripOrderBy(orderText)
    const orderSql = orderByForPaging(dialect, orderBy)
    const batch = 2000
    let seeded = false
    let collectedColumns = displayColumns
    const collected = await collectRows({
      limit: EXPORT_LIMIT,
      batch,
      cancelled: () => exportCancelled.current,
      onProgress: (count) => setExportNote(t("{p1} 正在取 {p2} 行…", { p1: label, p2: formatCount(count) })),
      fetch: async ({ offset }) => {
        const sql = `SELECT * FROM ${from}${whereSql}${orderSql} ${pageClause(dialect, batch, offset)}`
        const result = await runSql(params.connectionId, sql, batch)
        if (!seeded) {
          collectedColumns = result.columns
          seeded = true
        }
        return result.rows
      },
    })
    return { columns: collectedColumns, rows: collected }
  }

  /** Expand any bridge-capped cells before they reach the export/clipboard renderer. */
  const expandRows = (cols: ColumnInfo[], rows: Row[]): Promise<Row[]> =>
    expandTruncatedRows(cols, rows, (column, text) => api.cellText(column, text))

  const exportRows = async (format: ExportFormat, scope: 'page' | 'all'): Promise<void> => {
    if (connection === null) return
    setExporting(true)
    exportingRef.current = true
    setExportOpen(false)
    exportCancelled.current = false
    try {
      const dialect = connection.dialect
      let exportColumns = displayColumns
      let exportData = displayRows
      if (scope === 'all') {
        const collected = await collectAllRows(format.toUpperCase())
        if (exportCancelled.current) {
          setExportNote(t("{p1} 导出已取消", { p1: format.toUpperCase() }))
          setTimeout(() => setExportNote(''), 5000)
          return
        }
        exportData = orderRows(collected.rows, order)
        exportColumns = orderColumns(collected.columns, order)
      }
      const payload = renderExport(format, {
        dialect,
        schema: params.schema,
        table: params.table,
        columns: exportColumns,
        rows: await expandRows(exportColumns, exportData),
      })
      downloadText(exportFilename(params.schema, params.table, format), payload.mime, payload.text)
      setExportNote(t("{p1} 已导出 {p2} 行", { p1: format.toUpperCase(), p2: formatCount(exportData.length) }))
      setTimeout(() => setExportNote(''), 5000)
    } catch (caught) {
      setError(failureText(caught))
    } finally {
      setExporting(false)
      exportingRef.current = false
    }
  }

  /** Toggle one checkbox; shift-click extends from the last clicked row. */
  const selectRow = useCallback((rowIndex: number, extend: boolean): void => {
    // Capture the anchor before the state updater runs: setState updaters are
    // deferred, so reading `selectionAnchor.current` inside it would see the
    // value reassigned below (the clicked row) and the range would collapse to
    // the clicked row alone.
    const anchor = selectionAnchor.current
    setSelectedRows((current) => {
      const next = new Set(current)
      if (extend && anchor !== null) {
        // Shift-click extends the selection; it never clears a selected range
        // based on the clicked row's current state.
        const from = Math.min(anchor, rowIndex)
        const to = Math.max(anchor, rowIndex)
        for (let index = from; index <= to; index += 1) next.add(index)
        return next
      }
      if (next.has(rowIndex)) next.delete(rowIndex)
      else next.add(rowIndex)
      return next
    })
    selectionAnchor.current = rowIndex
  }, [])
  const toggleAllRows = useCallback((): void => {
    setSelectedRows((current) =>
      current.size === shownRows.length ? new Set() : new Set(shownRows.map((_, index) => index)),
    )
  }, [shownRows])
  /** Save only the checked rows of the current page. */
  const exportSelected = async (format: ExportFormat): Promise<void> => {
    setExportOpen(false)
    // Hidden columns are a view setting; exports keep them.
    const picked = displayRows.filter((_, index) => selectedRows.has(index))
    if (picked.length === 0) return
    const payload = renderExport(format, {
      dialect: connection?.dialect ?? 'mysql',
      schema: params.schema,
      table: params.table,
      columns: displayColumns,
      rows: await expandRows(displayColumns, picked),
    })
    downloadText(exportFilename(params.schema, params.table, format), payload.mime, payload.text)
    setExportNote(t("{p1} 已导出 {p2} 行", { p1: format.toUpperCase(), p2: picked.length }))
    setTimeout(() => setExportNote(''), 5000)
    setSelectedRows(new Set())
  }

  /** The whole table as a runnable script: CREATE plus one INSERT per row. */
  const exportDump = async (): Promise<void> => {
    if (connection === null) return
    setExporting(true)
    exportingRef.current = true
    setExportOpen(false)
    exportCancelled.current = false
    try {
      const collected = await collectAllRows(t("脚本"))
      if (exportCancelled.current) {
        setExportNote(t("脚本导出已取消"))
        setTimeout(() => setExportNote(''), 5000)
        return
      }
      const ddl = await api
        .ddl(params.connectionId, params.schema, params.table, objectKind)
        .then((result) => result.ddl)
        .catch(() => null)
      // The dumped columns and the columns driving cell expansion must be the
      // same ordered set: expandTruncatedRows resolves each cell's column by
      // position, so passing unordered columns here fetches the wrong full text
      // after a drag and leaves the truncation marker in the SQL.
      const dumpColumns = orderColumns(collected.columns, order)
      const text = tableDumpText({
        dialect: connection.dialect,
        schema: params.schema,
        table: params.table,
        ddl,
        columns: dumpColumns,
        rows: await expandRows(dumpColumns, orderRows(collected.rows, order)),
      })
      downloadText(exportFilename(params.schema, params.table, 'sql'), 'application/sql', text)
      setExportNote(t("SQL 已导出 {p1} 行", { p1: formatCount(collected.rows.length) }))
      setTimeout(() => setExportNote(''), 5000)
    } catch (caught) {
      setError(failureText(caught))
    } finally {
      setExporting(false)
      exportingRef.current = false
    }
  }

  if (error !== null && rows.length === 0) {
    return (
      <div className="dshdb-qtab">
        <Banner
          tone="error"
          onClose={() => setError(null)}
          actions={
            <>
              {lastLoad.current !== null ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const last = lastLoad.current
                    if (last === null) return
                    void load(last.found, last.target)
                  }}
                >
                  
                  {t("重试")}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" title={t("复制错误信息")} onClick={() => void copyText(failureMessage(error))}>
                
                {t("复制")}
              </Button>
            </>
          }
        >
          {error.message}
          {error.detail ? `\n${error.detail}` : ''}
        </Banner>
      </div>
    )
  }

  /** Copy the checked rows in the same formats the page copies offer. */
  const copySelected = async (format: 'csv' | 'tsv' | 'json' | 'md' | 'sql'): Promise<void> => {
    // Hidden columns are a view setting; exports and row copies keep them.
    const picked = displayRows.filter((_, index) => selectedRows.has(index))
    if (picked.length === 0) return
    const expanded = await expandRows(displayColumns, picked)
    const text =
      format === 'csv'
        ? toCsv(displayColumns, expanded)
        : format === 'tsv'
          ? toTsv(displayColumns, expanded)
          : format === 'json'
            ? toJson(displayColumns, expanded)
            : format === 'md'
              ? toMarkdown(displayColumns, expanded)
              : insertStatements(connection?.dialect ?? 'mysql', params.schema, params.table, displayColumns, expanded)
    void copyText(text).then(noteCopied(format === 'md' ? 'Markdown' : format.toUpperCase()))
  }

  const exportGroups: MenuGroupSpec[] = [
    {
      id: 'page',
      label: t("导出当前页"),
      leaves: [
        { id: 'page-csv', label: t("当前页 CSV（{p1} 行）", { p1: formatCount(rows.length) }), onSelect: () => void exportRows('csv', 'page') },
        { id: 'page-json', label: t("当前页 JSON（{p1} 行）", { p1: formatCount(rows.length) }), onSelect: () => void exportRows('json', 'page') },
        { id: 'page-sql', label: t("当前页 SQL（{p1} 行）", { p1: formatCount(rows.length) }), onSelect: () => void exportRows('sql', 'page') },
        { id: 'page-md', label: t("当前页 Markdown（{p1} 行）", { p1: formatCount(rows.length) }), onSelect: () => void exportRows('md', 'page') },
      ],
    },
    ...(selectedRows.size > 0
      ? [
          {
            id: 'selected',
            label: t("导出已选"),
            leaves: [
              { id: 'selected-csv', label: t("已选 CSV（{p1} 行）", { p1: selectedRows.size }), onSelect: () => exportSelected('csv') },
              { id: 'selected-json', label: t("已选 JSON（{p1} 行）", { p1: selectedRows.size }), onSelect: () => exportSelected('json') },
              { id: 'selected-sql', label: t("已选 SQL（{p1} 行）", { p1: selectedRows.size }), onSelect: () => exportSelected('sql') },
              { id: 'selected-md', label: t("已选 Markdown（{p1} 行）", { p1: selectedRows.size }), onSelect: () => exportSelected('md') },
            ],
          },
        ]
      : []),
    {
      id: 'copy-page',
      label: t("复制当前页"),
      leaves: [
        { id: 'copy-page-md', label: t("复制当前页 Markdown"), onSelect: () => void expandRows(displayColumns, displayRows).then((expanded) => copyText(toMarkdown(displayColumns, expanded))).then(noteCopied('Markdown')) },
        { id: 'copy-page-csv', label: t("复制当前页 CSV"), onSelect: () => void expandRows(displayColumns, displayRows).then((expanded) => copyText(toCsv(displayColumns, expanded))).then(noteCopied('CSV')) },
        { id: 'copy-page-tsv', label: t("复制当前页 TSV"), onSelect: () => void expandRows(displayColumns, displayRows).then((expanded) => copyText(toTsv(displayColumns, expanded))).then(noteCopied('TSV')) },
        { id: 'copy-page-json', label: t("复制当前页 JSON"), onSelect: () => void expandRows(displayColumns, displayRows).then((expanded) => copyText(toJson(displayColumns, expanded))).then(noteCopied('JSON')) },
        {
          id: 'copy-page-sql',
          label: t("复制当前页 SQL"),
          onSelect: () =>
            void expandRows(displayColumns, displayRows).then((expanded) => copyText(insertStatements(connection?.dialect ?? 'mysql', params.schema, params.table, displayColumns, expanded))).then(noteCopied('SQL')),
        },
      ],
    },
    ...(selectedRows.size > 0
      ? [
          {
            id: 'copy-selected',
            label: t("复制已选"),
            leaves: [
              { id: 'copy-selected-md', label: t("复制已选 Markdown"), onSelect: () => copySelected('md') },
              { id: 'copy-selected-csv', label: t("复制已选 CSV"), onSelect: () => copySelected('csv') },
              { id: 'copy-selected-tsv', label: t("复制已选 TSV"), onSelect: () => copySelected('tsv') },
              { id: 'copy-selected-json', label: t("复制已选 JSON"), onSelect: () => copySelected('json') },
              { id: 'copy-selected-sql', label: t("复制已选 SQL"), onSelect: () => copySelected('sql') },
            ],
          },
        ]
      : []),
    {
      id: 'all',
      label: t("导出全部"),
      leaves: [
        { id: 'all-csv', label: t("全部 CSV"), onSelect: () => void exportRows('csv', 'all') },
        { id: 'all-json', label: t("全部 JSON"), onSelect: () => void exportRows('json', 'all') },
        { id: 'all-sql', label: t("全部 SQL"), onSelect: () => void exportRows('sql', 'all') },
        { id: 'all-md', label: t("全部 Markdown"), onSelect: () => void exportRows('md', 'all') },
      ],
    },
  ]

  return (
    <div className="dshdb-qtab" onKeyDown={handleShortcuts}>
      <div className="dshdb-qbar">
        <span className="dshdb-qtable" title={`${params.schema}.${params.table}`}>
          <TableIcon size={13} />
          {params.table}
        </span>
        {connection?.readOnly === true ? (
          <Tag tone="warn" title={t("这条连接是只读的，写语句会被拒绝")}>
            
            {t("只读")}
          </Tag>
        ) : null}
        <span className="dshdb-qbar-spacer" />
        {loading ? <Loading bare /> : null}
        {elapsed !== undefined && !loading ? <span className="dshdb-qmeta">{formatMs(elapsed)}</span> : null}
        {exportNote !== '' ? <Tag tone="business" role="status">{exportNote}</Tag> : null}
        {exporting ? (
          <button
            type="button"
            className="dshdb-pager-btn"
            title={t("停止导出，已取到的行不会写入文件")}
            onClick={() => {
              exportCancelled.current = true
            }}
          >
            
            {t("取消")}
          </button>
        ) : null}
        <span className="dshdb-menu-wrap" ref={exportAnchor}>
          <button
            type="button"
            className={`dshdb-pager-btn${exportOpen ? ' dshdb-pager-btn-active' : ''}`}
            title={t("导出结果")}
            aria-label={t("导出结果")}
            aria-expanded={exportOpen}
            onClick={() => setExportOpen((open) => !open)}
            disabled={loading || exporting || rows.length === 0}
          >
            {exporting ? <Spinner /> : <DownloadIcon size={13} />}
          </button>
          {exportOpen ? (
            <MenuGroupList
              groups={exportGroups}
              extra={{ id: 'dump', label: t("整表脚本"), onSelect: () => void exportDump() }}
              onClose={() => setExportOpen(false)}
            />
          ) : null}
        </span>
        <button
          type="button"
          className={`dshdb-pager-btn${filtersOpen ? ' dshdb-pager-btn-active' : ''}`}
          title={filtersOpen ? t("关闭列筛选") : t("按列筛选（也可点击单元格按值筛选）")}
          aria-label={t("列筛选")}
          aria-pressed={filtersOpen}
          onClick={() => {
            setFiltersOpen((open) => {
              const next = !open
              writeFlag(FILTERS_OPEN_KEY, next)
              return next
            })
          }}
          disabled={loading}
        >
          <FilterIcon size={13} />
          {activeFilterCount > 0 ? <span className="dshdb-filter-count">{activeFilterCount}</span> : null}
        </button>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("在查询控制台打开这个表")}
          aria-label={t("在查询控制台打开")}
          onClick={() => {
            const target = connection
            if (target === null) return
            const where = composeWhere(target.dialect, whereText, columns, filters)
            const orderBy = stripOrderBy(orderText)
            openConsoleTab({
              connectionId: params.connectionId,
              sql: tableSelectSql(target.dialect, params.schema, params.table, where, orderBy, pageSize),
            })
          }}
          disabled={loading}
        >
          <TerminalIcon size={13} />
        </button>
        <select
          className="dshdb-input dshdb-qfilter-input"
          aria-label={t("自动刷新")}
          title={t("定时重新查询当前页")}
          value={autoMs}
          onChange={(event) => {
            const next = Number(event.target.value)
            setAutoMs(next)
            writeNumber(AUTO_REFRESH_KEY, next)
          }}
        >
          <option value={0}>{t("不自动刷新")}</option>
          <option value={5000}>{t("每 5 秒刷新")}</option>
          <option value={10000}>{t("每 10 秒刷新")}</option>
          <option value={30000}>{t("每 30 秒刷新")}</option>
        </select>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("查看建表语句")}
          aria-label={t("查看建表语句")}
          onClick={() => void openDdl()}
          disabled={ddlBusy}
        >
          <TableIcon size={13} />
        </button>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("刷新")}
          aria-label={t("刷新")}
          onClick={() => apply({ recount: true })}
          disabled={loading}
        >
          <RefreshIcon size={13} />
        </button>
      </div>

      <div className="dshdb-qfilter">
        <span className="dshdb-qfilter-label">WHERE</span>
        <input
          ref={whereRef}
          className="dshdb-input dshdb-qfilter-input"
          placeholder={t("过滤条件，例如 ID > 10 AND BCH = '6084'")}
          aria-label={t("过滤条件")}
          list={columnsListId}
          title={t("{p1} 聚焦这里", { p1: shortcutLabel('table.where') })}
          value={whereText}
          spellCheck={false}
          onChange={(event) => setWhereText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') apply({ where: whereText, page: 0 })
            if (event.key === 'Escape') {
              setWhereText('')
              apply({ where: '', page: 0 })
            }
          }}
        />
        {whereText === '' ? null : (
          <button
            type="button"
            className="dshdb-row-action"
            title={t("清空过滤条件")}
            aria-label={t("清空过滤条件")}
            onClick={() => {
              setWhereText('')
              apply({ where: '', page: 0 })
            }}
          >
            ×
          </button>
        )}
        <span className="dshdb-qfilter-label">ORDER BY</span>
        <input
          className="dshdb-input dshdb-qfilter-input dshdb-qfilter-order"
          placeholder={t("排序列，例如 ID DESC")}
          aria-label={t("排序列")}
          list={columnsListId}
          value={orderText}
          spellCheck={false}
          onChange={(event) => setOrderText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') apply({ orderBy: orderText, page: 0 })
            if (event.key === 'Escape') {
              setOrderText('')
              apply({ orderBy: '', page: 0 })
            }
          }}
        />
        {orderText === '' ? null : (
          <button
            type="button"
            className="dshdb-row-action"
            title={t("清空排序")}
            aria-label={t("清空排序")}
            onClick={() => {
              setOrderText('')
              apply({ orderBy: '', page: 0 })
            }}
          >
            ×
          </button>
        )}
        <datalist id={columnsListId}>
          {columns.map((column) => (
            <option key={column.name} value={column.name} />
          ))}
        </datalist>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("应用查询条件")}
          aria-label={t("应用查询条件")}
          onClick={() => apply({ where: whereText, orderBy: orderText, page: 0 })}
          disabled={loading}
        >
          <PlayIcon size={13} />
        </button>
      </div>

      {error !== null ? (
        <Banner
          tone="error"
          onClose={() => setError(null)}
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const last = lastLoad.current
                  if (last === null) return
                  void load(last.found, last.target)
                }}
              >
                
                {t("重试")}
              </Button>
              <Button size="sm" variant="ghost" title={t("复制错误信息")} onClick={() => void copyText(failureMessage(error))}>
                
                {t("复制")}
              </Button>
            </>
          }
        >
          {error.message}
          {error.detail ? `\n${error.detail}` : ''}
        </Banner>
      ) : null}

      {rows.length === 0 && !loading ? (
        <div className="dshdb-grid-wrap">
          <EmptyState
            icon={<TableIcon size={22} />}
            title={conditioned ? t("没有匹配的行") : t("这张表还没有数据")}
            description={conditioned ? sqlText : t("表里一行数据都没有")}
            actions={
              conditioned ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setWhereText('')
                    setFilters({})
                    setOrderText('')
                    // Pass the cleared filters explicitly: `apply` closes over the
                    // pre-clear `filters`, so without the override the re-query
                    // would still carry the column filter just removed (and with
                    // the filter row closed no debounce effect re-runs to fix it).
                    apply({ where: '', orderBy: '', page: 0 }, {})
                  }}
                  title={t("清掉过滤条件、列筛选与排序再查一次")}
                >
                  
                  {t("清空条件")}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <DataGrid
          label={t("表数据")}
          columns={shownColumns}
          rows={shownRows}
          offset={offset}
          storageKey={widthStorageKey}
          widthColumnCount={displayColumns.length}
          resetKey={lastLoad.current === null ? '' : `${lastLoad.current.target.page}:${lastLoad.current.target.size}:${lastLoad.current.target.where}:${lastLoad.current.target.orderBy}`}
          sort={activeSort ?? null}
          headerMenu={columnMenu}
          onSort={sortTable}
          onReorderColumns={gridReorder}
          selectedRows={selectedRows}
          onToggleRow={selectRow}
          onToggleAllRows={toggleAllRows}
          headerExtra={filtersOpen ? (
              <tr
                className="dshdb-filter-row"
                ref={filterRowRef}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return
                  event.preventDefault()
                  setFiltersOpen(false)
                }}
              >
                <th className="dshdb-select-cell" />
                <th className="dshdb-num">
                  {activeFilterCount > 0 ? (
                    <button type="button" className="dshdb-row-action" title={t("清除所有列筛选")} aria-label={t("清除列筛选")} onClick={clearColumnFilters}>
                      ×
                    </button>
                  ) : null}
                </th>
                {shownColumns.map((column, index) => {
                  const filter = columnFilter(filters, column.name)
                  const cleared = filter === undefined || (filter.op !== 'isnull' && filter.text.trim() === '')
                  const binary =
                    isBinaryType(column.typeName, connection?.dialect) ||
                    shownRows.some((row) => isBinaryCell(column, row[index] ?? null, connection?.dialect))
                  return (
                    <th key={`filter-${column.name}-${index}`}>
                      <span className={`dshdb-filter-box${cleared ? '' : ' dshdb-filter-box-active'}`}>
                        <input
                          className="dshdb-filter-input"
                          placeholder={binary ? t("二进制列") : filter?.op === 'isnull' ? 'NULL' : t("包含…")}
                          aria-label={t("筛选 {p1}", { p1: column.name })}
                          title={binary ? t("二进制列不能按文本筛选") : filter?.op === 'isnull' ? t("等于 NULL") : t("按 {p1} 筛选（包含匹配）", { p1: column.name })}
                          value={filter?.op === 'isnull' ? '' : filter?.text ?? ''}
                          disabled={binary}
                          spellCheck={false}
                          onChange={(event) => {
                            const text = event.target.value
                            setColumnFilter(column, text === '' ? undefined : { text, op: 'like' })
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyRef.current({ page: 0 })
                          }}
                        />
                        {cleared ? null : (
                          <button
                            type="button"
                            className="dshdb-filter-clear"
                            aria-label={t("清除 {p1} 的筛选", { p1: column.name })}
                            onClick={() => {
                              const next = withColumnFilter(filters, column.name, undefined)
                              setFilters(next)
                              applyRef.current({ page: 0 }, next)
                            }}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    </th>
                  )
                })}
              </tr>
            ) : null}
          cellClass={gridCellClass}
          cellMenu={gridCellMenu}
          onCellOpen={gridCellOpen}
          onCellClick={
            filtersOpen
              ? (column, value) => {
                  if (isBinaryCell(column, value, connection?.dialect)) return
                  setColumnFilter(column, value === null ? { text: '', op: 'isnull' } : { text: formatCell(value), op: 'eq' })
                }
              : undefined
          }
        />
      )}

      <div className="dshdb-pager">
        {loading ? <Tag tone="business">{t("查询中")}</Tag> : null}
        {sqlText !== '' ? (
          <>
            <span className="dshdb-pager-sql" title={sqlText}>
              {sqlText}
            </span>
            <button
              type="button"
              className="dshdb-pager-btn"
              title={t("复制实际执行的 SQL")}
              aria-label={t("复制 SQL")}
              onClick={() => void copyText(sqlText)}
            >
              <CopyIcon size={12} />
            </button>
          </>
        ) : null}
        <span className="dshdb-pager-spacer" />
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("第一页")}
          aria-label={t("第一页")}
          onClick={() => apply({ page: 0 })}
          disabled={!hasPrevious || loading}
        >
          |◀
        </button>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("上一页")}
          aria-label={t("上一页")}
          onClick={() => apply({ page: Math.max(page - 1, 0) })}
          disabled={!hasPrevious || loading}
        >
          ◀
        </button>
        <span className="dshdb-pager-range" title={`${formatCount(rangeStart)}-${formatCount(rangeEnd)}`}>
          {formatCount(rangeStart)}-{formatCount(rangeEnd)}
        </span>
        <span className="dshdb-pager-jump">
          <input
            className="dshdb-input dshdb-pager-input"
            type="number"
            min={1}
            inputMode="numeric"
            aria-label={t("页码")}
            title={t("输入页码后回车跳到该页")}
            value={pageDraft}
            disabled={loading}
            onChange={(event) => setPageDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              jumpToPage()
            }}
            onBlur={jumpToPage}
          />
        </span>
        <select
          className="dshdb-select dshdb-select-inline dshdb-pager-size"
          aria-label={t("每页行数")}
          value={String(pageSize)}
          disabled={loading}
          onChange={(event) => {
            const size = Number(event.target.value)
            setPageSize(size)
            writePageSize(TABLE_PAGE_KEY, size)
            apply({ size, page: 0 })
          }}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {formatCount(size)}
            </option>
          ))}
        </select>
        {countUnknown ? (
          <Tag tone="warn" title={t("行数统计失败（可能是权限或超时），页码只能按已取到的行数往后翻")}>{t("行数未知")}</Tag>
        ) : null}
        <span className="dshdb-pager-total">{totalText}</span>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("下一页")}
          aria-label={t("下一页")}
          onClick={() => apply({ page: page + 1 })}
          disabled={!hasNext || loading}
        >
          ▶
        </button>
        <button
          type="button"
          className="dshdb-pager-btn"
          title={t("最后一页")}
          aria-label={t("最后一页")}
          onClick={() => apply({ page: lastPage ?? page })}
          disabled={lastPage === undefined || loading || page >= lastPage}
        >
          ▶|
        </button>
      </div>

      <DdlModal
        title={ddl?.title ?? ''}
        text={ddl?.text ?? null}
        warnings={ddl?.warnings ?? []}
        onClose={() => setDdl(null)}
      />
      <CellValueModal view={cellView} onClose={() => setCellView(null)} />
    </div>
  )
}

/** Render the table tab named by this tab's navigation parameters. */
export function TableTab(props: TableTabProps): ReactElement {
  useLocale()
  const info = (props.useTabInfo ?? noTabInfo)()
  const params = readTableTabParams(info?.tab?.navigation?.params)
  if (params === undefined) {
    return (
      <EmptyState
        icon={<TableIcon size={22} />}
        title={t("数据表已关闭")}
        description={t("这个标签页没有记录数据表位置，请在数据树中双击数据表重新打开。")}
      />
    )
  }
  return <TableGrid params={params} />
}

/** The chip text of a table tab: the table's name, or nothing to name. */
export function TableTabTitle(props: TableTabProps): ReactElement {
  useLocale()
  const info = (props.useTabInfo ?? noTabInfo)()
  const params = readTableTabParams(info?.tab?.navigation?.params)
  if (params === undefined) return <span>{t("数据表")}</span>
  // The chip is narrow: name the table, keep the qualified name in the tip and
  // in the body header.
  const label = params.table
  const qualified = params.schema === '' ? params.table : `${params.schema}.${params.table}`
  return (
    <span className="dshdb-tabtitle" title={qualified}>
      <TableIcon size={12} />
      {label}
    </span>
  )
}