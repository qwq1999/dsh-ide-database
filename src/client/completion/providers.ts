import { t } from '../i18n'
/**
 * Turn raw catalog metadata into popup rows.
 *
 * The engine composes these helpers; keeping the mapping here makes it obvious
 * which `CompletionKind` each metadata source produces, and gives the right
 * hand-side hint (column type, view marker, schema of a table, ...).
 */
import type { ClientConnection } from '../../shared/types'
import type { Completion, CompletionRelation } from './types'

/** A table or view returned by the catalog. */
export interface CatalogTable {
  name: string
  kind: 'table' | 'view'
}

/** A column returned by the catalog. */
export interface CatalogColumn {
  name: string
  typeName?: string
}

function tableDetail(table: CatalogTable, schema?: string): string | undefined {
  if (table.kind === 'view') return t("视图")
  return schema === undefined || schema === '' ? undefined : schema
}

/** Tables and views of one schema, in catalog order. */
export function tableCandidates(
  tables: readonly CatalogTable[],
  schema?: string,
): Completion[] {
  return tables.map((table) => {
    const item: Completion = { name: table.name, kind: 'table' }
    const detail = tableDetail(table, schema)
    if (detail !== undefined) item.detail = detail
    return item
  })
}

/** Schema names, in catalog order. */
export function schemaCandidates(schemas: readonly string[]): Completion[] {
  return schemas
    .filter((name) => name !== '')
    .map((name) => ({ name, kind: 'schema' as const }))
}

/**
 * Columns of the relations the caret statement references. When the same column
 * name appears in several relations it is only listed once.
 */
export function columnCandidates(columns: readonly CatalogColumn[]): Completion[] {
  const seen = new Set<string>()
  const items: Completion[] = []
  for (const column of columns) {
    if (column.name === '') continue
    // Keep case: PostgreSQL/Oracle allow `id` and `ID` as two distinct columns,
    // and a case-insensitive key drops all but the first, so picking `ID` would
    // silently insert `id` and change which column is referenced.
    const key = column.name
    if (seen.has(key)) continue
    seen.add(key)
    const item: Completion = { name: column.name, kind: 'column' }
    if (column.typeName !== undefined) item.detail = column.typeName
    items.push(item)
  }
  return items
}

/**
 * The `*` shorthand, offered after a relation has been established.
 *
 * When the engine could resolve every referenced relation's columns it passes
 * the expansion so picking `*` writes the column list, like an IDE does; the
 * plain star stays the fallback for unknown metadata.
 */
export function starCandidate(insert?: string, count = 0): Completion {
  if (insert === undefined) return { name: '*', kind: 'column', detail: t("所有列") }
  return { name: '*', kind: 'column', detail: t("展开 {count} 列", { count }), insert }
}

/** Ready-to-use statement templates, only useful at the start of a statement. */
const SNIPPETS: readonly { template: string; detailKey: string }[] = [
  { template: 'SELECT * FROM ', detailKey: "查询模板" },
  { template: 'SELECT COUNT(*) FROM ', detailKey: "计数模板" },
  { template: 'INSERT INTO ', detailKey: "插入模板" },
  { template: 'UPDATE ', detailKey: "更新模板" },
  { template: 'DELETE FROM ', detailKey: "删除模板" },
  { template: 'WITH ', detailKey: "CTE 模板" },
]

/**
 * Common SQL templates. `insert` is the template itself: the console pastes it
 * verbatim instead of quoting it like an identifier.
 */
export function snippetCandidates(dialect: ClientConnection['dialect']): Completion[] {
  void dialect
  return SNIPPETS.map((snippet) => ({
    name: snippet.template,
    kind: 'snippet' as const,
    detail: t(snippet.detailKey),
    insert: snippet.template,
  }))
}

/** CTE names the caret statement can use in a FROM/JOIN clause. */
export function cteCandidates(names: readonly string[]): Completion[] {
  const seen = new Set<string>()
  const items: Completion[] = []
  for (const name of names) {
    if (name === '') continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ name, kind: 'table', detail: 'CTE' })
  }
  return items
}

/**
 * Aliases declared by the statement. A derived table (subquery) has an alias but
 * no catalog relation, so it is shown with a `子查询` hint.
 */
export function aliasCandidates(relations: readonly CompletionRelation[]): Completion[] {
  const seen = new Set<string>()
  const items: Completion[] = []
  for (const relation of relations) {
    if (relation.alias === undefined || relation.alias === '') continue
    const key = relation.alias.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const detail =
      relation.table === ''
        ? t("子查询")
        : relation.schema === undefined || relation.schema === ''
          ? relation.table
          : `${relation.schema}.${relation.table}`
    items.push({ name: relation.alias, kind: 'alias', detail })
  }
  return items
}