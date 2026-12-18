/**
 * @module src/App
 * Root application coordinator for Antigravity Together.
 * Connects all three domains (Hub, Metro Theme Studio, Star Companion Pet),
 * subscribes to `/api/theme/events` and `/api/pet/events` SSE streams, supports
 * `?tab=` URL deep-linking, and orchestrates cross-module palette sync and audio playback.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BackupSnapshot,
  HooksResponse,
  McpServerItem,
  OverviewData,
  PetNotification,
  PetSettings,
  PetState,
  PluginItem,
  RulesSummary,
  ScopeInfo,
  SkillItem,
  SuiteItem,
  ThemeSettings,
  ThemeState,
} from '../shared/types';
import { api } from './api/client';
import { Layout } from './components/Layout';
import { CommandPalette, type NavTab } from './components/CommandPalette';
import { ToastContainer, type ToastItem } from './components/Toast';
import {
  buildPalettePresetPatch,
  loadStoredPalette,
  loadSyncConsolePalette,
  mapAtelierToConsolePalette,
  saveStoredPalette,
  saveSyncConsolePalette,
  type ArtPaletteId,
} from './theme/palettes';
import { OverviewView } from './views/OverviewView';
import { ThemeStudioView } from './views/ThemeStudioView';
import { PetCompanionView } from './views/PetCompanionView';
import { SuitesView } from './views/SuitesView';
import { PluginsView } from './views/PluginsView';
import { SkillsView } from './views/SkillsView';
import { McpView } from './views/McpView';
import { RulesHooksView } from './views/RulesHooksView';
import { ImportView } from './views/ImportView';
import { BackupsView } from './views/BackupsView';

const VALID_TABS = new Set<NavTab>([
  'overview',
  'theme',
  'pet',
  'suites',
  'plugins',
  'skills',
  'mcp',
  'rules',
  'import',
  'backups',
]);

function readInitialTab(): NavTab {
  try {
    const raw = new URLSearchParams(window.location.search).get('tab') as NavTab | null;
    if (raw && VALID_TABS.has(raw)) return raw;
  } catch {
    // Ignore URL parse error
  }
  return 'overview';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => readInitialTab());
  const [selectedKey, setSelectedKey] = useState<string | undefined>(undefined);
  const [searchOpen, setSearchOpen] = useState(false);

  const [palette, setPalette] = useState<ArtPaletteId>(() => loadStoredPalette());
  const [syncConsolePalette, setSyncConsolePalette] = useState<boolean>(() =>
    loadSyncConsolePalette(),
  );

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    saveStoredPalette(palette);
  }, [palette]);

  useEffect(() => {
    saveSyncConsolePalette(syncConsolePalette);
  }, [syncConsolePalette]);

  // Pillar 1: Hub state
  const [scopes, setScopes] = useState<ScopeInfo[]>([]);
  const [activeScopeId, setActiveScopeId] = useState('global');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [suites, setSuites] = useState<SuiteItem[]>([]);
  const [hotPlugGuide, setHotPlugGuide] = useState<{ agyAvailable: boolean; agyPath?: string }>({
    agyAvailable: false,
  });
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [mcps, setMcps] = useState<McpServerItem[]>([]);
  const [rawMcpJson, setRawMcpJson] = useState('');
  const [rulesSummary, setRulesSummary] = useState<RulesSummary | null>(null);
  const [hooksData, setHooksData] = useState<HooksResponse | null>(null);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);

  // Pillar 2 & 3: Theme Studio + Star Companion state
  const [themeState, setThemeState] = useState<ThemeState | null>(null);
  const [hostPayloadSource, setHostPayloadSource] = useState<string | null>(null);
  const [petState, setPetState] = useState<PetState | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadAll = useCallback(
    async (scopeId: string) => {
      setLoading(true);
      try {
        const [
          scopesRes,
          ov,
          suitesRes,
          pl,
          sk,
          mcpRes,
          rulesRes,
          hooksRes,
          bkRes,
          themeRes,
          payloadRes,
          petRes,
        ] = await Promise.all([
          api.getScopes(),
          api.getOverview(scopeId),
          api.getSuites(scopeId),
          api.getPlugins(scopeId),
          api.getSkills(scopeId),
          api.getMcpServers(scopeId),
          api.getRules(scopeId),
          api.getHooks(scopeId),
          api.getBackups(scopeId),
          api.getThemeState(),
          api.getThemeHostPayload(),
          api.getPetState(),
        ]);
        setScopes(scopesRes.scopes);
        setOverview(ov);
        setSuites(suitesRes.items);
        setHotPlugGuide(suitesRes.hotPlugGuide);
        setPlugins(pl.items);
        setSkills(sk.items);
        setMcps(mcpRes.items);
        setRawMcpJson(mcpRes.rawActiveJson);
        setRulesSummary(rulesRes);
        setHooksData(hooksRes);
        setBackups(bkRes.items);
        setThemeState(themeRes);
        setHostPayloadSource(payloadRes.installSource);
        setPetState(petRes);
      } catch (err) {
        notify('error', (err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadAll(activeScopeId);
  }, [activeScopeId, loadAll]);

  // Optional console palette synchronization with Metro Theme Studio
  useEffect(() => {
    if (!syncConsolePalette || !themeState) return;
    const mapped = mapAtelierToConsolePalette(
      themeState.assembled.palette.id,
      themeState.assembled.palette.mode,
    );
    setPalette(mapped);
  }, [syncConsolePalette, themeState?.assembled.palette.id, themeState?.assembled.palette.mode]);

  // Live SSE streams for Theme Studio & Star Companion
  useEffect(() => {
    const themeEs = new EventSource('/api/theme/events');
    themeEs.addEventListener('state', (ev) => {
      try {
        setThemeState(JSON.parse((ev as MessageEvent).data) as ThemeState);
      } catch {
        // ignore malformed SSE event
      }
    });

    const petEs = new EventSource('/api/pet/events');
    petEs.addEventListener('state', (ev) => {
      try {
        setPetState(JSON.parse((ev as MessageEvent).data) as PetState);
      } catch {
        // ignore
      }
    });
    petEs.addEventListener('notification', (ev) => {
      try {
        const notif = JSON.parse((ev as MessageEvent).data) as PetNotification;
        setPetState((prev) => (prev ? { ...prev, lastNotification: notif } : prev));
      } catch {
        // ignore
      }
    });

    return () => {
      themeEs.close();
      petEs.close();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unsubNav = window.togetherDesktop?.onNavigate((tab) => {
      if (VALID_TABS.has(tab as NavTab)) {
        setActiveTab(tab as NavTab);
      }
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubNav?.();
    };
  }, []);

  const refreshOverviewAndBackups = async (scopeId: string) => {
    const [ov, bk, suitesRes] = await Promise.all([
      api.getOverview(scopeId),
      api.getBackups(scopeId),
      api.getSuites(scopeId),
    ]);
    setOverview(ov);
    setBackups(bk.items);
    setSuites(suitesRes.items);
    setHotPlugGuide(suitesRes.hotPlugGuide);
  };

  // Shared Theme & Pet quick handlers
  const handleToggleTheme = async (enabled: boolean) => {
    try {
      const next = await api.toggleTheme(enabled);
      setThemeState(next);
      notify('success', enabled ? '已开启 Antigravity 磁贴皮肤' : '已关闭磁贴皮肤并恢复原样');
    } catch (err) {
      notify('error', (err as Error).message);
    }
  };

  const handlePatchTheme = async (patch: Partial<ThemeSettings>) => {
    try {
      const next = await api.patchThemeSettings(patch);
      setThemeState(next);
    } catch (err) {
      notify('error', (err as Error).message);
    }
  };

  const handleTogglePetOverlay = async (launch: boolean) => {
    try {
      const next = launch ? await api.launchPet() : await api.stopPet();
      setPetState(next);
      notify('success', launch ? '已唤出透明星语桌宠挂件' : '已收起星语桌宠挂件');
    } catch (err) {
      notify('error', (err as Error).message);
    }
  };

  const playPetAudioType = async (type: 'press' | 'release', audition = false) => {
    try {
      const res = await api.getPetAudio(type, audition);
      if (!res.asset) {
        if (audition) notify('info', '请先启用互动音效并将音量调大于 0');
        return;
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(res.asset.url);
      audio.volume = res.asset.effectiveVolume;
      audioRef.current = audio;
      await audio.play();
    } catch {
      // Ignore browser autoplay restrictions
    }
  };

  const handleAuditionSound = async () => {
    if (!petState?.settings.sound || petState.settings.volume === 0) {
      notify('info', '请先启用互动音效并调高音量');
      return;
    }
    try {
      const press = await api.getPetAudio('press');
      const release = await api.getPetAudio('release');
      if (!press.asset) return;
      if (audioRef.current) audioRef.current.pause();
      const first = new Audio(press.asset.url);
      first.volume = press.asset.effectiveVolume;
      first.onended = () => {
        if (!release.asset) return;
        const second = new Audio(release.asset.url);
        second.volume = release.asset.effectiveVolume;
        audioRef.current = second;
        second.play().catch(() => {});
      };
      audioRef.current = first;
      await first.play();
    } catch {
      notify('error', '试听播放失败，请检查浏览器音频权限');
    }
  };

  const handleShutdownSuite = async () => {
    try {
      if (window.togetherDesktop?.isDesktopApp) {
        await window.togetherDesktop.quitAll();
        return;
      }
      await api.shutdownSuite();
      notify('success', '已安全恢复 Antigravity 原样并关闭后台服务，本窗口即将关闭');
      setTimeout(() => {
        try {
          window.close();
        } catch {
          // Ignore if opened in standard browser tab
        }
      }, 450);
    } catch (err) {
      notify('error', (err as Error).message);
    }
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        scopes={scopes}
        activeScopeId={activeScopeId}
        onChangeScope={(id) => {
          setSelectedKey(undefined);
          setActiveScopeId(id);
        }}
        onAddWorkspace={async (projectPath, label) => {
          try {
            const res = await api.addWorkspace(projectPath, label);
            setScopes(res.scopes);
            setActiveScopeId(res.scope.id);
            notify('success', `已绑定工作区：${res.scope.label}`);
          } catch (err) {
            notify('error', (err as Error).message);
            throw err;
          }
        }}
        onRemoveWorkspace={async (id) => {
          try {
            const res = await api.removeWorkspace(id);
            setScopes(res.scopes);
            if (activeScopeId === id) setActiveScopeId('global');
            notify('info', '已取消绑定该项目工作区');
          } catch (err) {
            notify('error', (err as Error).message);
          }
        }}
        overview={overview}
        suitesCount={{
          active: suites.filter((s) => s.status !== 'inactive').length,
          total: suites.length,
        }}
        themeState={themeState}
        petState={petState}
        onQuickToggleTheme={(enabled) => void handleToggleTheme(enabled)}
        onQuickTogglePet={(launch) => void handleTogglePetOverlay(launch)}
        onShutdownSuite={() => void handleShutdownSuite()}
        onOpenSearch={() => setSearchOpen(true)}
        palette={palette}
        onChangePalette={setPalette}
      >
        {activeTab === 'overview' && (
          <OverviewView
            overview={overview}
            suites={suites}
            plugins={plugins}
            skills={skills}
            mcps={mcps}
            themeState={themeState}
            petState={petState}
            loading={loading}
            onNavigate={(tab) => setActiveTab(tab)}
            onRefresh={() => void loadAll(activeScopeId)}
            onToggleTheme={(enabled) => void handleToggleTheme(enabled)}
            onSelectThemePalette={(paletteId) =>
              void handlePatchTheme(buildPalettePresetPatch(paletteId))
            }
            onTogglePetOverlay={(launch) => void handleTogglePetOverlay(launch)}
            onQuickBackup={async () => {
              try {
                await api.createBackup(activeScopeId, '总览一键保护快照');
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', '配置快照已保存');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
          />
        )}

        {activeTab === 'theme' && (
          <ThemeStudioView
            themeState={themeState}
            installSource={hostPayloadSource}
            syncConsolePalette={syncConsolePalette}
            onToggleSyncConsolePalette={setSyncConsolePalette}
            onPatchSettings={handlePatchTheme}
            onToggleEnabled={handleToggleTheme}
            onTakeover={async () => {
              try {
                const next = await api.takeoverTheme();
                setThemeState(next);
                notify('success', '已清理旧皮肤残留并接管应用');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onUndo={async () => {
              try {
                const next = await api.undoTheme();
                setThemeState(next);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onReset={async () => {
              try {
                const next = await api.resetTheme();
                setThemeState(next);
                notify('info', '皮肤设置已重置为默认值');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onSaveCustomPalette={async (payload) => {
              try {
                const next = await api.saveCustomPalette(payload);
                setThemeState(next);
                notify('success', `已保存自定义配色「${payload.name}」`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
          />
        )}

        {activeTab === 'pet' && (
          <PetCompanionView
            petState={petState}
            onLaunchOverlay={() => handleTogglePetOverlay(true)}
            onStopOverlay={() => handleTogglePetOverlay(false)}
            onPatchSettings={async (patch: Partial<PetSettings>) => {
              try {
                const next = await api.patchPetSettings(patch);
                setPetState(next);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onCommand={async (command, payload) => {
              try {
                const next = await api.sendPetCommand(command, payload);
                setPetState(next);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onPointerAction={async (action) => {
              try {
                const next = await api.sendPetPointer(action);
                setPetState(next);
              } catch {
                // ignore
              }
            }}
            onSendTestNotification={async () => {
              try {
                await api.notifyPet({
                  title: 'Antigravity Together 中枢联动',
                  body: '磁贴皮肤、星语桌宠与插件工作台已无缝合体！',
                  detail: '所有开关与状态实时同步中',
                  expression: 'proud',
                });
                notify('success', '已向星语桌宠发送测试联动气泡');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onAuditionSound={handleAuditionSound}
            onPlayInteractionSound={(type) => playPetAudioType(type, false)}
          />
        )}

        {activeTab === 'suites' && (
          <SuitesView
            suites={suites}
            hotPlugGuide={hotPlugGuide}
            onToggleSuite={async (suiteId, enabled) => {
              try {
                const res = await api.toggleSuite(activeScopeId, suiteId, enabled);
                await loadAll(activeScopeId);
                const sharedNote =
                  res.skippedSharedPlugins.length > 0
                    ? `（已跳过共享迁移总包 ${res.skippedSharedPlugins.join(', ')}）`
                    : '';
                notify(
                  'success',
                  `已完成热插拔：${res.changedCount} 项已${enabled ? '启用' : '移入保险箱暂存'}${sharedNote}`,
                );
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onConsolidateSuite={async (suiteId) => {
              try {
                const res = await api.consolidateSuite(activeScopeId, suiteId);
                await loadAll(activeScopeId);
                notify('success', `已收编为独立插件：${res.created.displayName || res.created.name}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onToggleMember={async (member, enabled) => {
              try {
                if (member.kind === 'plugin') {
                  await api.togglePlugin(activeScopeId, member.id, enabled);
                } else if (member.kind === 'skill') {
                  if (member.source === 'plugin' && member.pluginDir) {
                    await api.togglePluginSkill(activeScopeId, member.pluginDir, member.id, enabled);
                  } else {
                    await api.toggleSkill(activeScopeId, member.id, enabled);
                  }
                } else if (member.kind === 'mcp') {
                  if (member.source === 'plugin' && member.pluginDir) {
                    await api.togglePluginMcpServer(activeScopeId, member.pluginDir, member.id, enabled);
                  } else {
                    await api.toggleMcpServer(activeScopeId, member.id, enabled);
                  }
                }
                await loadAll(activeScopeId);
                notify(
                  'success',
                  `${member.friendlyLabel} 已${enabled ? '启用' : '暂存进保险箱'}`,
                );
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onJumpToPlugin={(dirName) => {
              setSelectedKey(dirName);
              setActiveTab('plugins');
            }}
          />
        )}

        {activeTab === 'plugins' && (
          <PluginsView
            plugins={plugins}
            skills={skills}
            mcps={mcps}
            rules={rulesSummary?.items || []}
            selectedKey={selectedKey}
            onClearSelectedKey={() => setSelectedKey(undefined)}
            onTogglePlugin={async (dirName, enabled) => {
              try {
                await api.togglePlugin(activeScopeId, dirName, enabled);
                await loadAll(activeScopeId);
                notify('success', `插件 ${dirName} 已${enabled ? '启用' : '停用'}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onDeletePlugin={async (dirName) => {
              try {
                await api.deletePlugin(activeScopeId, dirName);
                await loadAll(activeScopeId);
                notify('success', `已卸载插件 ${dirName}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onPackPlugin={async (payload) => {
              try {
                const res = await api.packPlugin(activeScopeId, payload);
                await loadAll(activeScopeId);
                notify('success', `已生成插件包 ${res.created.name}`);
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
          />
        )}

        {activeTab === 'skills' && (
          <SkillsView
            scopeId={activeScopeId}
            skills={skills}
            selectedKey={selectedKey}
            onClearSelectedKey={() => setSelectedKey(undefined)}
            onNotify={notify}
            onToggleSkill={async (dirName, enabled) => {
              try {
                const res = await api.toggleSkill(activeScopeId, dirName, enabled);
                setSkills(res.items);
                await refreshOverviewAndBackups(activeScopeId);
                notify(
                  'success',
                  enabled
                    ? `技能 ${dirName} 已恢复启用`
                    : `技能 ${dirName} 已移入保险箱暂存`,
                );
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onCreateSkill={async (payload) => {
              try {
                const res = await api.createSkill(activeScopeId, payload);
                setSkills(res.items);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已创建技能 ${res.detail.name}`);
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
            onSaveSkill={async (dirName, content) => {
              try {
                const res = await api.saveSkill(activeScopeId, dirName, content);
                setSkills(res.items);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已保存技能 ${dirName}`);
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
            onDeleteSkill={async (dirName) => {
              try {
                const res = await api.deleteSkill(activeScopeId, dirName);
                setSkills(res.items);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已删除技能 ${dirName}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
          />
        )}

        {activeTab === 'mcp' && (
          <McpView
            scopeId={activeScopeId}
            mcps={mcps}
            rawActiveJson={rawMcpJson}
            selectedKey={selectedKey}
            onClearSelectedKey={() => setSelectedKey(undefined)}
            onNotify={notify}
            onToggleMcp={async (name, enabled) => {
              try {
                const res = await api.toggleMcpServer(activeScopeId, name, enabled);
                setMcps(res.items);
                setRawMcpJson(res.rawActiveJson);
                await refreshOverviewAndBackups(activeScopeId);
                notify(
                  'success',
                  enabled ? `MCP ${name} 已启用` : `MCP ${name} 已暂存进保险箱`,
                );
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onUpsertMcp={async (name, config, originalName) => {
              try {
                const res = await api.upsertMcpServer(activeScopeId, name, config, originalName);
                setMcps(res.items);
                setRawMcpJson(res.rawActiveJson);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已保存 MCP 服务 ${name}`);
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
            onDeleteMcp={async (name) => {
              try {
                const res = await api.deleteMcpServer(activeScopeId, name);
                setMcps(res.items);
                setRawMcpJson(res.rawActiveJson);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已删除 MCP 服务 ${name}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onSaveRawMcp={async (rawJson) => {
              try {
                const res = await api.saveRawMcpConfig(activeScopeId, rawJson);
                setMcps(res.items);
                setRawMcpJson(res.rawActiveJson);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', '已校验并保存 mcp_config.json');
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
          />
        )}

        {activeTab === 'rules' && (
          <RulesHooksView
            rulesSummary={rulesSummary}
            hooksData={hooksData}
            selectedKey={selectedKey}
            onClearSelectedKey={() => setSelectedKey(undefined)}
            onSaveRule={async (relativePath, content) => {
              try {
                const res = await api.saveRule(activeScopeId, relativePath, content);
                setRulesSummary(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已保存规则 ${relativePath}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onCreateRule={async (fileName, content) => {
              try {
                const res = await api.createRule(activeScopeId, fileName, content);
                setRulesSummary(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已新建规则 ${fileName}`);
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
            onDeleteRule={async (relativePath) => {
              try {
                const res = await api.deleteRule(activeScopeId, relativePath);
                setRulesSummary(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已删除规则 ${relativePath}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onToggleHook={async (name, enabled) => {
              try {
                const res = await api.toggleHook(activeScopeId, name, enabled);
                setHooksData(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `钩子 ${name} 已${enabled ? '启用' : '停用'}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onSaveRawHooks={async (rawJson) => {
              try {
                const res = await api.saveRawHooks(activeScopeId, rawJson);
                setHooksData(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', '已保存 hooks.json');
              } catch (err) {
                notify('error', (err as Error).message);
                throw err;
              }
            }}
            onDeleteHook={async (name) => {
              try {
                const res = await api.deleteHook(activeScopeId, name);
                setHooksData(res);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', `已删除钩子 ${name}`);
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
          />
        )}

        {activeTab === 'import' && (
          <ImportView
            scopeId={activeScopeId}
            onAfterImport={() => loadAll(activeScopeId)}
            onNotify={notify}
          />
        )}

        {activeTab === 'backups' && (
          <BackupsView
            backups={backups}
            onCreateBackup={async (reason) => {
              try {
                const res = await api.createBackup(activeScopeId, reason);
                setBackups(res.items);
                await refreshOverviewAndBackups(activeScopeId);
                notify('success', '已创建备份快照');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
            onRestoreBackup={async (id) => {
              try {
                await api.restoreBackup(activeScopeId, id);
                await loadAll(activeScopeId);
                notify('success', '已成功恢复历史快照');
              } catch (err) {
                notify('error', (err as Error).message);
              }
            }}
          />
        )}
      </Layout>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        plugins={plugins}
        skills={skills}
        mcps={mcps}
        rules={rulesSummary?.items || []}
        palettes={themeState?.palettes || []}
        onSelectThemePalette={(paletteId) =>
          void handlePatchTheme({ paletteId, customColors: {} })
        }
        onNavigate={(tab, key) => {
          setActiveTab(tab);
          setSelectedKey(key);
        }}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
