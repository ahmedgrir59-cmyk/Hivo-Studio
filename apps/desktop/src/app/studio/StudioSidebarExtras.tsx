import type { ReactNode } from "react";
import { Archive, Cpu, History, Pin, Trash2 } from "lucide-react";
import { useLocale } from "./locale";

type ModelTile = { id: string; name: string };
export type PinnedChat = { id: string; title: string; workspaceName: string; model?: string; messageCount?: number };

/** Small selectable tiles for the models the provider really reports. Hidden until at least two exist. */
export function SidebarModelTiles({ models, selected, busy, onSelect }: { models: ModelTile[]; selected: string; busy: boolean; onSelect: (name: string) => void }) {
  const { t } = useLocale();
  if (models.length < 2) return null;
  const ordered = [...models].sort((a, b) => (a.name === selected ? -1 : b.name === selected ? 1 : 0)).slice(0, 3);
  return (
    <div className="sbx-block" aria-label={t("Model")}>
      <span className="sbx-label">{t("Model")}</span>
      <div className="sbx-tiles" role="radiogroup" aria-label={t("Model")}>
        {ordered.map((model) => (
          <button key={model.id} type="button" role="radio" aria-checked={model.name === selected} className={`sbx-tile${model.name === selected ? " is-selected" : ""}`} disabled={busy} title={model.name} onClick={() => model.name !== selected && onSelect(model.name)}>
            <Cpu size={16} strokeWidth={1.8} /><span>{model.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Cards for chats the user pinned. Hidden when nothing is pinned. */
export function SidebarPinned({ chats, activeId, onOpen }: { chats: PinnedChat[]; activeId?: string; onOpen: (id: string) => void }) {
  const { t } = useLocale();
  if (!chats.length) return null;
  return (
    <div className="sbx-block">
      <span className="sbx-label">{t("Pinned")}</span>
      {chats.slice(0, 3).map((chat) => (
        <button key={chat.id} type="button" className={`sbx-pinned${chat.id === activeId ? " is-active" : ""}`} onClick={() => onOpen(chat.id)} title={chat.title}>
          <Pin size={15} strokeWidth={1.8} /><span className="sbx-pinned-text"><strong>{chat.title}</strong><small>{chat.workspaceName}</small>{chat.model || chat.messageCount ? <span className="sbx-pinned-meta">{chat.model ? <em className="sbx-chip">{chat.model}</em> : null}{chat.messageCount ? <span>{chat.messageCount} {t("messages")}</span> : null}</span> : null}</span>
        </button>
      ))}
    </div>
  );
}

export function SidebarQuickActions({ archivedCount, trashedCount, onHistory, onArchive, onTrash }: { archivedCount: number; trashedCount: number; onHistory: () => void; onArchive: () => void; onTrash: () => void }) {
  const { t } = useLocale();
  const rows: Array<{ key: string; icon: ReactNode; label: string; count?: number; run: () => void }> = [
    { key: "history", icon: <History size={16} strokeWidth={1.8} />, label: t("History"), run: onHistory },
    { key: "archive", icon: <Archive size={16} strokeWidth={1.8} />, label: t("Archive"), count: archivedCount, run: onArchive },
    { key: "trash", icon: <Trash2 size={16} strokeWidth={1.8} />, label: t("Trash"), count: trashedCount, run: onTrash }
  ];
  return (
    <div className="sbx-block sbx-quick">
      <span className="sbx-label">{t("Quick actions")}</span>
      {rows.map((row) => (
        <button key={row.key} type="button" className="sbx-quick-row" onClick={row.run}>{row.icon}<span>{row.label}</span>{row.count ? <em>{row.count}</em> : null}</button>
      ))}
    </div>
  );
}
