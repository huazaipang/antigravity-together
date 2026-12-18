<div align="center">

<img src="docs/assets/logo.svg" width="80" height="80" alt="Antigravity Together Logo" />

# Antigravity Together

**为 Google Antigravity 打造的零侵入实时换肤引擎、星语桌面伴侣与能力控制中枢**

*Zero-mutation live Metro themes, floating Gemini quota companion, and non-destructive capability hub for Google Antigravity.*

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-2563EB?style=flat-square&logo=windows&logoColor=white)](#快速上手)
[![Themes](https://img.shields.io/badge/Themes-12%20Built--in%20Palettes-7C3AED?style=flat-square)](#多主题实机画廊)
[![Zero Mutation](https://img.shields.io/badge/Host%20Safety-Zero%20Disk%20Mutation-059669?style=flat-square)](#零侵入安全承诺)
[![License](https://img.shields.io/badge/License-MIT-0F172A?style=flat-square)](LICENSE)

[实机效果演示](#实机效果演示) · [原生 vs 换肤对比](#原生-vs-换肤实机对比) · [多主题画廊](#多主题实机画廊) · [核心能力](#核心能力) · [快速上手](#快速上手) · [文档导航](#文档导航)

<br />

<img src="docs/screenshots/ide-future-prism.png" alt="Antigravity IDE 实机演示 — 未来智境主题与悬浮星语桌宠" width="100%" />

<sub><b>Antigravity IDE 实机运行画面</b>：<b>未来智境 (Future Prism)</b> 高对比棱镜磁贴主题 + 几何 SVG 底纹 + 右下角透明悬浮<b>星语桌宠</b></sub>

</div>

---

## 原生 vs 换肤实机对比

> 全程通过本机 `localhost` CDP 调试通道热注入，**不修改 Antigravity 安装目录与 `app.asar` 的任何字节**；关闭开关即可 1 秒还原原生界面。

| 原生 Antigravity 界面（开启前） | 开启 Antigravity Together 后（未来智境 + 星语桌宠） |
| :---: | :---: |
| <img src="docs/screenshots/ide-native-before.png" alt="原生 Antigravity 界面" width="100%" /> | <img src="docs/screenshots/ide-future-prism.png" alt="Antigravity 未来智境主题实机效果" width="100%" /> |
| 素灰留白布局，层次偏平淡，无桌面伴侣与实时额度悬浮提示 | 高对比 Metro 磁贴层次、几何棱镜 SVG 底纹、代码块锁定保护与悬浮桌宠联动 |

---

## 实机效果演示

### 节日与现代高饱和系列 — 圣诞欢歌 (`Christmas Festive`)

暖金奶油画布搭配圣诞红、松柏绿、香槟金三色宝石强调条，叠加原创圣诞树与星雪 SVG 几何底纹，完整适配 Antigravity 原生冰雪特效与动态分栏。

<img src="docs/screenshots/ide-christmas-festive.png" alt="Antigravity IDE 圣诞欢歌主题实机效果" width="100%" />

---

## 多主题实机画廊

内置 **12 套精选主题色盘**（5 套现代高对比 / Win10 / Win8.1 系列 + 7 套艺术画作系列）与 **7 种几何 SVG 底纹**，全部支持一键热切换、8 色自定义调色与分区域 CSS 模块热开关：

| Win10 未来暗黑 (`Win10 Fluent Dark`) | 浮世绘蓝染 (`Ukiyo-e Indigo`) |
| :---: | :---: |
| <img src="docs/screenshots/ide-win10-dark.png" alt="Antigravity IDE Win10 未来暗黑主题实机效果" width="100%" /> | <img src="docs/screenshots/ide-ukiyo-indigo.png" alt="Antigravity IDE 浮世绘蓝染艺术主题实机效果" width="100%" /> |
| 深邃曜石暗黑 + 钴蓝青光 Fluent 网格底纹，专为夜间沉浸编码打造 | 墨黛深蓝 + 朱印红 / 狐金 + 包豪斯色块底纹，呈现美术馆级静谧质感 |

<details>
<summary><b>展开查看全部 12 套内置色盘与 7 种几何 SVG 底纹清单</b></summary>

<br />

| 系列 | 内置主题色盘 | 适配明暗 |
| :--- | :--- | :---: |
| **现代高饱和 & Fluent** | 未来智境 (`future-prism-light`)、圣诞欢歌 (`christmas-festive-light`)、Win10 未来暗黑 (`win10-fluent-dark`)、Win10 极简亮白 (`win10-fluent-light`)、Win8.1 经典钴蓝 (`win81-cobalt-dark`) | 明 / 暗 |
| **世界艺术画作系列** | 莫奈睡莲晨光 (`monet-waterlilies-light`)、浮世绘蓝染 (`ukiyo-e-indigo`)、京都和纸朱印 (`kyoto-washi-light`)、包豪斯美术馆 (`bauhaus-atelier`)、包豪斯米白画册 (`bauhaus-paper-light`)、蒙德里安白墙画廊 (`mondrian-gallery`)、莫兰迪静物画室 (`morandi-studio`) | 明 / 暗 |
| **几何 SVG 底纹** | `future-prism`（棱镜光影）、`christmas-festive`（圣诞星雪）、`fluent-grid`（Fluent 网格）、`win8-horizon`（Win8 视界）、`bauhaus-blocks`（包豪斯色块）、`mondrian-grid`（蒙德里安格栅）、`metro-mosaic`（Metro 马赛克） | 透明度可调 |

</details>

---

## 核心能力

| 模块 | 核心体验 | 关键技术与保护机制 |
| :--- | :--- | :--- |
| **磁贴皮肤工坊**<br />`Metro Theme Studio` | 为 Antigravity 注入高对比 Win10 / Win8.1 / 艺术磁贴界面，内置 12 套色盘、8 色实时调色、几何 SVG 底纹与分区域模块热开关。 | 本机 `localhost` CDP 热注入；`90-protections.css` 锁定保护代码编辑器、终端与块级代码原生可读性，兼容原生冰雪模式与侧栏缩放。 |
| **星语桌宠挂件**<br />`Star Companion Pet` | 透明悬浮 Electron 桌面角色，自动贴合 Antigravity 窗口边缘；水晶气泡实时展示 **Gemini 5 小时 / 1 周剩余额度**与今日 Token 消耗。 | 通过 Win32 `ForegroundHost.exe` 同步宿主窗口层叠与显隐；只读监听会话日志与宿主额度，内置 4 套互动音效与跨模块操作祝贺联动。 |
| **插件与能力中枢**<br />`Antigravity Hub` | 统一管理全局 (`~/.gemini/config`) 与项目 (`.agents`) 双作用域的能力套件、插件、技能 `SKILL.md`、MCP 服务、规则与钩子。 | 非破坏式热插拔（停用项安全移入 `.plugin-manager/` 保险库）、MCP 主动握手探活、20,000 Token 规则预算监控、跨工具导入与 30 份时光机快照。 |

---

## 零侵入安全承诺

> [!IMPORTANT]
> - **零宿主磁盘写入**：绝不修改 Antigravity 安装目录、`app.asar`、快捷方式或 Windows 注册表。
> - **100% 本地回环通信**：所有控制接口与 CDP 通道仅绑定 `127.0.0.1`，不向任何第三方上传对话或凭据。
> - **一键无痕复原**：关闭皮肤开关、点击控制中枢右上角 **「退出并恢复」** 或托盘菜单 **「彻底退出并恢复原样」**，所有注入 DOM 节点与样式即刻清除，宿主窗口瞬间恢复原生状态。

---

## 快速上手

### 方式一：桌面快捷方式（推荐）

1. 克隆仓库并安装依赖与构建：
   ```bash
   git clone https://github.com/huazaipang/antigravity-together.git
   cd antigravity-together
   pnpm install
   pnpm build
   ```
2. 双击根目录的 **`创建桌面快捷方式.cmd`**，在桌面生成 **`Antigravity Together`** 快捷方式。
3. 直接双击桌面快捷方式启动原生桌面控制中枢：
   - 窗口关闭后默认最小化到系统托盘，磁贴皮肤与星语桌宠继续后台平稳运行。
   - 也可使用 **`启动-Antigravity-Together.vbs`** 静默拉起，或通过 **`一键关闭-Antigravity-Together.bat`** 无痕恢复并退出全部组件。

### 方式二：开发者模式

```bash
pnpm desktop      # 启动原生 Electron 桌面端（内置托盘与后端守护）
pnpm dev          # 同时启动 Express API (:4320) + Vite HMR (:5173)
```

### 构建与验证

```bash
pnpm icon:build   # 生成 assets/together.ico
pnpm typecheck    # TypeScript 严格类型检查
pnpm build        # 打包生产前端到 dist/
pnpm test         # 运行隔离单元测试与端到端 API 测试
```

---

## 文档导航

| 文档 | 说明 |
| :--- | :--- |
| [`AGENTS.md`](AGENTS.md) | 面向 AI Agent 与工程师的架构规范、核心不变量与扩展指南 |
| [`CLAUDE.md`](CLAUDE.md) | 精简版工程入口说明 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 系统拓扑图、REST / SSE 接口清单与持久化路径说明 |
| [`NOTICE.md`](NOTICE.md) | 上游项目 **AntigravityStarSuite** 与第三方依赖致谢声明 |
| [`pet-runtime/assets/ASSETS.md`](pet-runtime/assets/ASSETS.md) / [`NOTICE.md`](pet-runtime/assets/NOTICE.md) | 角色美术资产与音频第三方来源与权利边界说明 |

---

## 开源许可

源码部分采用 [MIT License](LICENSE) 开源。第三方资产、互动音效与上游项目致谢请参见 [`NOTICE.md`](NOTICE.md) 及 [`pet-runtime/assets/NOTICE.md`](pet-runtime/assets/NOTICE.md)。
