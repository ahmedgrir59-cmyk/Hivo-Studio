import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, ChevronRight, File as FileIcon, FileText, Folder, HardDrive, Home, LayoutGrid, List, Search, Star, User } from "lucide-react";
import { useLocale } from "./locale";
import type { SentFile } from "./activity-store";
import { listDirectory, listFileRoots, type FsEntry, type FsRoot } from "../../lib/tauri";

export type ProducedGroup = { chat: string; files: Array<{ path: string }> };
type Row = { key: string; name: string; sub?: string; isDir: boolean; size?: number | null; at?: number | null; path?: string; fsPath?: string };
type View = { kind: "model" } | { kind: "me" } | { kind: "starred" } | { kind: "fs"; path: string; label: string };
type Starred = { path: string; name: string; isDir: boolean };
type Loaded = { entries: FsEntry[]; truncated: boolean } | { error: string };

const STAR_KEY = "hivo.files.starred.v1";
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const formatSize = (b: number) => b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(1)} GB`;
const loadStars = (): Starred[] => { try { const v = JSON.parse(localStorage.getItem(STAR_KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };

/**
 * Drive-style file manager. Three kinds of content, all real:
 * files the model produced (saved sessions), files the user sent (names only), and a read-only
 * browser for folders on this computer through the desktop backend. No fake owners or sharing.
 */
export default function StudioFiles({ produced, sent, chatTitleFor, diskUsed, diskTotal, diskMount, onOpenFile, onBack }: {
  produced: ProducedGroup[] | null; sent: SentFile[]; chatTitleFor: (sessionId: string) => string | undefined;
  diskUsed?: number; diskTotal?: number; diskMount?: string; onOpenFile: (path: string) => void; onBack: () => void;
}) {
  const { t, language } = useLocale();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const [view, setView] = useState<View>({ kind: "model" });
  const [group, setGroup] = useState<string | null>(null);
  const [roots, setRoots] = useState<FsRoot[] | null>(null);
  const [rootsError, setRootsError] = useState("");
  const [dirs, setDirs] = useState<Record<string, Loaded>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<"name" | "size" | "modified">("name");
  const [grid, setGrid] = useState(false);
  const [stars, setStars] = useState<Starred[]>(loadStars);

  useEffect(() => { let alive = true; listFileRoots().then((r) => { if (alive) setRoots(r); }).catch((e) => { if (alive) { setRoots([]); setRootsError(String(e instanceof Error ? e.message : e)); } }); return () => { alive = false; }; }, []);
  const load = useCallback((path: string) => {
    setDirs((c) => c[path] ? c : { ...c, [path]: { entries: [], truncated: false } });
    listDirectory(path).then((l) => setDirs((c) => ({ ...c, [path]: { entries: l.entries, truncated: l.truncated } }))).catch((e) => setDirs((c) => ({ ...c, [path]: { error: String(e instanceof Error ? e.message : e) } })));
  }, []);
  const toggleStar = (s: Starred) => setStars((cur) => { const next = cur.some((x) => x.path === s.path) ? cur.filter((x) => x.path !== s.path) : [...cur, s]; try { localStorage.setItem(STAR_KEY, JSON.stringify(next)); } catch { /* session only */ } return next; });
  const isStar = (p?: string) => Boolean(p && stars.some((s) => s.path === p));
  const goFs = (path: string, label: string) => { setView({ kind: "fs", path, label }); setQuery(""); if (!dirs[path]) load(path); };
  const toggleOpen = (path: string) => { setOpen((o) => ({ ...o, [path]: !o[path] })); if (!dirs[path]) load(path); };

  const modelRows = useMemo(() => (produced ?? []).filter((g) => !group || g.chat === group).flatMap((g) => g.files.map<Row>((f) => ({ key: `${g.chat}:${f.path}`, name: baseName(f.path), sub: g.chat, isDir: false, path: f.path }))), [produced, group]);
  const meRows = useMemo(() => sent.map<Row>((f) => ({ key: f.id, name: f.name, sub: chatTitleFor(f.sessionId) || f.project || t("Unknown chat"), isDir: false, size: f.size, at: f.at })).filter((r) => !group || r.sub === group), [sent, group, chatTitleFor, t]);
  const modelGroups = (produced ?? []).map((g) => g.chat);
  const meGroups = [...new Set(meRows.length || !group ? sent.map((f) => chatTitleFor(f.sessionId) || f.project || t("Unknown chat")) : [])];

  let rows: Row[] = [];
  let loading = false; let error = ""; let truncated = false;
  if (view.kind === "model") { rows = modelRows; loading = produced === null; }
  else if (view.kind === "me") rows = meRows;
  else if (view.kind === "starred") rows = stars.map((s) => ({ key: s.path, name: s.name, isDir: s.isDir, fsPath: s.isDir ? s.path : undefined, path: s.isDir ? undefined : s.path, sub: s.path }));
  else { const d = dirs[view.path]; if (!d) loading = true; else if ("error" in d) error = d.error; else { rows = d.entries.map((e) => ({ key: e.path, name: e.name, isDir: e.isDir, size: e.size, at: e.modifiedMs, fsPath: e.isDir ? e.path : undefined, path: e.path })); truncated = d.truncated; } }
  const q = query.trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
  rows = [...rows].sort((a, b) => (b.isDir ? 1 : 0) - (a.isDir ? 1 : 0) || (sortKey === "size" ? (b.size ?? 0) - (a.size ?? 0) : sortKey === "modified" ? (b.at ?? 0) - (a.at ?? 0) : a.name.localeCompare(b.name, locale)));

  const title = view.kind === "model" ? t("From the model") : view.kind === "me" ? t("From me") : view.kind === "starred" ? t("Starred") : view.label;
  const crumb = view.kind === "fs" ? view.path : group ? `${title} · ${group}` : title;
  const rootIcon = (kind: string) => kind === "drive" ? HardDrive : kind === "home" ? Home : Folder;
  const pct = diskTotal && diskUsed !== undefined ? Math.round((diskUsed / diskTotal) * 100) : null;
  const gb = (n: number) => (n / 1073741824).toFixed(0);

  const DirNode = ({ path, label, depth }: { path: string; label: string; depth: number }) => {
    const d = dirs[path]; const kids = d && "entries" in d ? d.entries.filter((e) => e.isDir) : [];
    const active = view.kind === "fs" && view.path === path;
    return <div>
      <div className={`fm-node ${active ? "is-active" : ""}`} style={{ paddingInlineStart: 8 + depth * 14 }}>
        <button type="button" className="fm-chevron" aria-label={t("Expand")} aria-expanded={Boolean(open[path])} onClick={() => toggleOpen(path)}><ChevronRight size={13} strokeWidth={1.8} className={open[path] ? "is-open" : ""} /></button>
        <button type="button" className="fm-node-main" onClick={() => { goFs(path, label); if (!open[path]) toggleOpen(path); }}><Folder size={15} strokeWidth={1.8} /><span>{label}</span></button>
      </div>
      {open[path] ? kids.map((k) => <DirNode key={k.path} path={k.path} label={k.name} depth={depth + 1} />) : null}
    </div>;
  };

  return <section className="studio-files-screen" aria-label={t("Files")}>
    <div className="studio-overview-inner fm-inner">
      <button type="button" className="studio-back-pill" onClick={onBack}>← {t("Back")}</button>
      <header className="studio-overview-head"><div><h1>{t("Files")}</h1><p>{t("Files the model sent you, files you sent, and folders on this computer. Read only.")}</p></div></header>
      <div className="fm-layout">
        <aside className="fm-tree">
          <div className="fm-tree-scroll">
            <button type="button" className={`fm-root ${view.kind === "model" && !group ? "is-active" : ""}`} onClick={() => { setView({ kind: "model" }); setGroup(null); }}><Bot size={16} strokeWidth={1.8} /><span>{t("From the model")}</span><em>{(produced ?? []).reduce((n, g) => n + g.files.length, 0)}</em></button>
            {modelGroups.map((g) => <button type="button" key={g} className={`fm-sub ${view.kind === "model" && group === g ? "is-active" : ""}`} onClick={() => { setView({ kind: "model" }); setGroup(g); }}><Folder size={14} strokeWidth={1.8} /><span>{g}</span></button>)}
            <button type="button" className={`fm-root ${view.kind === "me" && !group ? "is-active" : ""}`} onClick={() => { setView({ kind: "me" }); setGroup(null); }}><User size={16} strokeWidth={1.8} /><span>{t("From me")}</span><em>{sent.length}</em></button>
            {meGroups.map((g) => <button type="button" key={g} className={`fm-sub ${view.kind === "me" && group === g ? "is-active" : ""}`} onClick={() => { setView({ kind: "me" }); setGroup(g); }}><Folder size={14} strokeWidth={1.8} /><span>{g}</span></button>)}
            <button type="button" className={`fm-root ${view.kind === "starred" ? "is-active" : ""}`} onClick={() => { setView({ kind: "starred" }); setGroup(null); }}><Star size={16} strokeWidth={1.8} /><span>{t("Starred")}</span><em>{stars.length}</em></button>
            <div className="fm-section">{t("This computer")}</div>
            {roots === null ? <p className="fm-note">{t("Loading…")}</p> : roots.length === 0 ? <p className="fm-note">{rootsError ? t("Browsing needs the desktop app.") : t("No folders found.")}</p> : roots.map((r) => { const Icon = rootIcon(r.kind); return <div key={r.path}>
              <div className={`fm-node ${view.kind === "fs" && view.path === r.path ? "is-active" : ""}`}><button type="button" className="fm-chevron" aria-label={t("Expand")} aria-expanded={Boolean(open[r.path])} onClick={() => toggleOpen(r.path)}><ChevronRight size={13} strokeWidth={1.8} className={open[r.path] ? "is-open" : ""} /></button><button type="button" className="fm-node-main" onClick={() => { goFs(r.path, r.name); if (!open[r.path]) toggleOpen(r.path); }}><Icon size={15} strokeWidth={1.8} /><span>{r.name}</span></button></div>
              {open[r.path] && dirs[r.path] && "entries" in dirs[r.path] ? (dirs[r.path] as { entries: FsEntry[] }).entries.filter((e) => e.isDir).map((k) => <DirNode key={k.path} path={k.path} label={k.name} depth={1} />) : null}
            </div>; })}
          </div>
          <div className="fm-storage">{pct !== null ? <><div><span>{t("Storage")}</span><b>{pct}% {t("full")}</b></div><div className="studio-bar"><i style={{ width: `${pct}%` }} /></div><small>{gb(diskUsed!)} GB {t("of")} {gb(diskTotal!)} GB {t("used")}{diskMount ? ` · ${diskMount}` : ""}</small></> : <small>{t("Storage readings unavailable")}</small>}</div>
        </aside>
        <div className="fm-main">
          <div className="fm-toolbar">
            <strong title={crumb}>{crumb}</strong>
            <label className="studio-files-search"><Search size={15} strokeWidth={1.8} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search files")} aria-label={t("Search files")} /></label>
            <div className="studio-seg" role="group"><button type="button" aria-pressed={!grid} aria-label={t("List view")} onClick={() => setGrid(false)}><List size={15} strokeWidth={1.8} /></button><button type="button" aria-pressed={grid} aria-label={t("Grid view")} onClick={() => setGrid(true)}><LayoutGrid size={15} strokeWidth={1.8} /></button></div>
          </div>
          {loading ? <p className="studio-profile-empty">{t("Loading…")}</p> : error ? <p className="fm-error" role="alert">{t("This folder can't be read.")} <small>{error}</small></p> : rows.length === 0
            ? <p className="studio-profile-empty">{q ? t("No files match your search.") : view.kind === "model" ? t("No files produced yet.") : view.kind === "me" ? t("You haven't sent any files to the model yet. Files you attach in a chat will be listed here.") : view.kind === "starred" ? t("Star a file or folder to find it here.") : t("This folder is empty.")}</p>
            : <div className={grid ? "fm-grid" : "fm-table"} role={grid ? undefined : "table"}>
              {grid ? null : <div className="fm-head" role="row"><button type="button" onClick={() => setSortKey("name")} aria-pressed={sortKey === "name"}>{t("Name")}</button><button type="button" onClick={() => setSortKey("size")} aria-pressed={sortKey === "size"}>{t("Size")}</button><button type="button" onClick={() => setSortKey("modified")} aria-pressed={sortKey === "modified"}>{t("Modified")}</button></div>}
              {rows.map((r) => {
                const starPath = r.fsPath ?? r.path;
                const Icon = r.isDir ? Folder : /\.(md|txt|json|ts|tsx|js|css|html|rs|py)$/i.test(r.name) ? FileText : FileIcon;
                const activate = () => { if (r.fsPath) { goFs(r.fsPath, r.name); } else if (r.path && view.kind === "model") onOpenFile(r.path); };
                return <div className="fm-row" role="row" key={r.key}>
                  <button type="button" className="fm-name" onClick={activate} disabled={!r.fsPath && !(r.path && view.kind === "model")}><span className="studio-file-icon"><Icon size={16} strokeWidth={1.8} /></span><span><b>{r.name}</b>{r.sub ? <small>{r.sub}</small> : null}</span></button>
                  {starPath && view.kind !== "me" ? <button type="button" className={`fm-star ${isStar(starPath) ? "is-on" : ""}`} aria-pressed={isStar(starPath)} aria-label={t("Star")} onClick={() => toggleStar({ path: starPath, name: r.name, isDir: r.isDir })}><Star size={14} strokeWidth={1.8} /></button> : <span />}
                  <span className="fm-size">{r.size != null ? formatSize(r.size) : "—"}</span>
                  <span className="fm-mod">{r.at ? new Date(r.at).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" }) : "—"}</span>
                </div>;
              })}
              {truncated ? <p className="fm-note">{t("Showing the first 2000 items.")}</p> : null}
            </div>}
          {view.kind === "me" ? <p className="studio-profile-note">{t("Only the name, size and date of what you sent are recorded on this computer. File contents are not kept.")}</p> : null}
          {view.kind === "fs" ? <p className="studio-profile-note">{t("Browsing is read only. Hivo lists names, sizes and dates and does not open or change these files.")}</p> : null}
        </div>
      </div>
    </div>
  </section>;
}
