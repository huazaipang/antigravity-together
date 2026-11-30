/**
 * @module src/utils/mockAntigravity
 * Self-contained HTML replica of the Antigravity 2.x DOM structure for zero-risk
 * WYSIWYG previewing inside an isolated iframe inside ThemeStudioView.
 */

export function buildMockAntigravityDocument(): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <style>
    :root {
      --background: #1e2028;
      --foreground: #e4e6eb;
      --card: #252730;
      --popover: #2a2d38;
      --muted: #2e313d;
      --secondary: #343746;
      --sidebar: #22242c;
      --sidebar-muted: #353846;
      --border: rgba(255, 255, 255, 0.08);
      --ring: #6366f1;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: var(--background);
      color: var(--foreground);
      font-family: "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
      font-size: 13px;
      overflow: hidden;
    }
    #root {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    .titlebar {
      height: 36px;
      background: #1c1e26;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 12px;
      flex-shrink: 0;
      font-size: 12px;
    }
    .titlebar-left, .titlebar-tabs, [role="menubar"] {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    [role="menubar"] button {
      background: transparent;
      border: 0;
      color: #cfd3df;
      padding: 4px 8px;
      font-size: 12px;
      cursor: pointer;
    }
    .titlebar-tabs [role="tab"] {
      background: transparent;
      border: 0;
      color: #a6aab8;
      padding: 5px 10px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
    }
    .titlebar-tabs [role="tab"][aria-selected="true"] {
      background: #2d303d;
      color: #fff;
    }
    .workspace-body {
      flex: 1;
      display: flex;
      min-height: 0;
      position: relative;
    }
    .bg-sidebar {
      width: 244px;
      background: var(--sidebar);
      border-right: 1px solid var(--border);
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      overflow-y: auto;
      flex-shrink: 0;
    }
    .sidebar-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      text-align: left;
      padding: 7px 10px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: #cfd3df;
      font-size: 12px;
      cursor: pointer;
    }
    .sidebar-btn.primary {
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: #2b2e3a;
      color: #fff;
      font-weight: 500;
    }
    .sidebar-btn.bg-sidebar-muted {
      background: var(--sidebar-muted);
      color: #fff;
    }
    .sidebar-group-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      text-align: left;
      padding: 6px 8px;
      border: 0;
      background: transparent;
      color: #aeb4c4;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .text-white { color: #ffffff; }
    .sidebar-group-label {
      margin: 6px 4px 2px;
      font-size: 11px;
      color: #848999;
    }
    .sidebar-meta { font-size: 10px; opacity: 0.72; }
    .agy-sheet {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      background: var(--background);
      position: relative;
      margin: 6px;
      border-radius: 14px;
    }
    .thread-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 18px 28px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .turn-wrapper { width: 100%; }
    .scroll-mt-4 {
      max-width: 720px;
      width: 100%;
      margin: 0 auto;
    }
    .prose h2 { font-size: 16px; margin: 0 0 8px; }
    .prose p { line-height: 1.65; margin: 0 0 10px; color: inherit; }
    .prose code {
      background: #2b2f3c;
      color: #dce4ff;
      padding: 1px 5px;
      border-radius: 4px;
      font-family: Consolas, monospace;
      font-size: 12px;
    }
    .prose blockquote {
      margin: 10px 0;
      padding: 8px 12px;
      border-left: 3px solid #6366f1;
      background: rgba(255, 255, 255, 0.04);
    }
    .monaco-editor, .xterm {
      background: #12141a;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 8px;
      padding: 10px 12px;
      font-family: Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
      color: #d7dae5;
      margin: 8px 0;
      overflow-x: auto;
    }
    .code-kw { color: #7cc4ff; }
    .code-str { color: #a7e3a1; }
    .code-fn { color: #f6c973; }
    .composer-wrap {
      padding: 10px 28px 16px;
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .agy-sidebar-row {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 7px 10px;
      border-radius: 8px;
      cursor: pointer;
      color: #cfd3df;
      font-size: 12px;
    }
    .agy-sidebar-row > a.absolute {
      position: absolute;
      inset: 0;
      text-decoration: none;
    }
    .agy-row-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      position: relative;
      z-index: 2;
      opacity: 0;
    }
    .agy-sidebar-row:hover .agy-row-actions {
      opacity: 1;
    }
    .agy-row-actions button {
      border: 0;
      background: transparent;
      color: inherit;
      cursor: pointer;
      font-size: 11px;
      padding: 2px 4px;
    }
    .agy-takeover-frame {
      max-width: 720px;
      width: 100%;
      margin: 0 auto;
    }
    .agy-takeover-card {
      padding: 10px 12px;
      background: #232634;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;
    }
    .agy-takeover-options {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    [data-testid="ask-question-option"] {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.04);
      color: inherit;
      cursor: pointer;
      text-align: left;
      font-size: 12px;
    }
    .surface-composer {
      max-width: 720px;
      margin: 0 auto;
      background: #2a2d38;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      padding: 4px;
    }
    .surface-composer-card {
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 14px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .composer-input {
      width: 100%;
      border: 0;
      outline: none;
      background: transparent;
      color: #eef0f6;
      font-family: inherit;
      font-size: 13px;
      resize: none;
    }
    .composer-foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #9ba0b0;
    }
    .composer-send {
      background: #4b5563;
      color: #fff;
      border: 0;
      border-radius: 8px;
      padding: 6px 14px;
      font-size: 12px;
      cursor: pointer;
    }
    .overview-float {
      width: 176px;
      flex-shrink: 0;
      margin: 14px 12px 14px 0;
      align-self: flex-start;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 12px;
    }
    .overview-title { font-weight: 600; font-size: 11px; opacity: 0.72; }
    .overview-item { padding: 4px 0; opacity: 0.9; }
    .absolute.bottom-0.pointer-events-none {
      position: absolute;
      bottom: 84px;
      left: 0;
      right: 0;
      height: 28px;
      pointer-events: none;
      background-image: linear-gradient(to bottom, transparent, rgba(30, 32, 40, 0.9));
    }
    #mock-dialog {
      position: fixed;
      top: 52px;
      left: 50%;
      transform: translateX(-50%);
      width: 560px;
      background: #e9eaee;
      border: 1px solid var(--border);
      border-radius: 12px;
      z-index: 40;
      display: none;
      overflow: hidden;
    }
    #mock-dialog.is-open {
      display: grid;
      grid-template-columns: 160px 1fr;
    }
    .dlg-nav {
      background: #dedfe5;
      padding: 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .dlg-nav button {
      text-align: left;
      padding: 6px 8px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: #444;
      font-size: 12px;
      cursor: pointer;
    }
    .dlg-body {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      color: #333;
    }
    .dlg-body h4 { margin: 0; font-size: 14px; }
    .dlg-card-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .dlg-card {
      padding: 10px;
      border: 1px solid rgba(0, 0, 0, 0.12);
      border-radius: 10px;
      background: #e2e3e8;
      font-size: 12px;
    }
    .dlg-seg {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 10px;
      border: 1px solid rgba(0, 0, 0, 0.12);
      border-radius: 10px;
      background: #e2e3e8;
      font-size: 12px;
    }
    .dlg-seg-btns { display: flex; gap: 4px; }
    .dlg-seg-btns button {
      padding: 4px 8px;
      border-radius: 999px;
      border: 1px solid rgba(0, 0, 0, 0.15);
      background: #fff;
      font-size: 11px;
    }
  </style>
</head>
<body>
  <div id="root">
    <div style="height:28px;background:#d6dae2;color:#2c303a;display:flex;align-items:center;justify-content:space-between;padding:0 10px;font-size:12px;">
      <div style="display:flex;gap:10px;">
        <span>Antigravity</span>
        <span>Workspace</span>
        <span>View</span>
        <span>Window</span>
      </div>
      <div style="background:#c5cad4;padding:2px 8px;border-radius:6px;display:flex;gap:8px;">
        <span>—</span><span>□</span><span>×</span>
      </div>
    </div>
    <header class="titlebar">
      <div class="titlebar-left" role="menubar">
        <button type="button"><strong>antigravity together</strong></button>
        <button type="button">/ Metro Tile UI</button>
      </div>
      <div class="titlebar-tabs" role="tablist" style="background:rgba(128,128,128,0.14);padding:2px;border-radius:8px;">
        <button role="tab" aria-selected="true" type="button">对话画布</button>
        <button role="tab" aria-selected="false" type="button">Files Changed</button>
        <button role="tab" aria-selected="false" type="button">Terminal</button>
      </div>
    </header>

    <div class="workspace-body">
      <aside class="bg-sidebar" role="navigation" aria-label="项目与会话导航" style="position:relative;">
        <button class="sidebar-btn primary" type="button">
          <span>+ New Conversation</span>
          <span class="sidebar-meta">Ctrl+N</span>
        </button>
        <button class="sidebar-btn hover:bg-accent" type="button">
          <span>Automations</span>
          <span class="sidebar-meta">2</span>
        </button>
        <button class="sidebar-btn hover:bg-sidebar-accent" type="button">
          <span>Customizations</span>
          <span class="sidebar-meta">Skills</span>
        </button>

        <div class="sidebar-group-label">Projects</div>

        <div class="rounded-lg bg-muted" style="background:rgba(128,128,128,0.18);border-radius:10px;padding:3px;">
          <button class="sidebar-group-btn" aria-expanded="true" type="button">
            <span>antigravity together</span>
            <span class="sidebar-meta">▾</span>
          </button>
          <div class="bg-sidebar-muted rounded-lg" style="background:rgba(128,128,128,0.22);border-radius:10px;">
            <button class="sidebar-btn" type="button">
              <span class="text-white">Unified Companion Suite</span>
              <span class="sidebar-meta">2m</span>
            </button>
          </div>
        </div>

        <button class="sidebar-group-btn" aria-expanded="true" type="button">
          <span>plugin manager</span>
          <span class="sidebar-meta">▾</span>
        </button>
        <div class="agy-sidebar-row" data-testid="conversation-row-sidebar" data-selected="true">
          <a class="absolute inset-0" href="#active" aria-label="Unified Companion Suite"></a>
          <span>Unified Companion Suite</span>
          <div class="agy-row-actions">
            <button type="button" aria-label="Pin">Pin</button>
            <button type="button" aria-label="More">···</button>
          </div>
        </div>
        <div class="agy-sidebar-row" data-testid="conversation-row-sidebar" data-selected="false">
          <a class="absolute inset-0" href="#mcp" aria-label="GitHub Antigravity MCP"></a>
          <span>GitHub Antigravity MCP</span>
          <div class="agy-row-actions">
            <button type="button" aria-label="Pin">Pin</button>
            <button type="button" aria-label="More">···</button>
          </div>
        </div>

        <button class="sidebar-group-btn" aria-expanded="true" type="button">
          <span>star-companion</span>
          <span class="sidebar-meta">▾</span>
        </button>
        <button class="sidebar-btn" type="button">
          <span>Quota &amp; Token Telemetry</span>
          <span class="sidebar-meta">2d</span>
        </button>

        <div class="pointer-events-none" style="height:28px;margin-top:auto;background:linear-gradient(to bottom,transparent,rgba(34,36,44,0.9));"></div>

        <button class="sidebar-btn hover:bg-accent" type="button">
          <span>Settings</span>
          <span class="sidebar-meta">App</span>
        </button>
      </aside>

      <main class="agy-sheet">
        <div class="thread-scroll">
          <div class="turn-wrapper">
            <article class="scroll-mt-4 prose" role="article">
              <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
                <div class="rounded-2xl bg-muted" style="padding:8px 14px;border-radius:18px;background:#e4e6ed;">
                  左边和消息框框都要方方的，设置弹窗也一起美化
                </div>
              </div>
              <p><strong>你：</strong>可以把界面改成 Win8.1 / Win10 磁贴风吗？行内代码如 <code>90-protections.css</code> 和代码块都要自然协调。</p>
            </article>
          </div>

          <div class="turn-wrapper">
            <article class="scroll-mt-4 prose" role="article">
              <h2>模块化 Metro 磁贴架构</h2>
              <p>
                当前皮肤通过 <code>localhost</code> CDP 只读样式层运行，像 <code>20-sidebar-tiles.css</code> 与 <code>40-chat-tiles.css</code> 都可单独热更新。
              </p>
              <blockquote>
                设计原则：顶栏菜单保持克制，文件夹分组清晰分层，选中项高对比度显示，代码块保持方正且护眼。
              </blockquote>
              <div class="monaco-editor" aria-label="受保护代码编辑器示例">
                <div><span class="code-kw">export function</span> <span class="code-fn">assembleTheme</span>(palette, modules) {</div>
                <div>&nbsp;&nbsp;<span class="code-kw">return</span> modules.<span class="code-fn">filter</span>(m =&gt; m.enabled).<span class="code-fn">join</span>(<span class="code-str">"\\n"</span>);</div>
                <div>}</div>
              </div>
              <div class="xterm" aria-label="受保护终端示例">
                $ pnpm test  # all checks passed · zero host disk mutations
              </div>
            </article>
          </div>
        </div>

        <div class="absolute bottom-0 pointer-events-none"></div>

        <div class="composer-wrap">
          <div class="agy-takeover-frame">
            <div class="agy-takeover-card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>Waiting for answer · 确认应用以下界面主题？</strong>
                <span style="font-size:11px;opacity:0.75;">1 / 1</span>
              </div>
              <div class="agy-takeover-options">
                <button type="button" data-testid="ask-question-option" data-selected="true">
                  <span>1. Win10 极简亮白 / 暗黑磁贴（推荐）</span>
                  <span>Selected</span>
                </button>
                <button type="button" data-testid="ask-question-option">
                  <span>2. 保留原生外观</span>
                  <span>Alt</span>
                </button>
              </div>
            </div>
          </div>
          <div class="rounded-t-xl" style="max-width:720px;margin:0 auto -9px;padding:6px 12px;border:1px solid rgba(128,128,128,0.22);border-radius:14px 14px 0 0;background:rgba(128,128,128,0.08);font-size:11px;">
            Queued Messages · 待发送排队消息示例
          </div>
          <div class="surface-composer ring-1">
            <form class="surface-composer-card border" onsubmit="return false;">
              <div style="display:flex;gap:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;opacity:0.75;">
                <span>📎 已附带预览图</span>
              </div>
              <textarea class="composer-input" rows="2" readonly>Ask anything, @ to mention, / for actions</textarea>
              <div class="composer-foot">
                <span>Orchestrator · Gemini 4</span>
                <div style="display:flex;gap:6px;align-items:center;">
                  <button class="rounded-full" type="button" aria-label="Voice mode" style="padding:4px 8px;border:1px solid rgba(255,255,255,0.14);background:#464b67;color:#fff;">🎤</button>
                  <button class="composer-send rounded-full" type="submit">发送指令</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </main>

      <aside class="overview-float rounded-xl" data-agy-metro-panel="overview" aria-label="Overview">
        <div class="overview-title">Overview</div>
        <div class="overview-item">Review</div>
        <div class="overview-item">Files</div>
        <div class="overview-item">Terminal</div>
        <div class="overview-item">Plugins</div>
      </aside>
    </div>

    <div id="mock-dialog" role="dialog" aria-label="设置弹窗预览" style="background:#dcdee5;">
      <div class="dlg-nav" style="background:#d0d3dc;">
        <button type="button" style="background:#c0c4cf;">General</button>
        <button type="button">Appearance</button>
        <button type="button">Shortcuts</button>
        <button type="button">Models</button>
      </div>
      <div class="dlg-body" style="background:#e5e7ed;">
        <h4>General</h4>
        <div class="dlg-card-row">
          <div class="dlg-card border">Knowledge Work</div>
          <div class="dlg-card border" data-state="active">Software Engineering</div>
        </div>
        <div class="dlg-seg border">
          <span>Queued messages</span>
          <div class="dlg-seg-btns">
            <button type="button" aria-pressed="true">Queue</button>
            <button type="button">Send Immediately</button>
          </div>
        </div>
        <div class="dlg-seg border">
          <span>Volume</span>
          <input type="range" min="0" max="100" value="80" />
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
