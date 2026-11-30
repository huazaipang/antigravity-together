# Antigravity Together

面向 **Google Antigravity** 的一体化桌面伴侣与控制中枢，整合三大核心能力模块：

1. **Antigravity Hub（插件与能力工作台）**：
   - 全局 (`~/.gemini/config`) 与项目 (`.agents`) 双作用域管理。
   - **能力套件馆**：按场景归纳能力包，支持无损热插拔与一键打包收编。
   - **插件 / 技能 / MCP / 规则与钩子**：在线编辑 `SKILL.md`、MCP 主动握手探活、20,000 Token 规则预算监控、跨工具导入（Claude / Codex / Cursor / GitHub / ZIP）以及 30 份自动时光机快照。
2. **Antigravity 磁贴皮肤工坊（Metro Atelier）**：
   - 通过本机 `localhost` CDP 调试端口注入可逆 Win8.1 / Win10 艺术磁贴主题层，**绝不修改 Antigravity 安装目录与 `app.asar`**。
   - 内置 3 套现代 Win10 / Win8.1 磁贴色盘与 7 套艺术画作色盘、8 色实时调色盘与自定义另存、几何 SVG 底纹、分区域 CSS 模块热开关与热重载、以及所见即所得实时仿真预览。
   - 可选「同步控制台色调」，让中枢界面与 Antigravity 宿主配色保持统一。
3. **星语桌宠挂件（Star Companion）**：
   - 透明悬浮 Electron 桌面角色，支持通过 `ForegroundHost.exe` 原生绑定 Antigravity 窗口层叠与显隐。
   - 只读监听本机会话日志统计今日 Token 用量，并通过宿主 CDP 实时读取 Gemini 5h / 1周额度。
   - 支持 4 套互动音效、多页水晶气泡、拖拽吸附与**跨模块联动通知**（换肤、开关套件或保存备份时，桌宠同步弹出祝贺气泡）。

## 实机演示截图

### 开始总览（Win10 极简亮白 / Win10 未来暗黑双模式）

| Win10 极简亮白模式 | Win10 未来暗黑模式 |
| :---: | :---: |
| ![开始总览 · 亮白模式](docs/screenshots/overview-light.png) | ![开始总览 · 暗黑模式](docs/screenshots/overview-dark.png) |

### 磁贴皮肤工坊（Metro Atelier · 所见即所得实时仿真）

![磁贴皮肤工坊](docs/screenshots/theme-studio.png)

### 星语桌宠挂件控制台（Gemini 额度读取 · 语音与宿主绑定）

![星语桌宠挂件控制台](docs/screenshots/pet-companion.png)

### 能力套件馆（Antigravity Hub · 一键无损热插拔）

![能力套件 · 一键热插拔](docs/screenshots/hub-suites.png)

## 快速启动

### 桌面快捷方式（推荐）

- 直接双击桌面上的 **`Antigravity Together`** 快捷方式，即可打开原生独立前端桌面软件（所有皮肤、桌宠、插件/MCP/技能开关全部集中在窗口顶部与控制台内）。
- 关闭主窗口默认最小化到右下角系统托盘，磁贴皮肤与星语桌宠继续后台运行；点击软件右上角 **「退出并恢复」** 或托盘菜单 **「彻底退出并恢复原样」** 即可无痕还原 Antigravity 界面并退出全部组件。
- 如需重新生成桌面快捷方式，运行 **`创建桌面快捷方式.cmd`**；也可使用 **`启动-Antigravity-Together.vbs`** 或 **`一键关闭-Antigravity-Together.bat`**。

### 开发者模式

```bash
pnpm install
pnpm build
pnpm desktop      # 启动原生 Electron 桌面端
pnpm dev          # 或同时启动 Express API (:4320) + Vite HMR (:5173)
```

### 构建与验证

```bash
pnpm icon:build   # 生成 assets/together.ico
pnpm typecheck    # TypeScript 严格类型检查
pnpm build        # 打包生产前端到 dist/
pnpm test         # 运行隔离单元测试与端到端 API 测试
```

## 文档导航

- [`AGENTS.md`](AGENTS.md) — 面向 AI Agent 与工程师的架构规范、核心不变量与扩展指南
- [`CLAUDE.md`](CLAUDE.md) — 精简版工程入口说明
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — 系统拓扑图、REST/SSE 接口清单与持久化路径说明
- [`pet-runtime/assets/ASSETS.md`](pet-runtime/assets/ASSETS.md) 与 [`pet-runtime/assets/NOTICE.md`](pet-runtime/assets/NOTICE.md) — 美术资产与音频第三方来源说明

## 开源许可与第三方致谢

- 源码部分采用 [MIT License](LICENSE) 开源。
- 上游项目 **AntigravityStarSuite**（`Copyright (c) 2026 Monokumakuki`）、互动音效来源（**Codex Maid Widget** / **Kenney** `CC0`）与角色美术资产权利边界说明，请参阅根目录 [`NOTICE.md`](NOTICE.md) 以及 [`pet-runtime/assets/ASSETS.md`](pet-runtime/assets/ASSETS.md)、[`pet-runtime/assets/NOTICE.md`](pet-runtime/assets/NOTICE.md)。
