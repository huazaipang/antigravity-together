/**
 * @module src/views/PetCompanionView
 * Full Star Companion Studio & Control Deck integrated inside Antigravity Together.
 * Provides live Electron desktop overlay launch/stop/dock controls, an interactive
 * in-console cat preview stage with 4-page crystal bubble + WAV audio, real-time
 * Gemini 5h/weekly quota & token ledger telemetry, and complete configuration forms.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Cat,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { PetBubblePage, PetExpression, PetSettings, PetState } from '../../shared/types';
import { ToggleSwitch } from '../components/ToggleSwitch';

interface PetCompanionViewProps {
  petState: PetState | null;
  onLaunchOverlay: () => Promise<void>;
  onStopOverlay: () => Promise<void>;
  onPatchSettings: (patch: Partial<PetSettings>) => Promise<void>;
  onCommand: (command: string, payload?: unknown) => Promise<void>;
  onPointerAction: (action: 'press' | 'release' | 'pet') => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onAuditionSound: () => Promise<void>;
  onPlayInteractionSound: (type: 'press' | 'release') => Promise<void>;
}

const BUBBLE_PAGES: PetBubblePage[] = ['quota', 'talk', 'today', 'latest'];

const STATE_DISPLAY: Record<string, { label: string; tone: string }> = {
  idle: { label: '空闲待命中', tone: 'var(--accent-ok)' },
  thinking: { label: 'AI 思考中', tone: 'var(--vivid-pet)' },
  warning: { label: '额度偏低预警', tone: 'var(--accent-warn)' },
  error: { label: '步骤报错', tone: 'var(--accent-danger)' },
  offline: { label: '等待日志连接', tone: 'var(--text-muted)' },
  pressed: { label: '按压互动', tone: 'var(--vivid-pet)' },
  dragged: { label: '拖动中', tone: 'var(--vivid-pet)' },
  release: { label: '回弹', tone: 'var(--vivid-pet)' },
  petting: { label: '摸头撒娇', tone: 'var(--vivid-wine)' },
  success: { label: '步骤完成', tone: 'var(--accent-ok)' },
};

const QUOTA_STATUS_LABELS: Record<string, string> = {
  ready: '后台额度已实时读取',
  querying: '正在读取宿主额度...',
  'waiting-host': '等待 Antigravity 调试端口，将自动重试',
  'unsupported-or-initializing': '宿主初始化中或接口暂未就绪',
  'quota-unavailable': '宿主未返回 Gemini 额度分组',
  'query-failed': '额度查询失败，将自动重试',
};

function formatNumber(val: number | null | undefined): string {
  return typeof val === 'number' ? val.toLocaleString() : '—';
}

export function PetCompanionView({
  petState,
  onLaunchOverlay,
  onStopOverlay,
  onPatchSettings,
  onCommand,
  onPointerAction,
  onSendTestNotification,
  onAuditionSound,
  onPlayInteractionSound,
}: PetCompanionViewProps) {
  const [localExpr, setLocalExpr] = useState<PetExpression | null>(null);
  const [localPressed, setLocalPressed] = useState(false);
  const [talkIndex, setTalkIndex] = useState(0);
  const exprTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
    };
  }, []);

  const talkPool = useMemo(() => {
    if (!petState) return ['本喵在等待连接。'];
    const key =
      petState.persistentState === 'offline' ? 'idle' : petState.persistentState || 'idle';
    return petState.dialogue[key] || petState.dialogue.idle || ['本喵在呢。'];
  }, [petState]);

  if (!petState) {
    return (
      <div className="p-8 text-sm text-[var(--text-muted)]">
        正在初始化星语桌宠状态与本地日志账本...
      </div>
    );
  }

  const { settings, quotaWindows, ledger, source, presets, overlay, lastNotification } = petState;
  const fiveHour = settings.manualQuota ? settings.manualPercent : quotaWindows.fiveHour;
  const weekly = settings.manualQuota ? settings.manualWeeklyPercent : quotaWindows.weekly;
  const currentPage = settings.bubblePage || 'quota';
  const pageIdx = Math.max(0, BUBBLE_PAGES.indexOf(currentPage));

  const triggerPreviewExpression = (expr?: PetExpression) => {
    const nextExpr: PetExpression = expr || (Math.random() < 0.5 ? 'proud' : 'crying');
    setLocalExpr(nextExpr);
    if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
    exprTimerRef.current = window.setTimeout(() => {
      setLocalExpr(null);
    }, 3000);
  };

  const handleCatClick = () => {
    setTalkIndex((i) => i + 1);
    void onPlayInteractionSound('release');
    void onPointerAction('release');
    if (settings.easterEggs) {
      triggerPreviewExpression();
    }
  };

  const cyclePage = (delta: number) => {
    const next = BUBBLE_PAGES[(pageIdx + delta + BUBBLE_PAGES.length) % BUBBLE_PAGES.length];
    void onPatchSettings({ bubblePage: next });
  };

  const stateMeta = STATE_DISPLAY[petState.state] || {
    label: petState.state,
    tone: 'var(--vivid-pet)',
  };

  const characterImgSrc =
    localExpr === 'proud'
      ? '/pet-assets/character-packs/gemini-star-v1/frames/proud-v3.png'
      : localExpr === 'crying'
        ? '/pet-assets/character-packs/gemini-star-v1/frames/sad-v3.png'
        : '/pet-assets/character-packs/gemini-star-v1/frames/idle.png';

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top Overlay Control Bar */}
      <div className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--panel-bg)] shrink-0 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-[22px] font-light tracking-tight text-[var(--text-primary)]">
              星语桌宠挂件控制台
            </h1>
            <span
              className={`text-[11px] px-2 py-0.5 font-medium ${
                overlay.running
                  ? 'bg-[var(--vivid-pet)] text-white'
                  : 'bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {overlay.running ? `桌面挂件运行中 · PID ${overlay.pid}` : '桌面挂件未启动'}
            </span>
            <span
              style={{ backgroundColor: stateMeta.tone, color: '#FFFFFF' }}
              className="text-[11px] px-2 py-0.5 font-medium"
            >
              {stateMeta.label}
            </span>
            {overlay.running && (
              <span className="text-[11px] px-2 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {overlay.nativeAttached ? '已绑定 Antigravity 宿主窗口' : '独立桌面悬浮模式'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {source.online
              ? `只读监听 ${source.files} 份本地会话日志 · ${source.coverage || '模型步骤'}`
              : '暂未检测到本机 Antigravity 会话日志 · 仍可桌面陪伴与手动记账'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {overlay.running && (
            <>
              <button
                type="button"
                onClick={() => void onCommand('dock-left')}
                className="px-2.5 py-1.5 text-xs metro-btn"
              >
                左下停靠
              </button>
              <button
                type="button"
                onClick={() => void onCommand('dock-right')}
                className="px-2.5 py-1.5 text-xs metro-btn"
              >
                右下停靠
              </button>
              <button
                type="button"
                onClick={() => void onCommand('reset')}
                className="px-2.5 py-1.5 text-xs metro-btn flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>重置位置</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              triggerPreviewExpression();
              void onCommand('preview-reaction');
            }}
            className="px-2.5 py-1.5 text-xs metro-btn flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--vivid-pet)]" />
            <span>看看表情</span>
          </button>

          {overlay.running ? (
            <>
              <button
                type="button"
                onClick={() => void onCommand('recall')}
                className="px-3 py-1.5 text-xs metro-btn-primary flex items-center gap-1.5"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>唤回置前</span>
              </button>
              <button
                type="button"
                onClick={() => void onStopOverlay()}
                className="px-3 py-1.5 text-xs metro-btn-danger flex items-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>关闭桌面挂件</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!overlay.electronAvailable}
              onClick={() => void onLaunchOverlay()}
              className="px-4 py-1.5 text-xs font-medium metro-btn-primary flex items-center gap-1.5 disabled:opacity-45"
            >
              <Cat className="w-3.5 h-3.5" />
              <span>{overlay.electronAvailable ? '唤出透明桌面挂件' : '未检测到 Electron'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column (5 cols): Interactive Stage + Quota + Token Telemetry */}
          <div className="lg:col-span-5 space-y-4">
            {/* Interactive Companion Stage */}
            <div
              style={{ borderTop: '3px solid var(--vivid-pet)' }}
              className="metro-panel p-5 flex flex-col items-center gap-4 bg-[var(--tile-pet)]/45"
            >
              {/* Crystal Bubble Preview */}
              <div className="w-full max-w-[320px] border-2 border-[#b89af4] bg-gradient-to-br from-[#fff9ff] via-[#eee6ff] to-[#e0dcff] text-[#6842a2] p-4 shadow-md">
                <div className="flex items-center justify-between text-xs font-semibold text-[#7950b6] mb-2">
                  <span>
                    ✦{' '}
                    {currentPage === 'quota'
                      ? 'Gemini Models'
                      : currentPage === 'today'
                        ? '今日用量 · 本机'
                        : currentPage === 'latest'
                          ? '最近模型步骤'
                          : '喵言喵语'}{' '}
                    ✧
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => cyclePage(-1)}
                      className="p-0.5 bg-[#f1eef9] border border-[#e0dbef] hover:bg-white"
                      aria-label="上一页"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[10px] px-1 tabular-nums">{pageIdx + 1} / 4</span>
                    <button
                      type="button"
                      onClick={() => cyclePage(1)}
                      className="p-0.5 bg-[#f1eef9] border border-[#e0dbef] hover:bg-white"
                      aria-label="下一页"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {currentPage === 'quota' && (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span>5 小时</span>
                      <strong className="font-mono text-sm">
                        {typeof fiveHour === 'number' ? `${Math.round(fiveHour)}%` : '—'}
                      </strong>
                    </div>
                    <div className="h-2 bg-[#d9c9ee] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#7778ff] via-[#b47dff] to-[#f1a5e6]"
                        style={{ width: `${typeof fiveHour === 'number' ? fiveHour : 100}%` }}
                      />
                    </div>
                    <div className="flex justify-between pt-1">
                      <span>1 周</span>
                      <strong className="font-mono text-sm">
                        {typeof weekly === 'number' ? `${Math.round(weekly)}%` : '—'}
                      </strong>
                    </div>
                    <div className="h-2 bg-[#d9c9ee] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#7778ff] via-[#b47dff] to-[#f1a5e6]"
                        style={{ width: `${typeof weekly === 'number' ? weekly : 100}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-[#80659f] pt-0.5">
                      {settings.manualQuota
                        ? '手动记录模式'
                        : quotaWindows.stale
                          ? '上次读取 · 待更新'
                          : quotaWindows.online
                            ? '后台宿主实时同步'
                            : '等待宿主额度读取'}
                    </div>
                  </div>
                )}

                {currentPage === 'today' && (
                  <div className="text-center space-y-1 py-1">
                    <div className="text-2xl font-bold font-mono text-[#7950b6]">
                      {formatNumber(ledger.todayTokens.total)}
                    </div>
                    <div className="text-[11px] text-[#697bac]">
                      输入 {formatNumber(ledger.todayTokens.prompt)} · 缓存{' '}
                      {formatNumber(ledger.todayTokens.cache)} · 输出{' '}
                      {formatNumber(ledger.todayTokens.output)}
                    </div>
                    <div className="text-[10px] text-[#80659f]">
                      {ledger.todaySteps} 个模型步骤 · 只读日志统计
                    </div>
                  </div>
                )}

                {currentPage === 'latest' && (
                  <div className="text-center space-y-1 py-1">
                    <div className="text-2xl font-bold font-mono text-[#7950b6]">
                      {formatNumber(ledger.latest?.tokens.total)}
                    </div>
                    <div className="text-[11px] text-[#697bac]">
                      {ledger.latest
                        ? `输入 ${formatNumber(ledger.latest.tokens.input)} · 输出 ${formatNumber(
                            ledger.latest.tokens.output,
                          )}`
                        : '尚无最近步骤数值记录'}
                    </div>
                  </div>
                )}

                {currentPage === 'talk' && (
                  <div className="text-center py-2 space-y-1.5">
                    <div className="text-base font-bold text-[#6842a2] leading-snug">
                      {talkPool[talkIndex % talkPool.length]}
                    </div>
                    <div className="text-[10px] text-[#80659f]">点击下方星语猫娘切换下一句</div>
                  </div>
                )}
              </div>

              {/* Interactive Character Bust */}
              <button
                type="button"
                onMouseDown={() => {
                  setLocalPressed(true);
                  void onPlayInteractionSound('press');
                  void onPointerAction('press');
                }}
                onMouseUp={() => setLocalPressed(false)}
                onMouseLeave={() => setLocalPressed(false)}
                onClick={handleCatClick}
                className="relative group cursor-pointer focus:outline-none p-2"
                title="点击与星语桌宠互动"
              >
                <img
                  src={characterImgSrc}
                  alt="Gemini 星语猫娘"
                  draggable={false}
                  className={`w-44 h-44 object-contain transition-transform duration-150 select-none ${
                    localPressed ? 'scale-x-105 scale-y-90' : 'together-pet-breath'
                  }`}
                />
                {petState.state === 'thinking' && (
                  <img
                    src="/pet-assets/ui/effects/thinking-dots.svg"
                    alt=""
                    className="w-10 h-10 absolute top-2 left-2 pointer-events-none"
                  />
                )}
                {localExpr === 'proud' && (
                  <img
                    src="/pet-assets/ui/effects/sparkle.svg"
                    alt=""
                    className="w-9 h-9 absolute top-4 right-2 pointer-events-none"
                  />
                )}
                {localExpr === 'crying' && (
                  <img
                    src="/pet-assets/ui/effects/teardrop.svg"
                    alt=""
                    className="w-4 h-4 absolute bottom-12 right-12 pointer-events-none"
                  />
                )}
              </button>

              <div className="w-full flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                <button
                  type="button"
                  onClick={() => void onSendTestNotification()}
                  className="px-2.5 py-1.5 metro-btn flex items-center gap-1.5"
                >
                  <BellRing className="w-3.5 h-3.5 text-[var(--vivid-pet)]" />
                  <span>测试中枢联动气泡</span>
                </button>
                <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]">
                  {lastNotification ? `最近联动：${lastNotification.title}` : '点击角色可互动'}
                </span>
              </div>
            </div>

            {/* Quota & Usage Cards */}
            <div className="metro-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  额度与本机用量统计
                </h2>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onCommand('quota-refresh')}
                    className="px-2 py-1 text-[11px] metro-btn flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>读取额度</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onCommand('refresh')}
                    className="px-2 py-1 text-[11px] metro-btn"
                  >
                    重扫日志
                  </button>
                </div>
              </div>

              <div className="text-xs text-[var(--text-secondary)]">
                {QUOTA_STATUS_LABELS[quotaWindows.status || ''] || '等待后台额度连接'}
                {quotaWindows.stale ? '（旧值待更新）' : ''}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="p-2.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--text-muted)]">今日累计 Tokens</div>
                  <div className="mt-1 text-lg font-light font-mono tabular-nums text-[var(--text-primary)]">
                    {formatNumber(ledger.todayTokens.total)}
                  </div>
                </div>
                <div className="p-2.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--text-muted)]">今日模型步骤</div>
                  <div className="mt-1 text-lg font-light font-mono tabular-nums text-[var(--text-primary)]">
                    {ledger.todaySteps}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (7 cols): Full Settings Deck */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Appearance & Window Binding */}
            <section className="metro-panel p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                外观尺寸与宿主窗口绑定
              </h2>

              <div className="grid grid-cols-[120px_1fr_52px] items-center gap-3 text-xs">
                <span className="text-[var(--text-secondary)]">角色缩放大小</span>
                <input
                  type="range"
                  min={140}
                  max={360}
                  step={10}
                  value={settings.scale}
                  onChange={(e) => void onPatchSettings({ scale: Number(e.target.value) })}
                  className="accent-[var(--vivid-pet)]"
                />
                <span className="text-right font-mono text-[var(--text-muted)]">
                  {settings.scale} px
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {(
                  [
                    {
                      key: 'hostWindowOnly',
                      label: '仅在 Antigravity 窗口内显示',
                      desc: '通过 ForegroundHost.exe 原生随宿主显隐',
                    },
                    {
                      key: 'alwaysOnTop',
                      label: '桌面模式始终置顶',
                      desc: '非绑定宿主时保持最前层级',
                    },
                    {
                      key: 'snap',
                      label: '贴近屏幕边缘自动吸附',
                      desc: '拖拽松手靠近屏幕或宿主边缘时吸附',
                    },
                    {
                      key: 'reducedMotion',
                      label: '减少动画效果',
                      desc: '关闭呼吸与弹跳过渡动画',
                    },
                    {
                      key: 'clickThrough',
                      label: '鼠标穿透模式',
                      desc: '快捷键 Ctrl+Alt+Shift+G 可一键恢复交互',
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.key}
                    className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.desc}</div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(settings[item.key])}
                      onChange={(next) => void onPatchSettings({ [item.key]: next })}
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* 2. Cross-Module Integration */}
            <section
              style={{ borderTop: '3px solid var(--vivid-plugins)' }}
              className="metro-panel p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                中枢协同与自动化联动
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      跨模块事件气泡联动
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      换肤、开关能力套件或创建快照时，桌宠同步弹出祝贺气泡
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.crossModuleNotify}
                    onChange={(next) => void onPatchSettings({ crossModuleNotify: next })}
                  />
                </div>
                <div className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      启动中枢时自动唤出桌宠
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      下次启动 Antigravity Together 时自动拉起透明桌面挂件
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoLaunchPet}
                    onChange={(next) => void onPatchSettings({ autoLaunchPet: next })}
                  />
                </div>
              </div>
            </section>

            {/* 3. Bubbles & Audio */}
            <section className="metro-panel p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                气泡提示、表情彩蛋与原声音效
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">显示悬浮气泡</span>
                  <ToggleSwitch
                    checked={settings.bubbleOn}
                    onChange={(next) => void onPatchSettings({ bubbleOn: next })}
                  />
                </div>
                <div className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">模型完成提示</span>
                  <ToggleSwitch
                    checked={settings.turnCostOn}
                    onChange={(next) => void onPatchSettings({ turnCostOn: next })}
                  />
                </div>
                <div className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">猫娘表情彩蛋</span>
                  <ToggleSwitch
                    checked={settings.easterEggs}
                    onChange={(next) => void onPatchSettings({ easterEggs: next })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="flex items-center justify-between gap-2 p-2.5 border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">用量提示停留时长</span>
                  <select
                    value={settings.turnCostDurationMs}
                    onChange={(e) =>
                      void onPatchSettings({ turnCostDurationMs: Number(e.target.value) })
                    }
                    className="px-2 py-1 metro-input text-xs"
                  >
                    <option value={3000}>3 秒</option>
                    <option value={5000}>5 秒</option>
                    <option value={10000}>10 秒</option>
                    <option value={0}>直到主动收起</option>
                  </select>
                </label>

                <div className="flex items-center justify-between gap-2 p-2.5 border border-[var(--border-subtle)]">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>启用互动音效</span>
                  </span>
                  <ToggleSwitch
                    checked={settings.sound}
                    onChange={(next) => void onPatchSettings({ sound: next })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] items-center gap-3 text-xs pt-1">
                <label className="flex items-center gap-2">
                  <span className="text-[var(--text-secondary)] shrink-0">音色</span>
                  <select
                    value={settings.soundSet}
                    onChange={(e) => void onPatchSettings({ soundSet: e.target.value })}
                    className="flex-1 px-2 py-1.5 metro-input text-xs"
                  >
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-[var(--text-secondary)] shrink-0">音量</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.volume * 100)}
                    onChange={(e) =>
                      void onPatchSettings({ volume: Number(e.target.value) / 100 })
                    }
                    className="flex-1 accent-[var(--vivid-pet)]"
                  />
                  <span className="font-mono text-[11px] text-[var(--text-muted)] w-9 text-right">
                    {Math.round(settings.volume * 100)}%
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void onAuditionSound()}
                  className="px-3 py-1.5 text-xs metro-btn flex items-center gap-1.5 shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>试听一组</span>
                </button>
              </div>
            </section>

            {/* 4. Manual Quota */}
            <section className="metro-panel p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">手动额度记录</h2>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    当未通过 CDP 连接到宿主或需要手动标记剩余额度时启用
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.manualQuota}
                  onChange={(next) => void onPatchSettings({ manualQuota: next })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="block text-[var(--text-secondary)]">5 小时剩余 %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.manualPercent ?? ''}
                    onChange={(e) =>
                      void onPatchSettings({
                        manualPercent: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="0 - 100"
                    className="w-full px-2.5 py-1.5 metro-input text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[var(--text-secondary)]">1 周剩余 %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.manualWeeklyPercent ?? ''}
                    onChange={(e) =>
                      void onPatchSettings({
                        manualWeeklyPercent:
                          e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="0 - 100"
                    className="w-full px-2.5 py-1.5 metro-input text-xs"
                  />
                </label>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
