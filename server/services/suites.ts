import type {
  McpServerItem,
  PluginItem,
  SuiteCategory,
  SuiteConsolidateSuggestion,
  SuiteItem,
  SuiteMemberItem,
  SuitePackagingStatus,
  SuiteRecommendation,
  SuitesResponse,
} from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { createBackup } from './backups.js';
import { listMcpServers, toggleMcpServer, togglePluginMcpServer } from './mcp.js';
import { findAgyCli, listPlugins, packPlugin, togglePlugin } from './plugins.js';
import { AppError } from './safety.js';
import { listSkills, togglePluginSkill, toggleSkill } from './skills.js';

interface FriendlyEntry {
  label: string;
  desc: string;
}

const FRIENDLY_PLUGIN_DESCRIPTIONS: Record<string, FriendlyEntry> = {
  'android-cli-plugin': {
    label: 'Android CLI 官方插件',
    desc: '安卓开发全套命令与模拟器投屏、Compose 界面预览能力包。',
  },
  'claude-md-management': {
    label: 'CLAUDE.md 项目记忆管理',
    desc: '自动体检、精简和更新项目说明文档，帮助 AI 记住项目约定。',
  },
  'code-review': {
    label: 'PR 代码自动审查',
    desc: '多视角自动审查代码提交与 Pull Request，过滤误报只留高置信度问题。',
  },
  'frontend-design': {
    label: '前端视觉设计大师',
    desc: '帮助 AI 拒绝千篇一律模板感，输出更有设计感的网页界面与排版。',
  },
  gmail: {
    label: 'Gmail 邮件助手',
    desc: '连接 Gmail 邮箱，在对话中直接查信、写草稿、发邮件与管理标签。',
  },
  'migrated-settings': {
    label: 'Claude Code 迁移总包',
    desc: '把原 Claude Code 环境中的办公/浏览器技能、MCP 与全局规则打包在一起。',
  },
  'skill-creator': {
    label: '技能制作与评测器',
    desc: '辅助编写新的 SKILL.md 技能包、跑测试集并优化触发准确率。',
  },
  swarm: {
    label: '蜂群多智能体协作 (内置)',
    desc: 'Antigravity 系统自带的多 Agent 分工协作组件，负责大任务并行拆解。',
  },
};

const FRIENDLY_DESCRIPTIONS: Record<string, FriendlyEntry> = {
  // MCP Servers
  rea: {
    label: 'REA 逆向工程引擎 (MCP)',
    desc: '重型分析服务（暴露 180+ 工具），覆盖二进制反编译、APK、Frida、抓包等。',
  },
  scrapling: {
    label: 'Scrapling 反爬抓取服务 (MCP)',
    desc: '自带隐身浏览器与会话请求能力，专治普通抓取失败的反爬/JS 渲染网站。',
  },
  'windows-mcp': {
    label: 'Windows 桌面操控 A (MCP)',
    desc: '通过 Python/uvx 控制 Windows 截图、窗口、鼠标点击、键盘与注册表。',
  },
  'desktop-control': {
    label: '桌面操控 B (MCP)',
    desc: '另一套基于 Node/npx 的桌面鼠键与窗口控制服务（与 windows-mcp 功能重叠）。',
  },
  playwright: {
    label: 'Playwright 浏览器自动化 (MCP)',
    desc: '操控无头/有头浏览器打开网页、填表点击、截图与抓取网络请求。',
  },
  dida365: {
    label: '滴答清单待办助手 (MCP)',
    desc: '对接滴答清单（Dida365），在对话里创建、查询、修改和完成待办任务。',
  },
  'blender-mcp': {
    label: 'Blender 3D 联动 (MCP)',
    desc: '连接本地 Blender 软件，读写场景对象、执行建模脚本与导入 3D 资产。',
  },
  'codex-image-bridge': {
    label: 'Codex 外部生图桥接 (MCP)',
    desc: '通过本地 Python 脚本把生图请求转发给外部 Codex/GPT 生图接口。',
  },

  // Office & PPT Skills
  officecli: {
    label: 'OfficeCLI 命令行引擎指南',
    desc: '教 AI 调用本地 officecli.exe 创建、检查和修改 Word/Excel/PPT 文档。',
  },
  'officecli-pptx': {
    label: 'PPT 演示文稿总规范',
    desc: '使用 officecli 制作标准演示文稿的排版网格、配色与质量检查流程。',
  },
  'officecli-pitch-deck': {
    label: '融资路演 Deck 专精版',
    desc: '针对 Seed/A/B 轮融资路演 PPT 的叙事结构与视觉规范。',
  },
  'morph-ppt': {
    label: 'PPT 平滑变形动画 (Morph)',
    desc: '制作跨页元素无缝移动、缩放、旋转的 Keynote 质感动画幻灯片。',
  },
  'morph-ppt-3d': {
    label: '3D 模型动画 PPT',
    desc: '在 Morph 动画 PPT 中嵌入 GLB 3D 模型并控制电影级运镜视角。',
  },
  'ppt-styles': {
    label: '26 套 PPT 视觉风格库',
    desc: '提供暗色科技、东方朱红、侘寂等 26 种预置配色与字体气质方案。',
  },
  'ppt-generation': {
    label: '生图型 PPT 生成器',
    desc: '为每页幻灯片生成整页配图并拼装成 PowerPoint 文件的工作流。',
  },
  'pptx-author': {
    label: 'Python-PPTX 代码生成',
    desc: '使用 python-pptx 无头脚本把 Excel 财务模型数据自动填入 PPT。',
  },
  'ppt-agent': {
    label: '全流程 HTML 演示助手',
    desc: '按专业设计公司流程（调研->大纲->策划稿->设计稿）生成 HTML 演示文稿。',
  },
  docx: {
    label: 'Word (.docx) 专家',
    desc: '读写、排版、替换内容及处理批注和修订，生成正式 Word 报告与公文。',
  },
  pdf: {
    label: 'PDF 文档工具箱',
    desc: '提取 PDF 文字与表格、合并拆分、旋转水印、填写表单及扫描件 OCR。',
  },
  'excel-analysis': {
    label: 'Excel 数据分析',
    desc: '分析现有表格数据、制作透视表与数据图表。',
  },
  'excel-author': {
    label: 'Excel 财务建模',
    desc: '使用 openpyxl 编写带公式、命名区间与平衡校验的专业财务表格。',
  },

  // Reverse & Automation Skills
  'reverse-engineer-anything': {
    label: 'REA 逆向全流程手册',
    desc: '配合 rea MCP 使用的方法论，指导逆向 APK、桌面程序、固件和抓包分析。',
  },
  'scrapling-official': {
    label: 'Scrapling 爬虫编写指南',
    desc: '配合 scrapling MCP 使用，教 AI 处理反爬站点或编写 Python 爬虫脚本。',
  },
  'computer-use': {
    label: 'Windows 桌面自动化指南',
    desc: '指导 AI 如何通过截屏、鼠标和键盘步骤安全地操作桌面窗口应用。',
  },
  'browser-use': {
    label: '浏览器交互测试指南',
    desc: '指导 AI 用 Playwright 填表、点击、截图与提取网页信息。',
  },
  'find-skills': {
    label: '技能发现助手',
    desc: '当需要扩展新能力时，帮助检索并发现可用的外部 Agent Skills。',
  },

  // Android & Gmail & Dev Skills
  'android-cli': {
    label: 'Android CLI 命令行指南',
    desc: '创建安卓项目、管理 SDK、在真机或模拟器上运行和调试应用。',
  },
  'android-device-hub': {
    label: 'Android 设备投屏中心',
    desc: '管理安卓虚拟机与连接电脑的实体手机屏幕镜像。',
  },
  'compose-preview': {
    label: 'Compose UI 实时预览',
    desc: '渲染 Jetpack Compose @Preview 界面并在侧边栏实时查看效果。',
  },
  gmail: {
    label: 'Gmail 邮件操作技能',
    desc: '使用内置 Go CLI 读取、搜索、回复、发送邮件与管理标签附件。',
  },
  'claude-md-improver': {
    label: 'CLAUDE.md 质量体检',
    desc: '扫描并评估项目记忆文档质量，给出精准优化。',
  },
  'revise-claude-md': {
    label: '会话记忆归档',
    desc: '把本次对话中踩过的坑和约定写回 CLAUDE.md 记忆文件。',
  },
  'code-review': {
    label: 'PR 代码审查流程',
    desc: '自动化检查 Pull Request 的潜在 Bug 与安全隐患。',
  },
  'skill-creator': {
    label: '技能制作与评测流',
    desc: '从零创建 SKILL.md、编写测试评估并优化触发描述。',
  },

  // Design Taste Skills
  'absence-audit': { label: '克制与减法审计', desc: '识别界面中被刻意省略的元素，评估设计的成熟度与克制感。' },
  'audience-translation': { label: '跨角色设计翻译', desc: '把同一条设计结论分别翻译给设计师、程序员和业务方听。' },
  'color-systems': { label: '色彩系统规范', desc: '建立主色、语义色与克制的调色盘角色，诊断配色混乱。' },
  'constraint-evaluation': { label: '约束条件评估', desc: '结合工期、预算和团队规模客观评价一个设计方案的好坏。' },
  'consumption-discipline': { label: '审美输入习惯', desc: '建立跨领域的高质量视觉参考摄入习惯，避免审美变窄。' },
  'craft-signals': { label: '工艺细节信号', desc: '检查对齐、圆角、状态覆盖等决定产品精致度的微末细节。' },
  'critique-vocabulary': { label: '精准评审词汇', desc: '禁用空泛形容词，用客观可执行的专业词汇描述视觉问题。' },
  'cross-domain-seeing': { label: '跨界视觉观察', desc: '从建筑、服装、电影和工业设计里提炼屏幕界面设计原则。' },
  'cross-pollination': { label: '跨学科灵感融合', desc: '横向吸收物理空间与实体产品灵感，拓宽界面表达边界。' },
  'daily-routines': { label: '每日 15 分钟审美练习', desc: '周一到周五的短时审美观察训练计划。' },
  'decision-tracing': { label: '设计决策反推', desc: '逆向拆解优秀产品为什么这样设计，从表象推导出底层考量。' },
  'design-critique': { label: '结构化设计走查', desc: '按照“现象 -> 原则 -> 提问”的框架组织界面评审。' },
  'design-ranking': { label: '多方案优劣排序', desc: '剥离个人喜好，用客观维度给多个设计稿排出优先级。' },
  'design-rationale': { label: '设计方案自辩', desc: '用逻辑和证据向质疑方讲清楚为什么必须采用当前设计。' },
  'detail-observation': { label: '微观像素级观察', desc: '逐项盘点字号阶梯、间距节奏、边框与交互态覆盖率。' },
  'field-notes': { label: '产品田野笔记', desc: '把对真实产品的审美观察整理成可复用的结构化案例笔记。' },
  'flow-patterns': { label: '任务流与渐进披露', desc: '设计多步骤向导、新手引导与信息出现节奏，防止用户迷路。' },
  'hierarchy-principles': { label: '视觉层次与视线引导', desc: '控制对比度和信息权重，决定用户第一眼和下一眼看哪里。' },
  'learning-by-making': { label: '快速出稿打磨法', desc: '通过高频试错与迭代缩小审美与产出的差距。' },
  'library-architecture': { label: '灵感参考库架构', desc: '搭建能在 60 秒内精准检索到对口参考的设计资料库。' },
  'motion-design': { label: '动效沟通原则', desc: '确保动画服务于反馈、定位或强调，砍掉无意义炫技动画。' },
  'principle-tagging': { label: '按原理归档参考', desc: '按设计原理而非表面画风给素材打标签，提升复查效率。' },
  'quality-checklist': { label: '上线前质量清单', desc: '从层次、字体、色彩、空间和系统一致性做全面交付体检。' },
  'screenshot-surgery': { label: '界面解剖标注', desc: '拆解任意界面的栅格、留白比例与视觉张力点。' },
  'self-assessment': { label: '设计能力自测', desc: '从六个维度诊断当前界面审美或体验短板。' },
  'spatial-rhythm': { label: '空间留白与密度', desc: '调整间距与呼吸感，解决界面拥挤或空洞失衡的问题。' },
  'system-deconstruction': { label: '设计系统拆解', desc: '分析成熟产品如何靠 token 和组件规范保持规模化一致。' },
  'taste-as-strategy': { label: '审美作为产品壁垒', desc: '在功能趋同的情况下，用体验与品味建立差异化护城河。' },
  'taste-gap': { label: '审美落差突破指南', desc: '应对“眼高手低”创作瓶颈期的实用进阶思路。' },
  'taste-vs-trends': { label: '经典原则 vs 短暂潮流', desc: '区分经得起时间检验的底层设计与一两年就过时的网红样式。' },
  'teaching-taste': { label: '团队审美培养方法', desc: '引导他人建立独立审美判断，而不是强加个人风格。' },
  'timing-feedback': { label: '交互响应与反馈速度', desc: '控制加载态、瞬时反馈与等待提示，让软件用起来干脆跟手。' },
  'tradeoff-assessment': { label: '设计取舍评估', desc: '明确当前方案优先保住了什么、牺牲了什么，取舍是否值得。' },
  'type-as-signal': { label: '字体细节品味诊断', desc: '通过字重、字号对比与行高判断一个界面的专业完成度。' },
  'type-selection': { label: '字体选型指南', desc: '根据产品气质与阅读场景挑字体，而非盲目跟风。' },
  'type-systems': { label: '字体排版系统', desc: '构建协调的字阶、字重、行高与字距规范。' },
  'version-archaeology': { label: '产品改版演进考古', desc: '对比历史版本变化，找出跨改版周期保留下来的核心设计决策。' },
  'visual-audit': { label: '10 秒快速视觉审计', desc: '快速扫描任意页面，几秒内指出亮点与最刺眼的排版问题。' },
  'written-critique': { label: '异步书面设计评审', desc: '写出无需反复追问就能直接照着改的清晰评审意见。' },
};

interface SuiteBlueprint {
  id: string;
  title: string;
  tagline: string;
  summary: string;
  whenToUse: string;
  recommendation: SuiteRecommendation;
  recommendationLabel: string;
  category: SuiteCategory;
  colorToken: string;
  cliDeps: string[];
  pluginDirs?: string[];
  skillNames?: string[];
  mcpNames?: string[];
  includeBuiltinPlugins?: boolean;
  consolidateSuggestion?: {
    suggestedDirName: string;
    suggestedDisplayName: string;
    description: string;
  };
}

const SUITE_BLUEPRINTS: SuiteBlueprint[] = [
  {
    id: 'office-ppt-suite',
    title: 'Office 与 PPT 办公全家桶',
    tagline: '做 PPT、Word、Excel、PDF 办公文档的全套技能',
    summary:
      '包含高颜值 PPT 制作（含平滑 Morph 动画、3D 模型与 26 套风格库）、Word 公文排版、Excel 财务建模与数据分析、PDF 提取合并，以及底层 officecli 命令行指南。',
    whenToUse:
      '需要做汇报 PPT、处理 Word/Excel/PDF 时开启；平时纯写代码时可随时关闭（各技能均支持独立热插拔，不会影响同包其他工具）。',
    recommendation: 'on-demand',
    recommendationLabel: '办公做 PPT 时开启',
    category: 'office',
    colorToken: 'var(--tile-backups)',
    cliDeps: ['officecli 命令行引擎', 'Python（python-pptx / openpyxl）'],
    skillNames: [
      'officecli',
      'officecli-pptx',
      'officecli-pitch-deck',
      'morph-ppt',
      'morph-ppt-3d',
      'ppt-styles',
      'ppt-generation',
      'pptx-author',
      'ppt-agent',
      'docx',
      'pdf',
      'excel-analysis',
      'excel-author',
    ],
    consolidateSuggestion: {
      suggestedDirName: 'office-ppt-extras',
      suggestedDisplayName: 'Office & PPT 独立技能包',
      description: '整合散装的 officecli 与 ppt-agent，方便一键开关办公演示能力。',
    },
  },
  {
    id: 'rea-reverse-suite',
    title: 'REA 逆向工程工具箱',
    tagline: '反编译、APK/EXE 剖析、Frida 调试与抓包分析',
    summary:
      '将底层 rea MCP 服务与 reverse-engineer-anything 使用手册集合在一起：支持桌面程序、安卓 APK、Electron/JS 包、固件及抓包文件的深度逆向与动态调试。',
    whenToUse:
      '属于重型专业工具（仅 MCP 工具就暴露超过 180 个）。日常不做逆向分析时建议先热拔出收进保险箱，让 AI 工具列表更轻量清爽；需要逆向时一键插回即可。',
    recommendation: 'on-demand',
    recommendationLabel: '重型 · 不用逆向建议先拔',
    category: 'reverse',
    colorToken: 'var(--tile-mcp)',
    cliDeps: ['rea.mjs（Node 逆向分析引擎）'],
    skillNames: ['reverse-engineer-anything'],
    mcpNames: ['rea'],
    consolidateSuggestion: {
      suggestedDirName: 'rea-reverse-kit',
      suggestedDisplayName: 'REA 逆向工程套件',
      description: '将 rea MCP 服务与逆向手册打包成单一可开关插件。',
    },
  },
  {
    id: 'design-taste-suite',
    title: 'UI 审美与前端设计智囊团',
    tagline: '39 个设计品味方法论 + 前端设计插件一站归拢',
    summary:
      '涵盖配色系统、排版字阶、视觉层次、留白节奏、动效克制、10 秒视觉审计与设计评审话术，并结合 frontend-design 插件让 AI 写出更有审美的界面。',
    whenToUse:
      '做网页、App 界面美化或 UI 评审时开启；平时只写后端或纯逻辑时可一键收进保险箱，技能列表瞬间精简近四十项。',
    recommendation: 'on-demand',
    recommendationLabel: '多技能合一 · 做界面时开',
    category: 'design',
    colorToken: 'var(--tile-skills)',
    cliDeps: [],
    pluginDirs: ['frontend-design'],
    skillNames: [
      'absence-audit',
      'audience-translation',
      'color-systems',
      'constraint-evaluation',
      'consumption-discipline',
      'craft-signals',
      'critique-vocabulary',
      'cross-domain-seeing',
      'cross-pollination',
      'daily-routines',
      'decision-tracing',
      'design-critique',
      'design-ranking',
      'design-rationale',
      'detail-observation',
      'field-notes',
      'flow-patterns',
      'hierarchy-principles',
      'learning-by-making',
      'library-architecture',
      'motion-design',
      'principle-tagging',
      'quality-checklist',
      'screenshot-surgery',
      'self-assessment',
      'spatial-rhythm',
      'system-deconstruction',
      'taste-as-strategy',
      'taste-gap',
      'taste-vs-trends',
      'teaching-taste',
      'timing-feedback',
      'tradeoff-assessment',
      'type-as-signal',
      'type-selection',
      'type-systems',
      'version-archaeology',
      'visual-audit',
      'written-critique',
    ],
    consolidateSuggestion: {
      suggestedDirName: 'design-taste-library',
      suggestedDisplayName: 'UI 设计品味智囊库',
      description: '将散装的 39 个设计品味与 UI 审计技能归拢为统一插件包。',
    },
  },
  {
    id: 'desktop-control-suite',
    title: 'Windows 桌面自动操控',
    tagline: '让 AI 看屏幕、点鼠标、敲键盘操作桌面软件',
    summary:
      '把截屏、鼠标点击、键盘输入、窗口切换等桌面自动化能力集合在一起。当前本机同时装有 windows-mcp 和 desktop-control 两套功能高度重叠的服务。',
    whenToUse:
      '需要让 AI 代操作电脑桌面软件时开启；建议点开右侧清单按需只保留其中一套桌面 MCP，不用时整组拔掉更安全省资源。',
    recommendation: 'redundant',
    recommendationLabel: '有重叠 · 按需开启',
    category: 'automation',
    colorToken: 'var(--tile-import)',
    cliDeps: ['uvx (windows-mcp)', 'npx (desktop-control)'],
    skillNames: ['computer-use'],
    mcpNames: ['windows-mcp', 'desktop-control'],
    consolidateSuggestion: {
      suggestedDirName: 'windows-desktop-kit',
      suggestedDisplayName: 'Windows 桌面操控套件',
      description: '聚合桌面控制 MCP 与 computer-use 操作指南。',
    },
  },
  {
    id: 'scrapling-suite',
    title: 'Scrapling 反爬网页抓取',
    tagline: '隐身浏览器渲染、防反爬抓取与爬虫编写',
    summary:
      '将 scrapling 抓取服务和 scrapling-official 技能合为一体：当普通读取网页失败或遇到 JS 渲染/反爬时，用于抓取正文、监听接口或生成爬虫代码。',
    whenToUse:
      '需要爬取网页数据或写采集脚本时开启；不做采集时热拔出可减少常驻工具开销。',
    recommendation: 'on-demand',
    recommendationLabel: '网页抓取时开启',
    category: 'automation',
    colorToken: 'var(--tile-skills-3)',
    cliDeps: ['scrapling-mcp.exe'],
    skillNames: ['scrapling-official'],
    mcpNames: ['scrapling'],
    consolidateSuggestion: {
      suggestedDirName: 'scrapling-kit',
      suggestedDisplayName: 'Scrapling 网页抓取套件',
      description: '将 scrapling MCP 服务与爬虫技能合并为独立插件。',
    },
  },
  {
    id: 'browser-productivity-suite',
    title: '浏览器测试与滴答清单',
    tagline: '网页自动化操作、滴答清单待办管理与找技能',
    summary:
      '来自迁移插件 migrated-settings 的实用工具集合：Playwright + browser-use 用于网页测试与填表截图，dida365 对接滴答清单管理日程待办，find-skills 用于寻找新技能。',
    whenToUse:
      '需要管理滴答清单待办或做网页自动化测试时开启；不用时也可一键整组热拔出（不会误关同迁移包里的 PPT/办公技能）。',
    recommendation: 'keep-on',
    recommendationLabel: '日常效率工具',
    category: 'automation',
    colorToken: 'var(--tile-plugins)',
    cliDeps: ['Playwright 浏览器驱动'],
    skillNames: ['browser-use', 'find-skills'],
    mcpNames: ['playwright', 'dida365'],
  },
  {
    id: 'blender-3d-suite',
    title: 'Blender 3D 建模联动',
    tagline: '直接操控本地 Blender 建模、改场景与导资产',
    summary:
      '通过 MCP 桥接电脑里的 Blender 软件，让 AI 读取场景树、执行 Blender Python 建模脚本、生成与导入 3D 资产。',
    whenToUse:
      '仅在打开 Blender 做 3D 创作时需要开启，平时建议先关闭收进保险箱。',
    recommendation: 'on-demand',
    recommendationLabel: '用 Blender 时开启',
    category: 'creative3d',
    colorToken: 'var(--tile-wine)',
    cliDeps: ['uvx (mcp-for-blender)', 'Blender 插件服务端'],
    mcpNames: ['blender-mcp'],
  },
  {
    id: 'codex-image-suite',
    title: 'Codex 外部生图桥接',
    tagline: '通过本地脚本桥接外部 GPT/Codex 生成图片',
    summary:
      '提供一个本地 Python MCP 桥接服务，将图片生成请求转发给外部 Codex/GPT 生图接口。',
    whenToUse:
      '如果你平时不想使用 GPT 生图，可直接一键拔出暂存进保险箱，既安全又随时可恢复。',
    recommendation: 'optional',
    recommendationLabel: '不用建议关闭',
    category: 'creative3d',
    colorToken: 'var(--tile-rules-2)',
    cliDeps: ['Python 3.14 (codex_image_bridge.py)'],
    mcpNames: ['codex-image-bridge'],
  },
  {
    id: 'android-dev-suite',
    title: 'Android 安卓开发套件',
    tagline: '安卓模拟器管理、真机投屏与 Compose 预览',
    summary:
      '官方 Android 开发插件包，内置 android-cli、设备投屏中心（Device Hub）和 Jetpack Compose 界面预览三项技能。',
    whenToUse:
      '开发或调试安卓应用时开启；不做安卓开发时随时热拔出。',
    recommendation: 'on-demand',
    recommendationLabel: '做安卓开发时开启',
    category: 'dev',
    colorToken: 'var(--tile-skills-2)',
    cliDeps: ['android CLI', 'ADB'],
    pluginDirs: ['android-cli-plugin'],
  },
  {
    id: 'gmail-suite',
    title: 'Gmail 邮件助手',
    tagline: '在对话里收发、搜索与整理 Gmail 邮件',
    summary:
      '官方 Gmail 插件：支持检索收件箱、阅读正文、下载附件、起草与发送邮件以及管理标签。',
    whenToUse: '需要让 AI 协助查收或整理 Gmail 邮箱时开启。',
    recommendation: 'keep-on',
    recommendationLabel: '常用通信助手',
    category: 'communication',
    colorToken: 'var(--tile-mcp-2)',
    cliDeps: ['Gmail Go CLI'],
    pluginDirs: ['gmail'],
  },
  {
    id: 'dev-workflow-suite',
    title: '代码审查与项目记忆套件',
    tagline: 'PR 自动审代码、维护项目记忆文档、制作新技能',
    summary:
      '聚合了 3 个轻量级开发辅助插件：code-review 自动排查代码问题，claude-md-management 维护项目说明记忆，skill-creator 指导制作和测试新技能。',
    whenToUse: '纯文档/命令指导型插件，不占后台进程，日常开发建议常开。',
    recommendation: 'keep-on',
    recommendationLabel: '轻量 · 建议常开',
    category: 'dev',
    colorToken: 'var(--tile-plugins-2)',
    cliDeps: [],
    pluginDirs: ['code-review', 'claude-md-management', 'skill-creator'],
  },
  {
    id: 'system-builtin-suite',
    title: '系统内置蜂群协作 (Swarm)',
    tagline: 'Antigravity 系统自带的多智能体协作插件',
    summary: '系统内置的多 Agent 分工协作组件，不可卸载，但支持随时热开关。',
    whenToUse: '需要多智能体并行拆解大工程时使用，平时按需保留开启即可。',
    recommendation: 'keep-on',
    recommendationLabel: '系统内置',
    category: 'dev',
    colorToken: 'var(--tile-builtin)',
    cliDeps: [],
    includeBuiltinPlugins: true,
  },
];

function getFriendlyInfo(name: string, fallbackDesc: string, kind: 'plugin' | 'item' = 'item'): FriendlyEntry {
  if (kind === 'plugin' && FRIENDLY_PLUGIN_DESCRIPTIONS[name]) {
    return FRIENDLY_PLUGIN_DESCRIPTIONS[name];
  }
  if (FRIENDLY_DESCRIPTIONS[name]) {
    return FRIENDLY_DESCRIPTIONS[name];
  }
  if (FRIENDLY_PLUGIN_DESCRIPTIONS[name]) {
    return FRIENDLY_PLUGIN_DESCRIPTIONS[name];
  }
  return {
    label: name,
    desc: fallbackDesc || '暂无简要说明，可点击原始插件或技能页查看详情。',
  };
}

function derivePackaging(members: SuiteMemberItem[]): {
  status: SuitePackagingStatus;
  label: string;
} {
  const hasBuiltin = members.some((m) => m.source === 'builtin');
  if (hasBuiltin && members.every((m) => m.source === 'builtin' || m.source === 'plugin')) {
    return { status: 'builtin-plugin', label: '系统内置插件' };
  }
  const hasPlugin = members.some((m) => m.kind === 'plugin' || m.source === 'plugin');
  const hasLoose = members.some((m) => m.source === 'standalone' || m.source === 'global');

  if (hasPlugin && !hasLoose) {
    return { status: 'native-plugin', label: '标准插件包' };
  }
  if (hasPlugin && hasLoose) {
    return { status: 'mixed', label: '插件 + 散装混合' };
  }
  if (members.length === 1 && members[0].kind === 'mcp') {
    return { status: 'single-mcp', label: '独立 MCP 服务' };
  }
  return { status: 'loose-bundle', label: '散装组合 (可打包)' };
}

function buildSuiteHotPlugEffect(members: SuiteMemberItem[]): string {
  const hasMcp = members.some((m) => m.kind === 'mcp');
  const hasSkillOrPlugin = members.some((m) => m.kind === 'skill' || m.kind === 'plugin');
  if (hasMcp && hasSkillOrPlugin) {
    return '技能与插件下轮对话即生效；MCP 工具需新开会话刷新';
  }
  if (hasMcp) {
    return '关闭即无损移入保险箱；新开会话刷新可用 MCP 工具';
  }
  return '即插即用 · 下轮对话直接生效，无需重启软件';
}

export async function listSuites(scope: ResolvedScope): Promise<SuitesResponse> {
  const [plugins, skills, mcpRes, agyCli] = await Promise.all([
    listPlugins(scope),
    listSkills(scope),
    listMcpServers(scope),
    findAgyCli(),
  ]);
  const mcps = mcpRes.items;

  // Determine which plugins are split across multiple suites (e.g. migrated-settings)
  const pluginSuiteRefs = new Map<string, Set<string>>();
  for (const bp of SUITE_BLUEPRINTS) {
    for (const pdir of bp.pluginDirs ?? []) {
      if (!pluginSuiteRefs.has(pdir)) pluginSuiteRefs.set(pdir, new Set());
      pluginSuiteRefs.get(pdir)!.add(bp.id);
    }
    for (const sName of bp.skillNames ?? []) {
      const sk = skills.find((s) => s.source === 'plugin' && (s.dirName === sName || s.name === sName));
      if (sk?.pluginDir) {
        if (!pluginSuiteRefs.has(sk.pluginDir)) pluginSuiteRefs.set(sk.pluginDir, new Set());
        pluginSuiteRefs.get(sk.pluginDir)!.add(bp.id);
      }
    }
    for (const mName of bp.mcpNames ?? []) {
      const mc = mcps.find((m) => m.source === 'plugin' && m.name === mName);
      if (mc?.pluginDir) {
        if (!pluginSuiteRefs.has(mc.pluginDir)) pluginSuiteRefs.set(mc.pluginDir, new Set());
        pluginSuiteRefs.get(mc.pluginDir)!.add(bp.id);
      }
    }
  }

  const sharedPlugins = new Set<string>();
  for (const [pdir, suiteSet] of pluginSuiteRefs.entries()) {
    const ownedDirectly = SUITE_BLUEPRINTS.some((bp) => bp.pluginDirs?.includes(pdir));
    if (suiteSet.size > 1 && !ownedDirectly) {
      sharedPlugins.add(pdir);
    }
  }

  const matchedPluginDirs = new Set<string>();
  const matchedSkillKeys = new Set<string>();
  const matchedMcpKeys = new Set<string>();

  const skillKey = (s: { source: string; pluginDir?: string; dirName: string }) =>
    `${s.source}:${s.pluginDir || ''}:${s.dirName}`;
  const mcpKey = (m: McpServerItem) => `${m.source}:${m.pluginDir || ''}:${m.name}`;

  const items: SuiteItem[] = [];

  for (const bp of SUITE_BLUEPRINTS) {
    const members: SuiteMemberItem[] = [];
    const suiteSharedPlugins = new Set<string>();

    // 1. Owned plugins
    const ownedPlugins = plugins.filter((p) => {
      if (bp.includeBuiltinPlugins && p.isBuiltin) return true;
      if (bp.pluginDirs?.includes(p.dirName)) return true;
      return false;
    });

    for (const p of ownedPlugins) {
      matchedPluginDirs.add(p.dirName);
      const info = getFriendlyInfo(p.dirName, p.description || '', 'plugin');
      members.push({
        kind: 'plugin',
        id: p.dirName,
        name: p.displayName || p.name,
        friendlyLabel: info.label,
        friendlyDesc: info.desc,
        source: p.isBuiltin ? 'builtin' : 'plugin',
        pluginDir: p.dirName,
        enabled: p.enabled,
        canToggleIndividually: true,
      });

      // List bundled skills & MCPs inside owned plugin for full beginner visibility
      for (const ps of p.skills) {
        const sDir = ps.dirName === '.' ? p.dirName : ps.dirName;
        const matchedSk = skills.find(
          (s) => s.source === 'plugin' && s.pluginDir === p.dirName && s.dirName === sDir,
        );
        if (matchedSk) matchedSkillKeys.add(skillKey(matchedSk));
        const sInfo = getFriendlyInfo(sDir, ps.description);
        members.push({
          kind: 'skill',
          id: sDir,
          name: ps.name,
          friendlyLabel: sInfo.label,
          friendlyDesc: sInfo.desc,
          source: 'plugin',
          pluginDir: p.dirName,
          enabled: p.enabled,
          canToggleIndividually: false,
          sharedPluginWarning: `随插件 ${p.displayName || p.name} 整包开关`,
        });
      }
    }

    // 2. Matched skills (standalone or inside shared plugins)
    for (const targetName of bp.skillNames ?? []) {
      const candidates = skills.filter(
        (s) => s.dirName === targetName || s.name === targetName,
      );
      for (const s of candidates) {
        const k = skillKey(s);
        if (matchedSkillKeys.has(k)) continue;
        matchedSkillKeys.add(k);

        const isSharedPlugin = Boolean(s.source === 'plugin' && s.pluginDir && sharedPlugins.has(s.pluginDir));
        const parentPlugin = s.pluginDir ? plugins.find((p) => p.dirName === s.pluginDir) : undefined;
        const canHotPlugPluginItem = Boolean(isSharedPlugin && parentPlugin && !parentPlugin.isBuiltin);
        if (isSharedPlugin && s.pluginDir && !canHotPlugPluginItem) {
          suiteSharedPlugins.add(s.pluginDir);
        }
        const info = getFriendlyInfo(s.dirName, s.description);
        members.push({
          kind: 'skill',
          id: s.dirName,
          name: s.name,
          friendlyLabel: info.label,
          friendlyDesc: info.desc,
          source: s.source,
          pluginDir: s.pluginDir,
          enabled: s.enabled,
          canToggleIndividually: s.source === 'standalone' || canHotPlugPluginItem,
          sharedPluginWarning: canHotPlugPluginItem
            ? `独立热插拔（原位于迁移包 ${s.pluginDir}，开关不影响同包其他工具）`
            : isSharedPlugin
            ? `当前与其它能力共存在迁移总包 ${s.pluginDir} 内`
            : s.pluginDir
            ? `随插件 ${s.pluginDir} 整包控制`
            : undefined,
        });
      }
    }

    // 3. Matched MCPs (global or inside shared plugins)
    for (const targetMcp of bp.mcpNames ?? []) {
      const candidates = mcps.filter((m) => m.name === targetMcp);
      for (const m of candidates) {
        const k = mcpKey(m);
        if (matchedMcpKeys.has(k)) continue;
        matchedMcpKeys.add(k);

        const isSharedPlugin = Boolean(m.source === 'plugin' && m.pluginDir && sharedPlugins.has(m.pluginDir));
        const parentPlugin = m.pluginDir ? plugins.find((p) => p.dirName === m.pluginDir) : undefined;
        const canHotPlugPluginItem = Boolean(isSharedPlugin && parentPlugin && !parentPlugin.isBuiltin);
        if (isSharedPlugin && m.pluginDir && !canHotPlugPluginItem) {
          suiteSharedPlugins.add(m.pluginDir);
        }
        const info = getFriendlyInfo(
          m.name,
          m.command ? `${m.command} ${(m.args || []).join(' ')}` : m.url || '',
        );
        members.push({
          kind: 'mcp',
          id: m.name,
          name: m.name,
          friendlyLabel: info.label,
          friendlyDesc: info.desc,
          source: m.source,
          pluginDir: m.pluginDir,
          enabled: m.enabled,
          canToggleIndividually: m.source === 'global' || canHotPlugPluginItem,
          sharedPluginWarning: canHotPlugPluginItem
            ? `独立热插拔（原位于迁移包 ${m.pluginDir}，开关不影响同包其他工具）`
            : isSharedPlugin
            ? `当前与其它能力共存在迁移总包 ${m.pluginDir} 内`
            : m.pluginDir
            ? `随插件 ${m.pluginDir} 整包控制`
            : undefined,
        });
      }
    }

    if (members.length === 0) continue;

    items.push(buildSuiteItem(bp, members, Array.from(suiteSharedPlugins), plugins));
  }

  // Dynamic suites for any unmatched user plugins (including newly consolidated suites)
  for (const p of plugins) {
    if (matchedPluginDirs.has(p.dirName) || sharedPlugins.has(p.dirName)) continue;
    const info = getFriendlyInfo(p.dirName, p.description || '', 'plugin');
    const members: SuiteMemberItem[] = [
      {
        kind: 'plugin',
        id: p.dirName,
        name: p.displayName || p.name,
        friendlyLabel: info.label,
        friendlyDesc: info.desc,
        source: p.isBuiltin ? 'builtin' : 'plugin',
        pluginDir: p.dirName,
        enabled: p.enabled,
        canToggleIndividually: true,
      },
    ];
    for (const ps of p.skills) {
      const sDir = ps.dirName === '.' ? p.dirName : ps.dirName;
      const matchedSk = skills.find(
        (s) => s.source === 'plugin' && s.pluginDir === p.dirName && s.dirName === sDir,
      );
      if (matchedSk) matchedSkillKeys.add(skillKey(matchedSk));
      const sInfo = getFriendlyInfo(sDir, ps.description);
      members.push({
        kind: 'skill',
        id: sDir,
        name: ps.name,
        friendlyLabel: sInfo.label,
        friendlyDesc: sInfo.desc,
        source: 'plugin',
        pluginDir: p.dirName,
        enabled: p.enabled,
        canToggleIndividually: false,
        sharedPluginWarning: `随插件 ${p.displayName || p.name} 整包开关`,
      });
    }
    for (const mName of p.mcpServers) {
      const matchedMc = mcps.find((m) => m.source === 'plugin' && m.pluginDir === p.dirName && m.name === mName);
      if (matchedMc) matchedMcpKeys.add(mcpKey(matchedMc));
      const mInfo = getFriendlyInfo(mName, `来自插件 ${p.displayName || p.name}`);
      members.push({
        kind: 'mcp',
        id: mName,
        name: mName,
        friendlyLabel: mInfo.label,
        friendlyDesc: mInfo.desc,
        source: 'plugin',
        pluginDir: p.dirName,
        enabled: p.enabled,
        canToggleIndividually: false,
        sharedPluginWarning: `随插件 ${p.displayName || p.name} 整包开关`,
      });
    }

    items.push(
      buildSuiteItem(
        {
          id: `plugin-${p.dirName}`,
          title: p.displayName || p.name,
          tagline: p.description || '已打包的独立插件能力套件',
          summary:
            p.description ||
            `该套件已打包为标准 Antigravity 插件 (${p.dirName})，支持一键整组热插拔开关。`,
          whenToUse: '作为标准插件包使用，需要时打开开关即可立即生效。',
          recommendation: 'on-demand',
          recommendationLabel: '标准插件包',
          category: 'other',
          colorToken: 'var(--tile-plugins-3)',
          cliDeps: [],
        },
        members,
        [],
        plugins,
      ),
    );
  }

  // Catch-all for any unmatched standalone skills or global MCPs
  const miscMembers: SuiteMemberItem[] = [];
  for (const s of skills) {
    if (s.source !== 'standalone') continue;
    if (matchedSkillKeys.has(skillKey(s))) continue;
    const info = getFriendlyInfo(s.dirName, s.description);
    miscMembers.push({
      kind: 'skill',
      id: s.dirName,
      name: s.name,
      friendlyLabel: info.label,
      friendlyDesc: info.desc,
      source: 'standalone',
      enabled: s.enabled,
      canToggleIndividually: true,
    });
  }
  for (const m of mcps) {
    if (m.source !== 'global') continue;
    if (matchedMcpKeys.has(mcpKey(m))) continue;
    const info = getFriendlyInfo(
      m.name,
      m.command ? `${m.command} ${(m.args || []).join(' ')}` : m.url || '',
    );
    miscMembers.push({
      kind: 'mcp',
      id: m.name,
      name: m.name,
      friendlyLabel: info.label,
      friendlyDesc: info.desc,
      source: 'global',
      enabled: m.enabled,
      canToggleIndividually: true,
    });
  }

  if (miscMembers.length > 0) {
    items.push(
      buildSuiteItem(
        {
          id: 'custom-misc-suite',
          title: '其他自定义技能与服务',
          tagline: '未归类的散装技能或外部 MCP 服务',
          summary: '汇总用户后续自行新增或导入的自定义技能与独立 MCP 服务，支持直接在此热插拔。',
          whenToUse: '按个人实际需要逐项或整组开关即可。',
          recommendation: 'optional',
          recommendationLabel: '自定义项',
          category: 'other',
          colorToken: 'var(--tile-import)',
          cliDeps: [],
        },
        miscMembers,
        [],
        plugins,
      ),
    );
  }

  return {
    items,
    hotPlugGuide: {
      agyAvailable: agyCli.available,
      agyPath: agyCli.path,
    },
  };
}

function buildSuiteItem(
  bp: Pick<
    SuiteBlueprint,
    | 'id'
    | 'title'
    | 'tagline'
    | 'summary'
    | 'whenToUse'
    | 'recommendation'
    | 'recommendationLabel'
    | 'category'
    | 'colorToken'
    | 'cliDeps'
    | 'consolidateSuggestion'
  >,
  members: SuiteMemberItem[],
  sharedPluginDirs: string[],
  allPlugins: PluginItem[],
): SuiteItem {
  const totalCount = members.length;
  const enabledCount = members.filter((m) => m.enabled).length;
  const toggleableMembers = members.filter((m) => m.canToggleIndividually);
  const toggleableEnabled = toggleableMembers.filter((m) => m.enabled).length;

  let status: SuiteItem['status'];
  if (enabledCount === 0) {
    status = 'inactive';
  } else if (enabledCount === totalCount) {
    status = 'active';
  } else {
    status = 'partial';
  }

  const packaging = derivePackaging(members);

  const looseSkills = members
    .filter((m) => m.kind === 'skill' && m.source === 'standalone')
    .map((m) => m.id);
  const looseMcps = members
    .filter((m) => m.kind === 'mcp' && m.source === 'global')
    .map((m) => m.id);

  let consolidateSuggestion: SuiteConsolidateSuggestion | undefined;
  let canConsolidate = false;

  if (bp.consolidateSuggestion && looseSkills.length + looseMcps.length >= 2) {
    const dirExists = allPlugins.some((p) => p.dirName === bp.consolidateSuggestion!.suggestedDirName);
    if (!dirExists) {
      canConsolidate = true;
      consolidateSuggestion = {
        suggestedDirName: bp.consolidateSuggestion.suggestedDirName,
        suggestedDisplayName: bp.consolidateSuggestion.suggestedDisplayName,
        description: bp.consolidateSuggestion.description,
        skillDirs: looseSkills,
        mcpNames: looseMcps,
        ruleFiles: [],
      };
    }
  }

  return {
    id: bp.id,
    title: bp.title,
    tagline: bp.tagline,
    summary: bp.summary,
    whenToUse: bp.whenToUse,
    recommendation: bp.recommendation,
    recommendationLabel: bp.recommendationLabel,
    category: bp.category,
    colorToken: bp.colorToken,
    cliDeps: bp.cliDeps,
    hotPlugEffect: buildSuiteHotPlugEffect(members),
    packagingStatus: packaging.status,
    packagingLabel: packaging.label,
    status,
    enabledCount,
    totalCount,
    toggleableCount: toggleableMembers.length,
    hasSharedPluginMembers: sharedPluginDirs.length > 0,
    sharedPluginDirs,
    canConsolidate,
    consolidateSuggestion,
    members,
  };
}

export async function toggleSuite(
  scope: ResolvedScope,
  suiteId: string,
  enabled: boolean,
): Promise<{
  items: SuiteItem[];
  changedCount: number;
  skippedSharedPlugins: string[];
}> {
  const before = await listSuites(scope);
  const target = before.items.find((s) => s.id === suiteId);
  if (!target) {
    throw new AppError(`未找到能力套件：${suiteId}`, 404);
  }

  const toggleable = target.members.filter(
    (m) => m.canToggleIndividually && m.enabled !== enabled,
  );

  if (toggleable.length === 0) {
    return {
      items: before.items,
      changedCount: 0,
      skippedSharedPlugins: target.sharedPluginDirs,
    };
  }

  await createBackup(scope, `热插拔${enabled ? '启用' : '停用'}套件：${target.title}`);

  let changedCount = 0;
  for (const m of toggleable) {
    if (m.kind === 'plugin') {
      await togglePlugin(scope, m.id, enabled, { skipBackup: true });
      changedCount++;
    } else if (m.kind === 'skill' && m.source === 'standalone') {
      await toggleSkill(scope, m.id, enabled, { skipBackup: true });
      changedCount++;
    } else if (m.kind === 'skill' && m.source === 'plugin' && m.pluginDir) {
      await togglePluginSkill(scope, m.pluginDir, m.id, enabled, { skipBackup: true });
      changedCount++;
    } else if (m.kind === 'mcp' && m.source === 'global') {
      await toggleMcpServer(scope, m.id, enabled, { skipBackup: true });
      changedCount++;
    } else if (m.kind === 'mcp' && m.source === 'plugin' && m.pluginDir) {
      await togglePluginMcpServer(scope, m.pluginDir, m.id, enabled, { skipBackup: true });
      changedCount++;
    }
  }

  const after = await listSuites(scope);
  return {
    items: after.items,
    changedCount,
    skippedSharedPlugins: target.sharedPluginDirs,
  };
}

export async function consolidateSuite(
  scope: ResolvedScope,
  suiteId: string,
): Promise<{ created: PluginItem; items: SuiteItem[] }> {
  const current = await listSuites(scope);
  const target = current.items.find((s) => s.id === suiteId);
  if (!target) {
    throw new AppError(`未找到能力套件：${suiteId}`, 404);
  }
  if (!target.canConsolidate || !target.consolidateSuggestion) {
    throw new AppError('该套件当前无需打包，或已存在同名标准插件。', 400);
  }

  const sug = target.consolidateSuggestion;
  const created = await packPlugin(scope, {
    dirName: sug.suggestedDirName,
    displayName: sug.suggestedDisplayName,
    description: sug.description,
    skillDirs: sug.skillDirs,
    mcpNames: sug.mcpNames,
    ruleFiles: sug.ruleFiles,
    moveItems: true,
  });

  const refreshed = await listSuites(scope);
  return { created, items: refreshed.items };
}
