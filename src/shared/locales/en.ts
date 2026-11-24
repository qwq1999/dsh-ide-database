/**
 * English UI strings. Keys are the original Chinese source strings; this file
 * is pure data so the i18n core can import it without a cycle.
 */
import { enBackend } from './en-backend.js'
import { enDynamic } from './en-dynamic.js'
import { enShell } from './en-shell.js'
import { enTabs } from './en-tabs.js'
import { enViews } from './en-views.js'

/** Hand-maintained core entries; per-area dictionaries are merged below. */
const core: Record<string, string> = {
  // Shell / tab titles
  '数据库': 'Database',
  '数据表': 'Data Table',
  '查询控制台': 'SQL Console',
  '浏览和查询 MySQL、Oracle、达梦、OceanBase 与 Redis 数据源':
    'Browse and query MySQL, Oracle, Dameng, OceanBase and Redis data sources',

  // Shortcut scopes
  'SQL 编辑器': 'SQL Editor',
  '控制台结果区': 'Console Results',
  '数据表标签页': 'Data Table Tab',
  '数据源树': 'Data Source Tree',
  'Redis 命令框': 'Redis Command Box',

  // Shortcut descriptions
  '执行（有选中内容时只执行选中部分）': 'Run (selected text only when there is a selection)',
  '只执行光标所在的那条语句': 'Run only the statement at the caret',
  '补全表名、库名、列名与关键字': 'Complete tables, databases, columns and keywords',
  '把编辑器里的 SQL 存成 .sql 文件': 'Save editor SQL to a .sql file',
  '查看执行计划（不执行语句）': 'Show execution plan (without running the statement)',
  '注释或取消注释选中的行': 'Comment or uncomment the selected lines',
  '清空编辑器（不影响已拿到的结果）': 'Clear the editor (keeps the current result)',
  '格式化 SQL': 'Format SQL',
  '回看上一条执行过的语句': 'Recall the previously executed statement',
  '回看下一条执行过的语句': 'Recall the next executed statement',
  '跳到结果筛选框': 'Focus the result filter',
  '重新执行当前语句（不刷新页面）': 'Rerun the current statement (without reloading)',
  '跳到 WHERE 输入框': 'Focus the WHERE input',
  '只刷新当前页（重算总数）': 'Refresh only the current page (recount rows)',
  '跳到筛选框': 'Focus the filter input',
  '重读当前数据源的结构': 'Reload the current data source structure',
  '清空命令框': 'Clear the command box',

  // Update notice
  '数据源树现在会显示表注释': 'Table comments are now shown in the data source tree',
  '表名后面带着表注释，达梦、Oracle 与 MySQL 都能读到；行宽不够时注释随表名一起截断。不想看注释的话，可以在「设置 → 数据源」里关掉。':
    'Comments now follow table names and work with Dameng, Oracle and MySQL; they are truncated with the name when the row is narrow. Turn them off in Settings → Data Sources.',

  // Toolbar labels
  '新增': 'Add',
  '编辑': 'Edit',
  '刷新': 'Refresh',
  '删除': 'Delete',
  '筛选': 'Filter',
  '控制台': 'Console',
  '回收站': 'Trash',
  '设置': 'Settings',
  '更多操作': 'More Actions',
  '新增数据源': 'Add data source',
  '编辑选中的数据源': 'Edit the selected data source',
  '刷新选中的数据源': 'Refresh the selected data source',
  '删除选中的数据源': 'Delete the selected data source',
  '筛选库表': 'Filter databases and tables',

  // Console toolbar labels
  '取消': 'Cancel',
  '历史': 'History',
  '格式化': 'Format',
  '导入': 'Import',
  '保存': 'Save',
  '清空': 'Clear',
  '复制 SQL': 'Copy SQL',
  '执行计划': 'Explain Plan',
  '打开数据表': 'Open Data Table',
  '事务': 'Transaction',
  '提交': 'Commit',
  '回滚': 'Rollback',
  '导出': 'Export',

  // Shared UI chrome
  '查找{label}…': 'Find {label}…',
  '查找{label}': 'Find {label}',

  // Settings
  '界面语言': 'Interface Language',
  '语言': 'Language',
  '中文': 'Chinese',
  'English': 'English',
  '重启面板后完全生效': 'Fully effective after restarting the panel',
  '运行环境': 'Runtime',
  '重新下载 Java': 'Re-download Java',
  '下载 Java': 'Download Java',
  'Java 可执行文件': 'Java Executable',
  '留空时优先使用随包内置或已下载的 Java，再按 JAVA_HOME、PATH、常见 JDK 目录查找':
    'Leave empty to prefer bundled or downloaded Java, then search JAVA_HOME, PATH and common JDK directories',
  '下载的 Java 运行环境保存在数据目录的 jre 文件夹，随面板一起升级，不会影响系统已有的 JDK。':
    'Downloaded Java is kept in the jre folder of the data directory and upgrades with the panel; existing JDKs are untouched.',
  'JDBC 桥接器缺失，SQL 连接将不可用。运行 `npm run build:bridge` 后重试。':
    'JDBC bridge is missing and SQL connections will not work. Run `npm run build:bridge` and try again.',
  '未检测到 Java，关系型数据库驱动需要 Java 8 及以上运行环境。可点击右上角「下载 Java」自动安装。':
    'No Java found. Relational database drivers need Java 8 or newer. Use "Download Java" above to install it.',
  '查询与安全': 'Queries & Security',
  '返回行数上限': 'Row Limit',
  '面板与工具共用的硬上限': 'Hard limit shared by the panel and agent tools',
  '查询超时（秒）': 'Query Timeout (s)',
  '连接超时（秒）': 'Connection Timeout (s)',
  'Redis 单次扫描数量': 'Redis Scan Count',
  'Maven 镜像': 'Maven Mirror',
  '驱动 jar 下载源': 'Source for downloading driver jars',
  '阿里云镜像': 'Aliyun Mirror',
  '允许 Agent 工具执行写语句（仅非只读连接）': 'Allow agent tools to run write statements (non-read-only connections only)',
  '执行破坏性操作前需要二次确认': 'Require confirmation before destructive operations',
  '快捷键': 'Keyboard Shortcuts',
  '恢复默认': 'Reset to Default',
  '要带 Ctrl/⌘ 或 Alt，功能键（F1–F12）可以单独用': 'Include Ctrl/⌘ or Alt; function keys (F1–F12) may be used alone',
  '与「{name}」冲突': 'Conflicts with "{name}"',
  '{label} 的快捷键': 'Shortcut for {label}',
  '点一下再按新的组合键（Esc 取消，Delete 恢复默认）': 'Click, then press a new combination (Esc cancels, Delete resets)',
  '按下组合键…': 'Press keys…',
  '点一下组合键框，再按下新的组合键即可（Esc 取消，Delete 恢复这一项的默认）。组合键要带 Ctrl/⌘ 或 Alt，功能键可以单独用；同一区域里不能重复，改完点「保存」。':
    'Click a shortcut field and press a new combination (Esc cancels, Delete resets this one). Include Ctrl/⌘ or Alt; function keys may be used alone. Combinations must be unique within a scope. Click Save when done.',
  '数据源': 'Data Sources',
  '在数据源树的表名后显示表注释': 'Show table comments after table names in the data source tree',
  '默认开启。注释以更淡的颜色跟在表名后面，行宽不够时随表名一起截断。':
    'On by default. Comments follow the table name in a lighter colour and are truncated with it when space is tight.',
  '数据源工具栏': 'Data Source Toolbar',
  '数据源工具栏按钮的左右顺序；窗口太窄放不下时，末尾的按钮会收进「⋯」菜单。':
    'Left-to-right order of the data source toolbar buttons; buttons that do not fit move into the "⋯" menu.',
  '上移': 'Move Up',
  '下移': 'Move Down',
  '上移 {label}': 'Move {label} up',
  '下移 {label}': 'Move {label} down',
  '控制台工具栏': 'Console Toolbar',
  '控制台工具栏按钮的左右顺序；窗口太窄放不下时，末尾的按钮会收进「⋯」菜单。':
    'Left-to-right order of the console toolbar buttons; buttons that do not fit move into the "⋯" menu.',
  '输入字符后自动展开补全列表': 'Auto-show completions while typing',
  '默认开启。关闭后仍可按补全快捷键手动展开表名、列名建议。':
    'On by default. When disabled, press the completion shortcut to show table and column suggestions.',
  '预置驱动': 'Preset Drivers',
  '重新检测': 'Re-detect',
  '已就绪': 'Ready',
  '缺少驱动': 'Driver Missing',
  '未下载': 'Not Downloaded',
  '已安装': 'Installed',
  '下载': 'Download',
  '自定义驱动': 'Custom Drivers',
  '没有自定义驱动。若数据库不在预置列表中，可填写 Maven 坐标、驱动类与 JDBC URL 模板自行扩展。':
    'No custom drivers. If your database is not preset, add it with Maven coordinates, a driver class and a JDBC URL template.',
  '未配置 jar': 'No jar configured',
  '编辑 {label}': 'Edit {label}',
  '删除 {label}': 'Delete {label}',
  '正在下载驱动依赖…': 'Downloading driver dependencies…',
  '可用': 'Available',
  '未找到': 'Not Found',
  '未检测到 Java': 'No Java detected',
  '来源': 'Source',
  '路径': 'Path',
  '数据目录': 'Data Directory',
  'JDBC 桥': 'JDBC Bridge',
  '已构建': 'Built',
  '缺失': 'Missing',
  '版本': 'Version',
  '设置指定': 'Configured',
  '随包内置': 'Bundled',
  '已下载': 'Downloaded',
  '共 {n} 条': 'Total {n} rows',
  '清空排序': 'Clear sort',
  '加载插件状态失败：': 'Failed to load plugin status: ',
  ' · 已全部加载': ' · all loaded',
  ' · 条件已改，点「扫描」重新开始': ' · conditions changed; click "Scan" to restart',
  '例如 ./data/app.db': 'e.g. ./data/app.db',
  '复制一条把列名写全的 SELECT': 'Copy a SELECT with fully qualified column names',
  '（内置）': ' (built-in)',
  '（已下载）': ' (downloaded)',
  '切换后立即生效，并记住选择': 'Takes effect immediately; your choice is remembered',
  'DBMS_METADATA.GET_DDL 没有返回内容': 'DBMS_METADATA.GET_DDL returned no content',
  '可在 SQL 控制台查看定义。': 'You can view the definition in the SQL console.',
  'PostgreSQL 没有内置的建表语句查询，这张表是按结构重建的': 'PostgreSQL has no built-in CREATE TABLE lookup; this table was rebuilt from its structure',
  'SQL Server 没有内置的取建表语句的方法，这张表是按结构重建的': 'SQL Server has no built-in CREATE TABLE lookup; this table was rebuilt from its structure',
  'Redis 连接没有执行计划': 'Redis connections have no execution plan',
  '该操作只允许只读语句（SELECT/SHOW/DESCRIBE/EXPLAIN 等）': 'This operation allows read-only statements only (SELECT/SHOW/DESCRIBE/EXPLAIN, etc.)',
  '请打开连接或先在面板中确认执行。': 'Open a connection or confirm execution in the panel first.',
}

/** Full English dictionary: core plus the per-area translation modules. */
export const en: Record<string, string> = {
  ...core,
  ...enBackend,
  ...enDynamic,
  ...enShell,
  ...enTabs,
  ...enViews,
}
