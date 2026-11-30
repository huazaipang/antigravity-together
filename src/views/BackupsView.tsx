import { useState } from 'react';
import { History, RotateCcw, ShieldCheck, Plus } from 'lucide-react';
import type { BackupSnapshot } from '../../shared/types';
import { MetroTile } from '../components/MetroTile';

interface BackupsViewProps {
  backups: BackupSnapshot[];
  onCreateBackup: (reason?: string) => Promise<void>;
  onRestoreBackup: (id: string) => Promise<void>;
}

export function BackupsView({
  backups,
  onCreateBackup,
  onRestoreBackup,
}: BackupsViewProps) {
  const [reason, setReason] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<BackupSnapshot | null>(null);
  const [restoring, setRestoring] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateBackup(reason.trim() || undefined);
      setReason('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
            时光机备份
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
            每次开关或修改核心配置前会自动保存快照（最多保留 30 份），误操作可随时一键回滚
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="备份备注（可选）..."
            className="px-3 py-1.5 text-xs metro-input w-48"
          />
          <button
            type="submit"
            disabled={creating}
            style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
            className="px-4 py-1.5 text-xs font-medium hover:brightness-110 flex items-center gap-1.5 disabled:opacity-50 rounded-none"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creating ? '备份中...' : '立即创建快照'}</span>
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="max-w-5xl">
          {backups.length === 0 ? (
            <div className="py-16 text-center border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">
              暂无历史快照，点击右上角可立即生成一份配置保护快照。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {backups.map((b, idx) => {
                const isLatest = idx === 0;
                return (
                  <MetroTile
                    key={b.id}
                    bg="var(--tile-backups)"
                    muted={!isLatest}
                    accentLeft="var(--vivid-backups)"
                    motif={isLatest ? 'arc' : 'none'}
                    className="min-h-[144px] p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <ShieldCheck
                            className={`w-4 h-4 shrink-0 ${
                              isLatest ? 'text-[var(--vivid-backups)]' : 'text-[var(--accent-gold)]'
                            }`}
                          />
                          <span className="text-[15px] font-semibold truncate">{b.reason}</span>
                        </div>
                        <div
                          className={`mt-1.5 flex items-center gap-2 text-xs tabular-nums ${
                            isLatest ? 'text-[var(--tile-fg-soft)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <span className="flex items-center gap-1">
                            <History className="w-3.5 h-3.5" />
                            {new Date(b.createdAt).toLocaleString('zh-CN')}
                          </span>
                          <span>·</span>
                          <span>{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setConfirmTarget(b)}
                        style={
                          isLatest
                            ? {
                                borderColor: 'var(--tile-btn-border)',
                                backgroundColor: 'var(--tile-btn-bg)',
                                color: 'var(--tile-fg)',
                              }
                            : undefined
                        }
                        className={`px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 shrink-0 rounded-none transition-colors ${
                          isLatest ? 'border hover:brightness-105' : 'metro-btn'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>恢复此快照</span>
                      </button>
                    </div>

                    <div className="mt-3.5 flex items-center gap-1.5 flex-wrap">
                      {isLatest && (
                        <span
                          style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                          className="px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          最新快照
                        </span>
                      )}
                      {b.files.map((f) => (
                        <span
                          key={f}
                          className={`px-1.5 py-0.5 font-mono text-[10px] ${
                            isLatest
                              ? 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                              : 'bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </MetroTile>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm metro-modal p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">确认恢复历史快照？</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              即将把配置文件回滚至{' '}
              <strong className="text-[var(--text-primary)]">
                {new Date(confirmTarget.createdAt).toLocaleString('zh-CN')}
              </strong>{' '}
              （{confirmTarget.reason}）。恢复前系统会自动把当前状态再存一份快照，不用担心丢失。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="px-3 py-1.5 text-xs metro-btn"
              >
                取消
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  setRestoring(true);
                  try {
                    await onRestoreBackup(confirmTarget.id);
                    setConfirmTarget(null);
                  } finally {
                    setRestoring(false);
                  }
                }}
                className="px-3.5 py-1.5 text-xs metro-btn-primary font-medium"
              >
                {restoring ? '恢复中...' : '确认回滚'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
