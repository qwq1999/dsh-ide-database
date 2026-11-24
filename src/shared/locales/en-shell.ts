/**
 * English translations for the DSH IDE Database shell/client strings.
 * Keys are the exact Chinese source strings; interpolated values are written
 * as {name} placeholders so the shared i18n core can substitute them.
 * Pure data: no imports, no t() calls, no source-file changes.
 */
export const enShell: Record<string, string> = {
  // Tab titles and guide (index.tsx)
  '数据库': 'Database',
  '数据表': 'Data Table',
  '查询控制台': 'SQL Console',
  '浏览和查询 MySQL、Oracle、达梦、OceanBase 与 Redis 数据源':
    'Browse and query MySQL, Oracle, Dameng, OceanBase and Redis data sources',

  // Data-source toolbar (toolbaractions.tsx, App.tsx)
  '新增': 'Add',
  '编辑': 'Edit',
  '刷新': 'Refresh',
  '删除': 'Delete',
  '筛选': 'Filter',
  '控制台': 'Console',
  '回收站': 'Trash',
  '设置': 'Settings',
  '新增数据源': 'Add data source',
  '编辑选中的数据源': 'Edit the selected data source',
  '刷新选中的数据源': 'Refresh the selected data source',
  '删除选中的数据源': 'Delete the selected data source',
  '筛选库表': 'Filter databases and tables',
  '筛选键': 'Filter keys',
  '关闭筛选框': 'Close filter',
  '更多操作': 'More Actions',
  '数据库工具栏': 'Database Toolbar',

  // Shared UI controls (ui.tsx)
  '查找{label}…': 'Find {label}…',
  '查找{label}': 'Find {label}',
  '没有匹配项': 'No matches',
  '关闭': 'Close',
  '取消': 'Cancel',
  '确定': 'OK',

  // API errors (api.ts)
  '接口返回了无法解析的响应（HTTP {n}）': 'Unparseable response from the API (HTTP {n})',
  '请求失败': 'Request failed',

  // Formatting helpers (format.ts, relativetime.ts)
  '未选择': 'Not selected',
  '永久': 'Never',
  '已过期': 'Expired',
  '表': 'Table',
  '视图': 'View',
  '存储过程': 'Stored Procedure',
  '函数': 'Function',
  '序列': 'Sequence',
  '触发器': 'Trigger',
  '对象': 'Object',
  '刚刚': 'Just now',
  ' 条': ' items',
  '{n} 分钟前': '{n} minutes ago',
  '{minutes} 分钟前': '{minutes} minutes ago',
  '{n} 小时前': '{n} hours ago',
  '{hours} 小时前': '{hours} hours ago',
  '{n} 天前': '{n} days ago',
  '{days} 天前': '{days} days ago',

  // Common buttons and confirmations (App.tsx, ui.tsx)
  '确认操作': 'Confirm Action',
  '继续': 'Continue',
  '复制': 'Copy',
  '复制错误信息': 'Copy error details',
  '去设置': 'Go to Settings',
  '连接': 'Connect',
  '断开': 'Disconnect',
  '可用': 'Available',
  '未找到': 'Not Found',

  // Startup / setup banners (App.tsx)
  '正在加载数据源…': 'Loading data sources…',
  '未检测到 Java，关系型数据库暂时无法连接。可在「运行环境」里下载 Java 或填写已有的 java 路径。':
    'Java was not detected, so relational database connections are unavailable for now. Download Java in Runtime or enter an existing Java path.',
  'JDBC 桥接器缺失，SQL 连接将不可用。可在插件目录运行 npm run build:bridge。':
    'The JDBC bridge is missing, so SQL connections will not work. Run npm run build:bridge in the plugin directory.',

  // Status bar (App.tsx)
  '尚未选择数据源': 'No data source selected',
  '该数据源': 'this data source',
  '正在缓存结构…': 'Caching structure…',
  '缓存结构 {n}/{n}': 'Caching structure {n}/{n}',
  '缓存结构 {done}/{total}': 'Caching structure {done}/{total}',
  '打开设置 → 运行环境': 'Open Settings → Runtime',
  '未找到 · 去设置': 'Not Found · Go to Settings',
  '连接 ID：{id}': 'Connection ID: {id}',
  '后台正在缓存 {name} 的表结构描述': 'Caching table structure descriptions for {name} in the background',

  // Toolbar / modal titles with dynamic parts (App.tsx)
  '查询控制台（{selectedSchema}）': 'SQL Console ({selectedSchema})',
  '回收站（{n}）': 'Trash ({n})',
  '筛选库表（{shortcut}）': 'Filter databases and tables ({shortcut})',

  // DDL modal (App.tsx)
  '按结构重建的 DDL': 'DDL reconstructed from the structure',
  '服务器返回的 DDL': 'DDL returned by the server',
  '正在读取 DDL…': 'Loading DDL…',

  // Toast notifications (App.tsx)
  'DDL 已复制': 'DDL copied',
  '设置已保存': 'Settings saved',
  '驱动依赖已就绪': 'Driver dependencies are ready',
  'Java 运行环境已就绪': 'Java runtime is ready',
  'Java 已下载，但没有检测到可执行文件': 'Java was downloaded, but no executable was detected',
  '自定义驱动已删除': 'Custom driver deleted',
  '连接已移入回收站': 'Connection moved to Trash',
  '连接已彻底删除': 'Connection permanently deleted',
  '读取 DDL 失败：{error}': 'Failed to read DDL: {error}',
  '保存设置失败：{error}': 'Failed to save settings: {error}',
  '下载失败：{error}': 'Download failed: {error}',
  '下载 Java 失败：{error}': 'Failed to download Java: {error}',
  '删除失败：{error}': 'Delete failed: {error}',
  '恢复失败：{error}': 'Restore failed: {error}',
  '清空回收站失败：{error}': 'Failed to empty Trash: {error}',
  '已导出 {filename}': 'Exported {filename}',

  // Destructive-action confirmations and results (App.tsx)
  '删除自定义驱动「{name}」？使用它的连接将无法连接。':
    'Delete custom driver "{name}"? Connections using it will no longer be able to connect.',
  '删除连接「{name}」？它会先移到回收站，可随时恢复。':
    'Delete connection "{name}"? It will be moved to Trash first and can be restored at any time.',
  '彻底删除连接「{name}」？保存的密码与结构缓存也会删除，且无法恢复。':
    'Permanently delete connection "{name}"? The saved password and structure cache will also be deleted and cannot be recovered.',
  '清空回收站中的 {n} 个连接？保存的密码与结构缓存也会删除，且无法恢复。':
    'Empty {n} connections from Trash? The saved passwords and structure caches will also be deleted and cannot be recovered.',
  '连接「{name}」已恢复': 'Connection "{name}" restored',
  '已清空回收站（{n} 个连接）': 'Trash emptied ({n} connections)',

  // Data-source hook notifications (hooks/useDataSources.ts)
  '加载 schema 失败：{error}': 'Failed to load schema: {error}',
  '扫描 Redis 键失败：{error}': 'Failed to scan Redis keys: {error}',
  '连接成功': 'Connected successfully',
  '连接失败：{error}': 'Connection failed: {error}',
  '已断开': 'Disconnected',
  '断开失败：{error}': 'Failed to disconnect: {error}',
  '排序失败：{error}': 'Failed to sort: {error}',
  '加载对象失败：{error}': 'Failed to load objects: {error}',
  '数据源未连接，连接后可查看{kind}定义': 'Data source not connected; connect to view the {kind} definition',
  '数据源未连接，连接后可查看{label}定义': 'Data source not connected; connect to view the {label} definition',
  '读取{kind}定义失败：{error}': 'Failed to read the {kind} definition: {error}',
  '读取{label}定义失败：{error}': 'Failed to read the {label} definition: {error}',
  '数据源未连接，连接后可查看表结构': 'Data source not connected; connect to view the table structure',
  '读取表结构失败：{error}': 'Failed to read the table structure: {error}',
  '数据源未连接，连接后可查看键值': 'Data source not connected; connect to view key-value pairs',
  '读取键值失败：{error}': 'Failed to read key-value pairs: {error}',
  '已刷新数据源': 'Data source refreshed',
  '关闭提示失败：{error}': 'Failed to dismiss the notice: {error}',

  // SQL completion hints (completion/engine.ts, completion/providers.ts)
  '关联 {table}.{column}': 'Related to {table}.{column}',
  '所有列': 'All columns',
  '展开 {count} 列': 'Expand {count} columns',
  '查询模板': 'Query template',
  '计数模板': 'Count template',
  '插入模板': 'Insert template',
  '更新模板': 'Update template',
  '删除模板': 'Delete template',
  'CTE 模板': 'CTE template',
  '子查询': 'Subquery',

  // Runtime-interpolated messages and JSX text fragments.
  '文件里没有可导入的 SQL：{filename}': 'No importable SQL in file: {filename}',
  '隐藏列「{name}」': 'Hide column "{name}"',
  '整理关键字大小写与换行（{shortcut}）': 'Format keywords, casing and line breaks ({shortcut})',
  '从 .sql 文件读取脚本并插入到光标处（上限 {n} MB）': 'Read SQL script from .sql file and insert at caret (limit {n} MB)',
  '默认（{schema}）': 'Default ({schema})',
  '清空命令框（{shortcut}）': 'Clear command box ({shortcut})',
  '正在执行 {current}/{total}…': 'Executing {current}/{total}…',
  '完整值读取失败：{error}': 'Failed to read full value: {error}',
  ' 个对象匹配': ' objects matched',
  '结果已截断，仅取回': 'Result truncated; only ',
  ' 行': ' rows',
  '第 ': 'Statement ',
  ' 条 · ': ' · ',
  ' 行 · ': ' rows · ',
}
