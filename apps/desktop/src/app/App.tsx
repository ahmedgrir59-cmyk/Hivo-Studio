import { ArrowLeft,
  Check,
  Archive,
  EyeOff,
  LockKeyhole,
  LockKeyholeOpen,
  PinOff,
  Shapes,
  ArrowUp,
  Bot,
  ChevronDown,
  Square,
  ChevronUp,
  Share2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  FileCode2,
  Cpu,
  Copy,
  Diff,
  FileStack,
  FileText,
  FolderOpen,
  Folders,
  FolderTree,
  GitBranch,
  HardDrive,
  Globe,
  Languages,
  LoaderCircle,
  MemoryStick,
  MessageCircle,
  MessageSquarePlus,
  Hexagon,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Pin,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  ShieldCheck,
  Sun,
  TerminalSquare,
  ToggleLeft,
  ToggleRight,
  Trash2,
  MessageSquare,
  History,
  MoreHorizontal,
  Pencil,
  Workflow,
  LayoutDashboard,
  UserRound,
  X
} from "lucide-react";
import type {
  AccessProfile,
  AgentRiskRef,
  AgentRuntimeSwarmNode,
  AgentRun,
  AppEvent,
  AgentWorkJournalEntry,
  AgentRuntimeSession,
  AgentWorkStatus,
  CommandRequest,
  CommandResult,
  DecisionRecord,
  EvidenceRef,
  FileEntry,
  GitStatus,
  ModelInfo,
  ModelProviderConfig,
  ModelProviderType,
  PatchChangeStats,
  RunMode,
  RunPhase,
  SafetySettings,
  WorkerSpec,
  WorkOrder,
  WorkspaceInfo
} from "@hivo/protocol";
import { accessProfileDefaults, defaultSafetySettings } from "@hivo/protocol";
import { useLocale } from "./studio/locale";
import { ChatPasswordDialog, useChatPrivacy } from "./studio/ChatPrivacy";
import LatticeLoader from "./studio/StudioLatticeLoader";
import { createPortal } from "react-dom";
import { StudioGlideSelect } from "./studio/StudioGlideSelect";
import { StudioSpringCheck } from "./studio/StudioSpringCheck";
import { StudioAnimatedList } from "./studio/StudioAnimatedList";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import {
  approveRuntimeCommandRequest,
  approveRuntimePatch,
  assertRuntimeAvailable,
  checkRuntimeHealth,
  createRuntimeSession,
  decideRuntimeProductSpec,
  decideRuntimeTechnicalPlan,
  getRuntimeSession,
  rejectRuntimePatch,
  renewRuntimeSessionToken,
  reportRuntimePatchApplyResult,
  RuntimeHttpError,
  type RuntimeEventSubscriptionState,
  RuntimeUnavailableError,
  runRuntimeTurn,
  startRuntimeRecursiveBranchExecution,
  subscribeRuntimeEvents
} from "../lib/agentRuntime";
import {
  clearModelProviderConfig,
  appendSessionEvent,
  applyRuntimePatch,
  createRuntimeRun,
  getCodeFreshnessStatus,
  getSavedRuntimeSession,
  getSystemResourceSnapshot,
  getGpuSnapshot,
  getGitDiff,
  getGitStatus,
  getModelProviderConfig,
  listAvailableModels,
  listWorkspaceFiles,
  openWorkspace,
  openExternalTarget,
  pickWorkspaceDirectory,
  readWorkspaceFile,
  rejectRuntimePatchViaRust,
  restartWithLatestCode,
  runWorkspaceCommand,
  upsertAgentRun,
  upsertOrchestrationRun,
  saveModelProviderConfig,
  saveMarkdownWithDialog,
  hasTauriRuntime,
  validateModelProvider,
  type CodeFreshnessStatus,
  type ModelProviderConfigInput
} from "../lib/tauri";
import type { SystemResourceSnapshot } from "../lib/tauri";
import { claimAutoRunCommandAttempt, eligibleAutoRunCommandRequests, executeRuntimeCommandRequest } from "../lib/terminalOrchestrator";
import { renewalDelayMs } from "../lib/session-token-renewal";
import { buildPrimaryActivityItems, describeCurrentStep, describeNextProgressStep, type ActivityStreamItem, type ActiveRuntimeCommand } from "./activityStream";
import { SwarmDock } from "./SwarmDock";
import { BeeImage, SemanticIcon, WingBackdrop } from "./studio/StudioBrand";
import HoldButton from "./studio/HoldButton";
import { useDismiss } from "./studio/useDismiss";
import StudioProfile from "./studio/StudioProfile";
import StudioOverview, { OverviewSubnav } from "./studio/StudioOverview";
import StudioFiles from "./studio/StudioFiles";
import StudioPreferences from "./studio/StudioPreferences";
import { applyDensity, getPrefs, playDoneChime, savePrefs, usePrefs } from "./studio/prefs-store";
import { finishRun, recordSentFiles, startRun, useActivityData, useActivityTracker, useSentFiles, type ActivityCategory } from "./studio/activity-store";
import StudioUsageChart, { type GpuInfo, type UsageSample } from "./studio/StudioUsageChart";
import { StudioPhaseCard, StudioResources, SessionSignal } from "./studio/StudioActivity";
import { StudioWorkbench } from "./studio/StudioWorkbench";
import { SidebarModelTiles, SidebarPinned, SidebarQuickActions } from "./studio/StudioSidebarExtras";
import { filesForTurn, getSessionPreview } from "./studio/workbench-model";
import { StudioDialog } from "./studio/StudioDialog";
import SwipeRow from "./studio/SwipeRow";
import FuseButton from "./studio/FuseButton";
import BranchedMenu from "./studio/BranchedMenu";
import { displayTasks, nextWorkbenchVisibility, readTheme, shouldOpenWorkbench, THEME_KEY, type StudioTheme } from "./studio/studio-state";
import { chooseSessionTitle, isUsableChatTitle } from "./studio/session-titles";
import { topicIconKey } from "./studio/topic-icons";
import { HexGlow } from "./studio/HexGlow";
import { titleForActiveSession, visibleChats, sortProjectsForSidebar, restoreFromTrash, retainRecentSessions, mergeTitleBackfill } from "./studio/sidebar-management";
import { attachableTextFile, formatAttachedTextContext } from "./studio/chat-attachments";
import { recoverUnsentDraft } from "./studio/submission-recovery";
import { useUiZoom, ZoomControl } from "./studio/useChatPanZoom";
import { HivoPet } from "./studio/HivoPet";

type ProviderPreset = {
  label: string;
  providerType: ModelProviderType;
  providerName: string;
  baseUrl: string;
};

type AccessOption = {
  value: AccessProfile;
  label: string;
  description: string;
};

type QueuedPrompt = {
  id: string;
  text: string;
  mode: "queued" | "steer";
};

type BottomView = "none" | "terminal" | "diff";

type RecentWorkspaceEntry = {
  path: string;
  name: string;
  lastOpenedAt: string;
  lastSessionId?: string;
};

type RecentSessionEntry = {
  id: string;
  workspacePath: string;
  workspaceName: string;
  title: string;
  status: string;
  updatedAt: string;
  lastViewedAt?: string;
};

type FileReference = {
  path: string;
  line: number;
  lineEnd?: number;
};

type ActiveFileReference = FileReference & {
  content: string;
  status: "loading" | "ready" | "failed";
  error?: string;
};

type StoredSessionToken = {
  token: string;
  expiresAt: string;
};

type FileExplorerProject = {
  path: string;
  name: string;
};

type FileTreeNode = {
  key: string;
  name: string;
  path: string;
  isDir: boolean;
  children: FileTreeNode[];
};

const RECENT_WORKSPACES_KEY = "hivo.recentWorkspaces";
const RECENT_SESSIONS_KEY = "hivo.recentSessions";
const LAST_WORKSPACE_KEY = "hivo.lastWorkspace";
const PROMPT_HISTORY_KEY = "hivo.promptHistory";
const COMPOSER_SCALE_KEY = "hivo.composerScale";
const FULL_ACCESS_WARNING_KEY = "hivo.fullAccessAcknowledged";
const RTL_TEXT_MODE_KEY = "hivo.rtlTextMode";
const SIDEBAR_WIDTH_KEY = "hivo.sidebarWidth.v2";
const SESSION_TOKENS_KEY = "hivo.sessionTokens";
const COLLAPSED_PROJECTS_KEY = "hivo.collapsedProjects";
const ARCHIVED_SESSIONS_KEY = "hivo.archivedSessions";
const PINNED_SESSIONS_KEY = "hivo.pinnedSessions";
const SESSION_TITLE_MIGRATION_KEY = "hivo.sessionTitleMigration.v2";
const PROJECT_ALIASES_KEY = "hivo.projectAliases.v1";
const HIDDEN_PROJECTS_KEY = "hivo.hiddenProjects.v1";
const DELETED_SESSIONS_KEY = "hivo.trashedSessions.v1";
const PINNED_PROJECTS_KEY = "hivo.pinnedProjects.v1";
const ARCHIVED_PROJECTS_KEY = "hivo.archivedProjects.v1";
const PROJECT_ICONS_KEY = "hivo.projectIconOverrides.v1";
const CHAT_ICONS_KEY = "hivo.chatIconOverrides.v1";
const CHAT_AUTO_ICONS_KEY = "hivo.chatAutoIcons.v1";
const AVAILABLE_TOPIC_ICONS = [
  { key: "calculator", label: "Calculator" }, { key: "hospital", label: "Hospital" },
  { key: "website", label: "Website" }, { key: "database", label: "Database" },
  { key: "design", label: "Design" }, { key: "code", label: "Code" },
  { key: "debug", label: "Debugging" }, { key: "test", label: "Testing" },
  { key: "education", label: "Education" }, { key: "store", label: "Shop" },
  { key: "security", label: "Security" }, { key: "data", label: "Analytics" },
  { key: "asterisk", label: "Claude star" }, { key: "bloom", label: "Bloom" },
  { key: "wave", label: "Wave" }, { key: "orbit", label: "Orbit" },
  { key: "docs", label: "Documents" }, { key: "terminal", label: "Terminal" },
  { key: "branch", label: "Git" }, { key: "plan", label: "Planning" },
  { key: "server", label: "Server" }, { key: "finance", label: "Finance" },
  { key: "media", label: "Images" }, { key: "game", label: "Games" },
  { key: "mail", label: "Email" }, { key: "mobile", label: "Mobile" },
  { key: "robot", label: "Automation" }, { key: "health", label: "Health" }
] as const;
const PET_VISIBLE_KEY = "hivo.petVisible";
const AUTO_RESTART_ATTEMPT_KEY = "hivo.latestCodeAutoRestartAttempt";
const INITIAL_SSE_STATE: RuntimeEventSubscriptionState = {
  status: "disconnected",
  connected: false,
  disconnected: true,
  reconnecting: false,
  unauthorized: false,
  tokenExpired: false,
  retryAttempt: 0
};
const MIGRATED_STORAGE_KEYS = [
  RECENT_WORKSPACES_KEY,
  RECENT_SESSIONS_KEY,
  LAST_WORKSPACE_KEY,
  PROMPT_HISTORY_KEY,
  COMPOSER_SCALE_KEY,
  FULL_ACCESS_WARNING_KEY,
  RTL_TEXT_MODE_KEY,
  SIDEBAR_WIDTH_KEY,
  SESSION_TOKENS_KEY,
  COLLAPSED_PROJECTS_KEY,
  ARCHIVED_SESSIONS_KEY,
  PINNED_SESSIONS_KEY,
  SESSION_TITLE_MIGRATION_KEY,
  PROJECT_ALIASES_KEY,
  HIDDEN_PROJECTS_KEY
];
const MAX_RECENT_WORKSPACES = 50;
const MAX_RECENT_SESSIONS = 200;
const MAX_PROMPT_HISTORY = 50;
const MAX_SESSION_TITLE_WORDS = 4;
const MAX_VISIBLE_PROJECT_SESSIONS = 5;
const DEFAULT_COMPOSER_SCALE = 1;
const MIN_COMPOSER_SCALE = 0.55;
const MAX_COMPOSER_SCALE = 1.35;
const COMPOSER_SCALE_STEP = 0.1;
const DEFAULT_SIDEBAR_WIDTH = 320;
const MIN_SIDEBAR_WIDTH = 236;
const MAX_SIDEBAR_WIDTH = 520;
/* Base proportion: sidebar + rail is about 21% of the window (267px at 1280), kept between 240 and 360px until she drags it. */
const defaultSidebarWidthFor = (windowWidth: number) => Math.min(360, Math.max(240, Math.round(windowWidth * 0.209)));
const COLLAPSED_SIDEBAR_WIDTH = 76;
const CODE_FRESHNESS_POLL_MS = 2_000;
const AUTO_RESTART_DEBOUNCE_MS = 1_500;

const providerPresets: ProviderPreset[] = [
  {
    label: "Ollama",
    providerType: "ollama",
    providerName: "Ollama",
    baseUrl: "http://localhost:11434"
  },
  {
    label: "OpenAI-compatible custom API",
    providerType: "openai_compatible",
    providerName: "OpenAI-compatible custom API",
    baseUrl: "https://api.openai.com"
  },
  {
    label: "OpenRouter-compatible custom API",
    providerType: "openai_compatible",
    providerName: "OpenRouter",
    baseUrl: "https://openrouter.ai/api"
  },
  {
    label: "Local/private OpenAI-compatible server",
    providerType: "openai_compatible",
    providerName: "Private OpenAI-compatible server",
    baseUrl: "http://localhost:8000"
  }
];

const defaultProviderForm: ModelProviderConfigInput = {
  id: "default",
  providerType: "ollama",
  providerName: "Ollama",
  baseUrl: "http://localhost:11434",
  selectedModel: "",
  routerModel: "",
  verifierModel: "",
  embeddingModel: "",
  apiKey: ""
};

const starterPrompts = [
  "Explain this project to me",
  "Analyze the workspace and suggest the safest first change"
];

const accessOptions: AccessOption[] = [
  {
    value: "full_access",
    label: "Full Access",
    description: "Trusted local mode: write files, apply validated patches, and run requested setup/dev/test commands automatically."
  },
  {
    value: "default_permissions",
    label: "Default",
    description: "Keep the guarded default workflow with manual review for anything beyond the safest commands."
  },
  {
    value: "bounded_autonomy",
    label: "Bounded",
    description: "Auto-run safe project commands inside the workspace. Risky, background, admin, or outside-workspace commands still need approval or stop safely."
  }
];

function isPreSessionErrorMessage(msg: string): boolean {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  if (
    lower.startsWith("select a workspace") ||
    lower.startsWith("workspace open:") ||
    lower === "workspace selection canceled." ||
    lower === "input size reset." ||
    lower.startsWith("input size ") ||
    lower.startsWith("plan mode enabled") ||
    lower.startsWith("model provider saved") ||
    lower.startsWith("model provider configuration cleared") ||
    lower.startsWith("restarting hivo") ||
    lower.startsWith("new chat ready") ||
    lower.startsWith("restored session:") ||
    lower.startsWith("archived chat:") ||
    lower.startsWith("inspecting files in")
  ) {
    return false;
  }
  return (
    msg.startsWith("Error:") ||
    lower.includes("error") ||
    lower.includes("failed") ||
    lower.includes("unavailable") ||
    lower.includes("valid model provider") ||
    lower.includes("open a workspace before starting") ||
    lower.includes("write a task in the input area first")
  );
}

function cleanPreSessionErrorMessage(msg: string): string {
  return msg.replace(/^(?:Error|RuntimeHttpError):\s*/i, "");
}

function SidebarMenu({ children }: { children: ReactNode }) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const [host, setHost] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const holder = anchorRef.current?.parentElement;
    if (!holder) return;
    const rect = holder.getBoundingClientRect();
    const width = 195;
    const rtl = getComputedStyle(holder).direction === "rtl";
    let left = rtl ? rect.left : rect.right - width;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const style: CSSProperties = { position: "fixed", right: "auto", left, width, zIndex: 400, overflowY: "auto" };
    if (below >= 250 || below >= above) { style.top = rect.bottom + 4; style.bottom = "auto"; style.maxHeight = Math.max(140, below); }
    else { style.bottom = window.innerHeight - rect.top + 4; style.top = "auto"; style.maxHeight = Math.max(140, above); }
    setPlace(style);
    setHost(holder.closest(".studio-shell") ?? document.body);
  }, []);
  return <>
    <span ref={anchorRef} aria-hidden="true" style={{ display: "none" }} />
    {place && host ? createPortal(<div className="sidebar-overflow-menu" data-sidebar-overflow role="menu" style={place} onClick={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()}>{children}</div>, host) : null}
  </>;
}

function formatCheckedAt(value: string, language: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try { return date.toLocaleString(language === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }); } catch { return date.toLocaleString(); }
}

function formatProjectHours(d: ReturnType<typeof useActivityData>, ...names: Array<string | undefined>): string {
  const keys = new Set(names.filter(Boolean) as string[]);
  let ms = 0;
  for (const b of Object.values(d.hours)) for (const [n, v] of Object.entries(b.p)) if (keys.has(n)) ms += v;
  if (ms <= 0) return "0";
  const h = ms / 3600000;
  return h < 10 ? h.toFixed(1) : String(Math.round(h));
}

export function App() {
  const { language, setLanguage, t } = useLocale();
  const workspaceInputRef = useRef<HTMLInputElement | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const queueIdRef = useRef(0);
  const runtimeEventUnsubscribeRef = useRef<(() => void) | null>(null);
  const autoAttemptedCommandIdsRef = useRef<Set<string>>(new Set());
  const autoApplyingPatchIdsRef = useRef<Set<string>>(new Set());
  const baselineContinuationTriggeredRef = useRef<Set<string>>(new Set());
  const lastCommandCountRef = useRef(0);
  const lastPreviewTargetRef = useRef("");
  const suppressPreviewOpenRef = useRef(false);
  const startupWorkspaceRestoreRef = useRef(false);
  const [workspacePath, setWorkspacePath] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [diffText, setDiffText] = useState("");
  const [terminalCommand, setTerminalCommand] = useState("git status");
  const [terminalResult, setTerminalResult] = useState<CommandResult | null>(null);
  const [prompt, setPrompt] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [availableModels, setAvailableModels] = useState<ModelInfo[]>([]);
  const [modelMenuBusy, setModelMenuBusy] = useState(false);
  const [modelMenuError, setModelMenuError] = useState("");
  const [runtimeSession, setRuntimeSession] = useState<AgentRuntimeSession | null>(null);
  const privacy = useChatPrivacy();
  const [lockDialog, setLockDialog] = useState<{ setup: boolean; action: "open" | "protect" | "remove" | "current"; id?: string; path?: string } | null>(null);
  const isProtected = (id: string) => privacy.status.protectedIds.includes(id);
  const isChatLocked = (id: string) => isProtected(id) && !privacy.status.unlocked;
  const displayChatTitle = (entry: {id: string; title: string}) => isChatLocked(entry.id) ? t("Protected chat") : entry.title;
  const currentChatLocked = Boolean(runtimeSession && isChatLocked(runtimeSession.id));
  const hidePromptHistory = privacy.status.configured && !privacy.status.unlocked;


  // A new chat opened from "+" before any message is sent. The runtime session is created on the first message,
  // so until then this holds the draft (and its project) so the sidebar can show it and "+" never stacks blanks.
  const [draftChat, setDraftChat] = useState<{ projectPath: string } | null>(null);
  const [runtimeSessionToken, setRuntimeSessionToken] = useState("");
  const [restartingApp, setRestartingApp] = useState(false);
  const [codeFreshness, setCodeFreshness] = useState<CodeFreshnessStatus | null>(null);
  const [thinkFirst, setThinkFirst] = useState(false);
  const [accessProfile, setAccessProfile] = useState<AccessProfile>("full_access");
  const [accessMenuOpen, setAccessMenuOpen] = useState(false);
  const [safetySettings, setSafetySettings] = useState<SafetySettings>({
    ...defaultSafetySettings,
    ...accessProfileDefaults("full_access")
  });
  const [providerConfig, setProviderConfig] = useState<ModelProviderConfig | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [message, setMessage] = useState("Select a workspace and start from the composer.");
  const [agentBusy, setAgentBusy] = useState(false);
  const [queuedPrompts, setQueuedPrompts] = useState<QueuedPrompt[]>([]);
  const [activityOpen, setActivityOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => { try { return localStorage.getItem("hivo.sidebarCollapsed") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("hivo.sidebarCollapsed", sidebarCollapsed ? "1" : "0"); } catch { /* ignore */ } }, [sidebarCollapsed]);
  // The thin icon rail is hidden by default; the three-dot button in the sidebar header shows it (remembered).
  const [railOpen, setRailOpen] = useState(() => { try { return localStorage.getItem("hivo.railOpen") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("hivo.railOpen", railOpen ? "1" : "0"); } catch { /* ignore */ } }, [railOpen]);
  // The icon rail next to the sidebar can be shown or hidden; the choice is remembered (default: shown).
  const [bottomView, setBottomView] = useState<BottomView>("none");
  const [recentWorkspaces, setRecentWorkspaces] = useState<RecentWorkspaceEntry[]>([]);
  const [recentSessions, setRecentSessions] = useState<RecentSessionEntry[]>([]);
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [promptHistoryIndex, setPromptHistoryIndex] = useState<number | null>(null);
  const [promptDraftBeforeHistory, setPromptDraftBeforeHistory] = useState("");
  const [composerScale, setComposerScale] = useState(DEFAULT_COMPOSER_SCALE);
  const [sidebarWidth, setSidebarWidth] = useState(() => defaultSidebarWidthFor(typeof window === "undefined" ? 1280 : window.innerWidth));
  const [sessionTokens, setSessionTokens] = useState<Record<string, StoredSessionToken>>({});
  const [collapsedProjectPaths, setCollapsedProjectPaths] = useState<string[]>([]);
  const [trashConfirm, setTrashConfirm] = useState<RecentSessionEntry | null>(null);
  const [swipeResetIds, setSwipeResetIds] = useState<Record<string, number>>({});
  const [filesOpen, setFilesOpen] = useState(false);
  const [projectPage, setProjectPage] = useState<string | null>(null);
  const [usageOpen, setUsageOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const sentFiles = useSentFiles();
  const [usageHistory, setUsageHistory] = useState<UsageSample[]>([]);
  const [gpuInfo, setGpuInfo] = useState<GpuInfo>(null);
  const gpuUsageRef = useRef<number | null>(null);
  const fpsRef = useRef<number | null>(null);
  const [projectFileCount, setProjectFileCount] = useState<number | null>(null);
  const activityData = useActivityData();
  const [producedFiles, setProducedFiles] = useState<{ sessionId: string; chat: string; files: PatchChangeStats[] }[] | null>(null);
  const [resourceSnapshot, setResourceSnapshot] = useState<SystemResourceSnapshot | null>(null);
  const lastTrashRef = useRef<RecentSessionEntry | null>(null);
  const [archivedSessionIds, setArchivedSessionIds] = useState<string[]>([]);
  const [pinnedSessionIds, setPinnedSessionIds] = useState<string[]>([]);
  const [projectAliases, setProjectAliases] = useState<Record<string, string>>({});
  const [hiddenProjectPaths, setHiddenProjectPaths] = useState<string[]>([]);
  const [deletedSessionIds, setDeletedSessionIds] = useState<string[]>([]);
  const [pinnedProjectPaths, setPinnedProjectPaths] = useState<string[]>([]);
  const [archivedProjectPaths, setArchivedProjectPaths] = useState<string[]>([]);
  const [projectIconOverrides, setProjectIconOverrides] = useState<Record<string,string>>({});
  const [chatIconOverrides, setChatIconOverrides] = useState<Record<string,string>>({});
  const [chatAutoIcons, setChatAutoIcons] = useState<Record<string,string>>(() => readStoredJson<Record<string,string>>(CHAT_AUTO_ICONS_KEY, {}));
  /** Icon shown in the sidebar: the manual pick wins, then the topic picked when the chat ran, then a topic guess from the title. */
  const chatIconName = (entry: { id: string; title: string }): string | null => {
    if (isChatLocked(entry.id)) return null;
    const manual = chatIconOverrides[entry.id]; if (manual) return manual;
    const auto = chatAutoIcons[entry.id]; if (auto) return auto;
    const guess = topicIconKey(entry.title, "chat"); return guess === "chat" ? null : guess;
  };
  const [iconTarget, setIconTarget] = useState<{ kind: "chat" | "project"; id: string; label: string } | null>(null);
  const [openSidebarMenu, setOpenSidebarMenu] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ kind: "chat" | "project"; id: string; label: string } | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [expandedSessionProjectPaths, setExpandedSessionProjectPaths] = useState<string[]>([]);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [runtimeConnectionState, setRuntimeConnectionState] = useState<"connected" | "disconnected">("connected");
  const [sseConnectionState, setSseConnectionState] = useState<RuntimeEventSubscriptionState>(INITIAL_SSE_STATE);
  const [activeRuntimeCommand, setActiveRuntimeCommand] = useState<ActiveRuntimeCommand | null>(null);
  const [showFullAccessBanner, setShowFullAccessBanner] = useState(false);
  const [progressRailOpen, setProgressRailOpen] = useState(false);
  const [agentPanelOpen, setAgentPanelOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [activeFileReference, setActiveFileReference] = useState<ActiveFileReference | null>(null);
  const [fileExplorerProject, setFileExplorerProject] = useState<FileExplorerProject | null>(null);
  const [fileExplorerFilter, setFileExplorerFilter] = useState("");
  const [expandedExplorerDirs, setExpandedExplorerDirs] = useState<string[]>([]);
  const [rtlTextMode, setRtlTextMode] = useState(false);
  const [hivoPetVisible, setHivoPetVisible] = useState(true);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [studioTheme, setStudioTheme] = useState<StudioTheme>(() => readTheme(localStorage));
  const [studioSearch, setStudioSearch] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [studioNotice, setStudioNotice] = useState<"skills" | "trash" | null>(null);
  const [workbenchVisible, setWorkbenchVisible] = useState(false);
  const [workbenchExpanded, setWorkbenchExpanded] = useState(false);
  const [workbenchOpenRequest, setWorkbenchOpenRequest] = useState<{ view: "code" | "preview" | "test"; sequence: number; sessionId: string; path?: string }>();
  const [chatShare, setChatShare] = useState(37);
  useEffect(() => {
    if (privacy.status.unlocked || !privacy.status.protectedIds.length) return;
    const ids = privacy.status.protectedIds;
    setRenameTarget(target => target?.kind === "chat" && ids.includes(target.id) ? null : target);
    setIconTarget(target => target?.kind === "chat" && ids.includes(target.id) ? null : target);
    setTrashConfirm(target => target && ids.includes(target.id) ? null : target);
    setPromptHistoryIndex(null);
    setPromptDraftBeforeHistory("");
    if (runtimeSession && ids.includes(runtimeSession.id)) { setPrompt(""); setAttachedFiles([]); }
  }, [privacy.status.unlocked, privacy.status.protectedIds.join("|"), runtimeSession?.id]);

  const workbenchHandledSessionRef = useRef("");
  const studioSessionIdRef = useRef("");
  const studioLayoutRef = useRef<HTMLDivElement | null>(null);
  const studioSearchRef = useRef<HTMLInputElement | null>(null);
  const readStudioFile = useCallback(async (path: string) => {
    if (!workspace || !runtimeSession || normalizeWorkspacePath(workspace.path) !== normalizeWorkspacePath(runtimeSession.workspacePath)) {
      throw new Error("Open this chat's project to read its files.");
    }
    if (!isSafeRelativeFilePath(path)) throw new Error("This path is outside the active workspace.");
    return readWorkspaceFile(path);
  }, [workspace?.path, runtimeSession?.workspacePath]);
  const progressRailCloseTimerRef = useRef<number | null>(null);
  const autoRestartTimerRef = useRef<number | null>(null);
  const autoRestartAttemptRef = useRef("");
  const titleMigrationStartedRef = useRef(false);
  const accessMenuShellRef = useRef<HTMLDivElement | null>(null);

  const storedPrefs = usePrefs();
  const darkTone = storedPrefs.themePref === "bee" ? "bee" : "classic"; // "bee" = warm brown/gold dark; only applies when the theme is dark
  useEffect(() => {
    applyDensity(storedPrefs.density);
    if (storedPrefs.themePref !== "system") { setStudioTheme(storedPrefs.themePref === "bee" ? "dark" : storedPrefs.themePref); return; }
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setStudioTheme(query.matches ? "dark" : "light");
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [storedPrefs.themePref, storedPrefs.density]);
  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, studioTheme); } catch { /* in-memory theme still works */ }
    document.documentElement.style.colorScheme = studioTheme;
  }, [studioTheme]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"], .modal-backdrop, .settings-modal, .swarm-modal-backdrop, .agent-panel-overlay')) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); setSidebarCollapsed(false); window.requestAnimationFrame(() => studioSearchRef.current?.focus());
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    if (!runtimeSession) {
      studioSessionIdRef.current = "";
      workbenchHandledSessionRef.current = "";
      setWorkbenchVisible(false);
      setWorkbenchExpanded(false);
      return;
    }
    const hasEvidence = shouldOpenWorkbench(runtimeSession);
    const handledSessionId = workbenchHandledSessionRef.current;
    const sessionChanged = studioSessionIdRef.current !== runtimeSession.id;
    studioSessionIdRef.current = runtimeSession.id;
    if (sessionChanged) setWorkbenchExpanded(false);
    setWorkbenchVisible((visible) => nextWorkbenchVisibility({
      sessionId: runtimeSession.id, handledSessionId,
      visible: sessionChanged ? false : visible, hasEvidence
    }));
    if (hasEvidence) workbenchHandledSessionRef.current = runtimeSession.id;
  }, [runtimeSession]);

  function showStudioWorkbench() {
    if (!runtimeSession) return;
    workbenchHandledSessionRef.current = runtimeSession.id;
    setWorkbenchVisible(true);
  }

  function showWorkbenchView(view: "code" | "preview" | "test", path?: string) {
    if (!runtimeSession) return;
    showStudioWorkbench();
    setWorkbenchOpenRequest((current) => ({ view, sequence: (current?.sequence ?? 0) + 1, sessionId: runtimeSession.id, path }));
  }

  function handleWorkbenchResize(event: React.PointerEvent<HTMLButtonElement>) {
    const container = studioLayoutRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    const button = event.currentTarget;
    button.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => setChatShare(Math.max(28, Math.min(57, (next.clientX - bounds.left) / bounds.width * 100)));
    const finish = () => {
      button.removeEventListener("pointermove", move);
      button.removeEventListener("pointerup", finish);
      button.removeEventListener("pointercancel", finish);
    };
    button.addEventListener("pointermove", move);
    button.addEventListener("pointerup", finish, { once: true });
    button.addEventListener("pointercancel", finish, { once: true });
  }

  useEffect(() => {
    void (async () => {
      migrateLegacyStorageKeys();
      try {
        setProviderConfig(await getModelProviderConfig());
      } catch {
        setProviderConfig(null);
      }
      const storedWorkspaces = readStoredJson<RecentWorkspaceEntry[]>(RECENT_WORKSPACES_KEY, []);
      const storedSessions = readStoredJson<RecentSessionEntry[]>(RECENT_SESSIONS_KEY, []);
      const storedPromptHistory = readStoredJson<string[]>(PROMPT_HISTORY_KEY, []);
      const storedComposerScale = localStorage.getItem(COMPOSER_SCALE_KEY) === null ? DEFAULT_COMPOSER_SCALE : Number(localStorage.getItem(COMPOSER_SCALE_KEY));
      const storedSidebarWidth = localStorage.getItem(SIDEBAR_WIDTH_KEY) === null ? defaultSidebarWidthFor(window.innerWidth) : Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      const storedSessionTokens = pruneExpiredSessionTokens(readStoredJson<Record<string, StoredSessionToken>>(SESSION_TOKENS_KEY, {}));
      const storedCollapsedProjects = readStoredJson<string[]>(COLLAPSED_PROJECTS_KEY, []);
      const storedArchivedSessions = readStoredJson<string[]>(ARCHIVED_SESSIONS_KEY, []);
      const storedPinnedSessions = readStoredJson<string[]>(PINNED_SESSIONS_KEY, []);
      const storedAliases = readStoredJson<Record<string, string>>(PROJECT_ALIASES_KEY, {});
      const storedHiddenProjects = readStoredJson<string[]>(HIDDEN_PROJECTS_KEY, []);
      const storedDeletedSessions = readStoredJson<string[]>(DELETED_SESSIONS_KEY, []);
      const storedPinnedProjects = readStoredJson<string[]>(PINNED_PROJECTS_KEY, []);
      const storedArchivedProjects = readStoredJson<string[]>(ARCHIVED_PROJECTS_KEY, []);
      const storedProjectIcons = readStoredJson<Record<string,string>>(PROJECT_ICONS_KEY, {});
      const storedChatIcons = readStoredJson<Record<string,string>>(CHAT_ICONS_KEY, {});
      const storedRtlTextMode = localStorage.getItem(RTL_TEXT_MODE_KEY) === "true";
      const storedPetVisible = localStorage.getItem(PET_VISIBLE_KEY);
      setRecentWorkspaces(storedWorkspaces.map((entry) => ({ ...entry, path: normalizeWorkspacePath(entry.path) })));
      setRecentSessions(storedSessions);
      setPromptHistory(storedPromptHistory);
      setSessionTokens(storedSessionTokens);
      setCollapsedProjectPaths(storedCollapsedProjects.map(normalizeWorkspacePath));
      setArchivedSessionIds([...new Set(storedArchivedSessions.filter(Boolean))]);
      setPinnedSessionIds([...new Set(storedPinnedSessions.filter(Boolean))]);
      setProjectAliases(storedAliases);
      setHiddenProjectPaths(storedHiddenProjects);
      setDeletedSessionIds([...new Set(storedDeletedSessions.filter(Boolean))]);
      setPinnedProjectPaths(storedPinnedProjects.map(normalizeWorkspacePath));
      setArchivedProjectPaths(storedArchivedProjects.map(normalizeWorkspacePath));
      setProjectIconOverrides(storedProjectIcons);
      setChatIconOverrides(storedChatIcons);
      setRtlTextMode(storedRtlTextMode);
      setHivoPetVisible(storedPetVisible !== "false");
      if (Number.isFinite(storedComposerScale)) {
        setComposerScale(clampComposerScale(storedComposerScale));
      }
      if (Number.isFinite(storedSidebarWidth)) {
        setSidebarWidth(clampSidebarWidth(storedSidebarWidth));
      }
      const lastWorkspacePath = localStorage.getItem(LAST_WORKSPACE_KEY);
      if (lastWorkspacePath) {
        setWorkspacePath(normalizeWorkspacePath(lastWorkspacePath));
      }
      setShowFullAccessBanner(localStorage.getItem(FULL_ACCESS_WARNING_KEY) !== "true");
      setBootstrapped(true);
    })();
    return () => runtimeEventUnsubscribeRef.current?.();
  }, []);

  useEffect(() => {
    return () => {
      if (progressRailCloseTimerRef.current !== null) {
        window.clearTimeout(progressRailCloseTimerRef.current);
      }
      if (autoRestartTimerRef.current !== null) {
        window.clearTimeout(autoRestartTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refreshCodeFreshness = async () => {
      try {
        const health = await checkRuntimeHealth();
        const freshness = await getCodeFreshnessStatus(health.startedAt);
        if (!cancelled) setCodeFreshness(freshness);
      } catch (error) {
        if (!cancelled) {
          const reason = String(error);
          const legacyRuntimeSurface = isTauriDesktopRuntime()
            && /valid start timestamp|get_code_freshness_status/i.test(reason);
          setCodeFreshness({
            status: legacyRuntimeSurface ? "stale" : "unknown",
            desktopStartedAt: "",
            latestSourceModifiedAt: legacyRuntimeSurface ? `legacy-contract:${reason}` : undefined,
            staleFiles: legacyRuntimeSurface ? ["running development services use the previous freshness contract"] : [],
            reason
          });
        }
      }
    };
    void refreshCodeFreshness();
    const interval = window.setInterval(() => void refreshCodeFreshness(), CODE_FRESHNESS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (codeFreshness?.status !== "stale" || restartingApp) {
      if (codeFreshness?.status === "fresh") {
        autoRestartAttemptRef.current = "";
        localStorage.removeItem(AUTO_RESTART_ATTEMPT_KEY);
      }
      if (autoRestartTimerRef.current !== null) {
        window.clearTimeout(autoRestartTimerRef.current);
        autoRestartTimerRef.current = null;
      }
      return;
    }
    const signature = codeFreshness.latestSourceModifiedAt ?? codeFreshness.staleFiles.join("|");
    const storedAttempt = localStorage.getItem(AUTO_RESTART_ATTEMPT_KEY) ?? "";
    if (!signature || autoRestartAttemptRef.current === signature || storedAttempt === signature) return;
    autoRestartTimerRef.current = window.setTimeout(() => {
      autoRestartTimerRef.current = null;
      autoRestartAttemptRef.current = signature;
      localStorage.setItem(AUTO_RESTART_ATTEMPT_KEY, signature);
      void handleRestartWithLatestCode();
    }, AUTO_RESTART_DEBOUNCE_MS);
    return () => {
      if (autoRestartTimerRef.current !== null) {
        window.clearTimeout(autoRestartTimerRef.current);
        autoRestartTimerRef.current = null;
      }
    };
  }, [codeFreshness, restartingApp]);

  useEffect(() => {
    const textarea = promptTextareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    const minHeight = Math.round((prompt.trim() ? 46 : 40) * composerScale);
    const maxHeight = Math.round(190 * composerScale);
    const nextHeight = Math.min(Math.max(textarea.scrollHeight, minHeight), maxHeight);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [prompt, composerScale]);

  useEffect(() => {
    if (!fileExplorerProject) return;
    setExpandedExplorerDirs((current) => (current.length ? current : defaultExpandedExplorerDirs(files)));
  }, [fileExplorerProject, files]);

  useEffect(() => {
    setSafetySettings((current) => ({
      ...accessProfileDefaults(accessProfile),
      maxParallelAgents: current.maxParallelAgents
    }));
  }, [accessProfile]);

  useEffect(() => {
    localStorage.setItem(RTL_TEXT_MODE_KEY, rtlTextMode ? "true" : "false");
  }, [rtlTextMode]);

  useEffect(() => {
    localStorage.setItem(PET_VISIBLE_KEY, hivoPetVisible ? "true" : "false");
  }, [hivoPetVisible]);

  useDismiss(accessMenuOpen, "[data-access-menu]", () => setAccessMenuOpen(false));

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(sidebarWidth)));
  }, [sidebarWidth]);

  useEffect(() => {
    if (!bootstrapped) return;
    localStorage.setItem(SESSION_TOKENS_KEY, JSON.stringify(pruneExpiredSessionTokens(sessionTokens)));
  }, [bootstrapped, sessionTokens]);

  useEffect(() => {
    if (!bootstrapped) return;
    localStorage.setItem(COLLAPSED_PROJECTS_KEY, JSON.stringify(collapsedProjectPaths));
  }, [collapsedProjectPaths]);

  useEffect(() => {
    if (!bootstrapped) return;
    localStorage.setItem(ARCHIVED_SESSIONS_KEY, JSON.stringify(archivedSessionIds));
  }, [archivedSessionIds]);

  useEffect(() => {
    if (!bootstrapped) return;
    localStorage.setItem(PINNED_SESSIONS_KEY, JSON.stringify(pinnedSessionIds));
  }, [pinnedSessionIds]);

  useEffect(() => {
    if (!recentSessions.length) return;
    if (titleMigrationStartedRef.current) return;
    if (localStorage.getItem(SESSION_TITLE_MIGRATION_KEY) === "true") return;
    titleMigrationStartedRef.current = true;
    let cancelled = false;
    void (async () => {
      const migratedEntries = await Promise.all(
        recentSessions.map(async (entry) => {
          if (!shouldBackfillSessionTitle(entry.title)) return entry;
          try {
            const savedSession = await getSavedRuntimeSession(entry.id);
            const nextTitle = deriveDisplaySessionTitle(savedSession, entry.title);
            return nextTitle ? { ...entry, title: nextTitle } : entry;
          } catch {
            return entry;
          }
        })
      );
      if (cancelled) return;
      setRecentSessions((current) => {
        const merged = mergeTitleBackfill(current, migratedEntries, shouldBackfillSessionTitle);
        persistRecentSessions(merged);
        return merged;
      });
      localStorage.setItem(SESSION_TITLE_MIGRATION_KEY, "true");
    })();
    return () => {
      cancelled = true;
    };
  }, [recentSessions]);

  // Renew the authenticated SSE session before its two-hour lease expires.
  // No model call, no new project run, and no retry if the credential has already expired.
  useEffect(() => {
    if (!runtimeSession) return;
    const entry = getPersistedSessionToken(sessionTokens, runtimeSession.id);
    if (!entry) return;
    const delay = renewalDelayMs(entry.expiresAt);
    if (delay === null) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const next = await renewRuntimeSessionToken(runtimeSession.id, entry.token);
          if (cancelled || studioSessionIdRef.current !== runtimeSession.id) return;
          rememberPersistedSessionToken(runtimeSession.id, next.sessionToken, next.sessionTokenExpiresAt);
          setRuntimeSessionToken(next.sessionToken);
          subscribeToRuntimeSession(runtimeSession.id, next.sessionToken);
        } catch (error) {
          if (!cancelled) setMessage(`Session authentication could not be renewed: ${String(error)}. Work is not automatically cancelled.`);
        }
      })();
    }, delay);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [runtimeSession?.id, sessionTokens]);

  function rememberPersistedSessionToken(sessionId: string, token: string, expiresAt: string) {
    setSessionTokens((current) => ({
      ...pruneExpiredSessionTokens(current),
      [sessionId]: { token, expiresAt }
    }));
  }

  function forgetPersistedSessionToken(sessionId: string) {
    setSessionTokens((current) => {
      const next = { ...current };
      delete next[sessionId];
      return next;
    });
  }

  function expandProjectPath(projectPath: string) {
    const normalizedPath = normalizeWorkspacePath(projectPath);
    setCollapsedProjectPaths((current) => current.filter((entry) => entry !== normalizedPath));
  }

  useEffect(() => {
    if (agentBusy || queuedPrompts.length === 0) return;
    const [next, ...rest] = queuedPrompts;
    if (!next) return;
    setQueuedPrompts(rest);
    void submitPrompt(next.text, next.mode);
  }, [agentBusy, queuedPrompts]);

  useEffect(() => {
    if (!runtimeSession) {
      lastCommandCountRef.current = 0;
      return;
    }
    const count = runtimeSession.commandExecutions.length;
    if (count > lastCommandCountRef.current) {
      const latestExecution = runtimeSession.commandExecutions.at(-1);
      if (latestExecution) {
        setTerminalCommand(latestExecution.command);
        setTerminalResult({
          command: latestExecution.command,
          cwd: latestExecution.cwd,
          risk: latestExecution.risk,
          status: latestExecution.status,
          exitCode: latestExecution.exitCode,
          stdout: latestExecution.stdout,
          stderr: latestExecution.stderr,
          message: latestExecution.message,
          diagnosis: latestExecution.diagnosis
        });
      }
    }
    lastCommandCountRef.current = count;
  }, [runtimeSession]);

  useEffect(() => {
    if (!runtimeSession?.nextAction || runtimeSession.nextAction.kind !== "preview_ready") return;
    const target = `${runtimeSession.id}:${runtimeSession.nextAction.preview.type}:${runtimeSession.nextAction.preview.target}`;
    if (lastPreviewTargetRef.current === target) return;
    if (suppressPreviewOpenRef.current) {
      lastPreviewTargetRef.current = target;
      suppressPreviewOpenRef.current = false;
      return;
    }
    lastPreviewTargetRef.current = target;
    // Reveal the workbench through actual runtime evidence. A recommendation
    // is not proof of a ready server and must not auto-launch a browser.
  }, [runtimeSession]);

  useEffect(() => {
    if (!runtimeSession) return;
    const runnable = eligibleAutoRunCommandRequests(runtimeSession, safetySettings, autoAttemptedCommandIdsRef.current);
    if (!runnable.length) return;

    let cancelled = false;
    void (async () => {
      for (const request of runnable) {
        if (cancelled) return;
        // The Rust command may execute even if its callback fails; never auto-retry this request ID.
        if (!claimAutoRunCommandAttempt(autoAttemptedCommandIdsRef.current, runtimeSession.id, request.id)) continue;
        try {
          setTerminalCommand(request.command);
          const result = await runCommandRequest(runtimeSession, request, true);
          if (cancelled) return;
          setTerminalResult(result);
          setMessage(result.diagnosis?.summary ?? result.message ?? `Policy-classified auto-run completed: ${request.command}`);
          await refreshWorkspaceState();
        } catch (error) {
          if (!cancelled) {
            setMessage(String(error));
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [runtimeSession, safetySettings]);

  useEffect(() => {
    if (!runtimeSession || !safetySettings.autoApplyValidatedPatches) return;
    const candidate = runtimeSession.patchProposals.find((patch) =>
      (patch.status === "proposed" || patch.status === "approved")
      && !autoApplyingPatchIdsRef.current.has(patch.id)
    );
    if (!candidate) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        autoApplyingPatchIdsRef.current.add(candidate.id);
        try {
          setMessage(`Full Access applying ${candidate.title}...`);
          if (candidate.status === "proposed") {
            const approval = await approveRuntimePatch(runtimeSession.id, candidate.id, runtimeSessionToken || undefined);
            await persistPatchApprovalForRust(runtimeSession.id, approval.proposal);
          } else {
            await persistPatchApprovalForRust(runtimeSession.id, candidate);
          }
          await reportRuntimePatchApplyResult(
            runtimeSession.id,
            candidate.id,
            { status: "apply_started", message: "Rust patch apply requested." },
            runtimeSessionToken || undefined
          );
          const applied = await applyRuntimePatchWithRetry(runtimeSession.id, candidate.id);
          if (cancelled) return;
          const updated = await reportRuntimePatchApplyResult(
            runtimeSession.id,
            candidate.id,
            {
              status: "applied",
              message: applied.message,
              reconciliationSnapshot:
                applied.beforeSnapshot || applied.afterSnapshot
                  ? {
                    before: applied.beforeSnapshot,
                    after: applied.afterSnapshot
                  }
                  : undefined
            },
            runtimeSessionToken || undefined
          );
          if (cancelled) return;
          applyCanonicalRuntimeSession(updated);
          setMessage(applied.message);
          await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_result");
          await refreshWorkspaceState();
        } catch (error) {
          if (!cancelled) {
            try {
              const updated = await reportRuntimePatchApplyResult(
                runtimeSession.id,
                candidate.id,
                { status: "failed", message: String(error) },
                runtimeSessionToken || undefined
              );
              applyCanonicalRuntimeSession(updated);
              await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_failed_result");
            } catch {
              // Keep the original apply error visible.
            }
            setMessage(String(error));
          }
        } finally {
          autoApplyingPatchIdsRef.current.delete(candidate.id);
        }
      })();
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runtimeSession, runtimeSessionToken, safetySettings.autoApplyValidatedPatches]);

  useEffect(() => {
    if (!workspace) return;
    const matchingSessionId =
      runtimeSession && normalizeWorkspacePath(runtimeSession.workspacePath) === normalizeWorkspacePath(workspace.path)
        ? runtimeSession.id
        : undefined;
    setRecentWorkspaces((current) => {
      const next = upsertRecentWorkspace(current, workspace, matchingSessionId);
      persistRecentWorkspaces(next);
      return next;
    });
    localStorage.setItem(LAST_WORKSPACE_KEY, workspace.path);
  }, [workspace, runtimeSession?.id, runtimeSession?.workspacePath]);

  // When a chat runs, pick its icon from what was sent (unless the user chose one by hand).
  useEffect(() => {
    if (!runtimeSession) return;
    const id = runtimeSession.id;
    if (chatIconOverrides[id] || chatAutoIcons[id]) return;
    const firstUser = runtimeSession.messages.find((message) => message.role === "user" && message.content.trim());
    if (!firstUser) return;
    const key = topicIconKey(firstUser.content.slice(0, 600), "chat");
    if (key === "chat") return;
    setChatAutoIcons((current) => {
      const next = { ...current, [id]: key };
      try { localStorage.setItem(CHAT_AUTO_ICONS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [runtimeSession?.id, runtimeSession?.messages.length, chatIconOverrides, chatAutoIcons]);

  useEffect(() => {
    if (!runtimeSession || !workspace) return;
    if (normalizeWorkspacePath(runtimeSession.workspacePath) !== normalizeWorkspacePath(workspace.path)) return;
    setRecentSessions((current) => {
      const next = upsertRecentSession(current, runtimeSession, workspace, [...deletedSessionIds, ...archivedSessionIds, ...pinnedSessionIds]);
      persistRecentSessions(next);
      return next;
    });
    setRecentWorkspaces((current) => {
      const next = current.map((entry) =>
        entry.path === workspace.path ? { ...entry, lastSessionId: runtimeSession.id, lastOpenedAt: new Date().toISOString() } : entry
      );
      persistRecentWorkspaces(next);
      return next;
    });
  }, [runtimeSession, workspace, deletedSessionIds, archivedSessionIds, pinnedSessionIds]);

  const sessionTitle = runtimeSession ? recentSessions.find((entry) => entry.id === runtimeSession.id)?.title ?? deriveSessionTitle(runtimeSession) : "Hivo";
  const hasSessionView = Boolean(runtimeSession);
  const agentPanel = runtimeSession ? buildAgentSidePanel(runtimeSession) : { agents: [], backgroundJobs: [] };
  const hasAgentSidePanel = agentPanel.agents.length > 0;
  const showRightPanel = activityOpen;
  const effectiveSidebarWidth = sidebarCollapsed ? COLLAPSED_SIDEBAR_WIDTH : clampSidebarWidth(sidebarWidth) + (railOpen ? 48 : 0);
  const shellLayoutStyle: CSSProperties = {
    gridTemplateColumns: `${effectiveSidebarWidth}px ${sidebarCollapsed ? "0px" : "10px"} minmax(0, 1fr) 0px`
  };
  const archivedSessionIdSet = new Set(archivedSessionIds);
  const pinnedSessionIdSet = new Set(pinnedSessionIds);
  const visibleRecentSessions = visibleChats(recentSessions, archivedSessionIds, deletedSessionIds, archivedProjectPaths);
  const trashedSessions = recentSessions.filter((entry) => deletedSessionIds.includes(entry.id));
  const archivedSessions = recentSessions
    .filter((entry) => archivedSessionIdSet.has(entry.id) && !deletedSessionIds.includes(entry.id))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const visibleRuntimeSession =
    runtimeSession && !archivedSessionIdSet.has(runtimeSession.id)
      ? runtimeSession
      : null;
  const liveConnectionState: "connected" | "disconnected" = sseConnectionState.connected ? "connected" : "disconnected";
  const sidebarProjectsUnfiltered = buildSidebarProjects({
    workspace,
    runtimeSession: visibleRuntimeSession,
    recentWorkspaces,
    recentSessions: visibleRecentSessions,
    pinnedSessionIds,
    agentBusy,
    runtimeConnectionState: liveConnectionState
  });
  const sidebarProjects = sortProjectsForSidebar(sidebarProjectsUnfiltered.filter((project) =>
    !hiddenProjectPaths.includes(normalizeWorkspacePath(project.path)) &&
    !archivedProjectPaths.includes(normalizeWorkspacePath(project.path))
  ), pinnedProjectPaths);
  const activeSidebarProjectPath = sidebarProjects.some((project) => project.isActive)
    ? normalizeWorkspacePath(sidebarProjects.find((project) => project.isActive)!.path)
    : "";
  const homeRecents = [...visibleRecentSessions].sort((a, b) => (b.lastViewedAt ?? b.updatedAt).localeCompare(a.lastViewedAt ?? a.updatedAt)).slice(0, 2);
  const sidebarFlatChats = [...visibleRecentSessions]
    .filter((entry) => !studioSearch.trim() || displayChatTitle(entry).toLowerCase().includes(studioSearch.trim().toLowerCase()))
    .sort((a, b) => {
      const pinDelta = Number(pinnedSessionIdSet.has(b.id)) - Number(pinnedSessionIdSet.has(a.id));
      return pinDelta || (b.lastViewedAt ?? b.updatedAt).localeCompare(a.lastViewedAt ?? a.updatedAt);
    });
  const allProjectsCollapsed =
    sidebarProjects.length > 0 &&
    sidebarProjects.every((project) => collapsedProjectPaths.includes(normalizeWorkspacePath(project.path)));

  const [sidebarSectionFolds, setSidebarSectionFolds] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(window.localStorage.getItem("hivo.sidebarSectionFolds") ?? "{}") as Record<string, boolean>; } catch { return {}; }
  });
  const toggleSidebarSectionFold = (key: string) => setSidebarSectionFolds((current) => {
    const next = { ...current, [key]: !current[key] };
    try { window.localStorage.setItem("hivo.sidebarSectionFolds", JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const [snavMoreOpen, setSnavMoreOpen] = useState(() => { try { return localStorage.getItem("hivo.snavMore") === "1"; } catch { return false; } });
  const toggleSnavMore = () => setSnavMoreOpen((current) => { const next = !current; try { localStorage.setItem("hivo.snavMore", next ? "1" : "0"); } catch { /* ignore */ } return next; });
  const showProjectsList = () => {
    closeOverlayScreens(); setSidebarCollapsed(false); setSidebarFold("projects", false);
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(".studio-shell .bm-projects, .studio-shell .studio-projects-empty");
      if (!target) return;
      target.scrollIntoView({ block: "start", behavior: "smooth" });
      target.classList.remove("is-flash"); void target.offsetWidth; target.classList.add("is-flash");
    }, 60);
  };
  const setSidebarFold = (key: string, folded: boolean) => setSidebarSectionFolds((current) => {
    const next = { ...current, [key]: folded };
    try { window.localStorage.setItem("hivo.sidebarSectionFolds", JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const sessionSummary = runtimeSession
    ? humanSessionStatus(runtimeSession, agentBusy, liveConnectionState)
    : workspace
      ? `Connected to ${workspace.name}`
      : "Open a workspace to begin";
  const railActivityItems = runtimeSession ? buildPrimaryActivityItems(runtimeSession, activeRuntimeCommand) : [];
  const railCurrentStep = runtimeSession ? describeCurrentStep(runtimeSession, liveConnectionState, activeRuntimeCommand) : null;
  const showProgressRail = Boolean(runtimeSession && (railCurrentStep || railActivityItems.length));
  const hasPromptDraft = prompt.trim().length > 0;
  const sendButtonDisabled = agentBusy && !hasPromptDraft ? false : (!workspace || !hasPromptDraft);
  const preSessionErrorMessage =
    !runtimeSession && isPreSessionErrorMessage(message) ? cleanPreSessionErrorMessage(message) : null;
  const fileExplorerTree = buildFileExplorerTree(files, fileExplorerFilter);
  const planModeSuggestionVisible = shouldSuggestPlanMode(prompt, thinkFirst);

  useEffect(() => {
    if (!agentPanel.agents.length) {
      setSelectedAgentId("");
      setAgentPanelOpen(false);
      return;
    }
    if (!selectedAgentId || !agentPanel.agents.some((agent) => agent.id === selectedAgentId)) {
      setSelectedAgentId(agentPanel.agents[0]!.id);
    }
  }, [agentPanel.agents, selectedAgentId]);

  async function refreshWorkspaceState(nextWorkspace?: WorkspaceInfo) {
    const activeWorkspace = nextWorkspace ?? workspace;
    if (!activeWorkspace) return;
    const [nextFiles, nextStatus, nextDiff] = await Promise.all([
      listWorkspaceFiles(),
      getGitStatus(),
      getGitDiff()
    ]);
    setFiles(nextFiles);
    setGitStatus(nextStatus);
    setDiffText(nextDiff.trim() ? nextDiff : "No git diff available.");
  }

  async function activateWorkspace(
    nextPath: string,
    options?: { restoreSession?: boolean; silent?: boolean; recentWorkspaceEntries?: RecentWorkspaceEntry[] }
  ) {
    const trimmed = nextPath.trim();
    if (!trimmed) return;
    const normalizedPath = normalizeWorkspacePath(trimmed);
    runtimeEventUnsubscribeRef.current?.();
    runtimeEventUnsubscribeRef.current = null;
    setRuntimeSession(null);
    setRuntimeSessionToken("");
    setRuntimeConnectionState("connected");
    setSseConnectionState(INITIAL_SSE_STATE);
    setThinkFirst(false);
    const nextWorkspace = await openWorkspace(normalizedPath);
    setWorkspacePath(normalizedPath);
    setWorkspace(nextWorkspace);
    setHiddenProjectPaths((current) => current.filter((entry) => entry !== normalizedPath));
    if (!options?.silent) {
      setMessage(`Workspace open: ${nextWorkspace.name}`);
    }
    await refreshWorkspaceState(nextWorkspace);

    if (!options?.restoreSession) return;
    const workspaceEntry = (options?.recentWorkspaceEntries ?? recentWorkspaces).find((entry) => normalizeWorkspacePath(entry.path) === normalizedPath);
    const recentSessionId = workspaceEntry?.lastSessionId;
    if (!recentSessionId) return;
    try {
      await restoreRecentSessionById(recentSessionId, nextWorkspace.path);
    } catch (error) {
      // A locked or temporarily unavailable chat is not a deleted chat.
      setMessage(String(error));
    }
  }

  useEffect(() => {
    if (!bootstrapped || workspace || !workspacePath || startupWorkspaceRestoreRef.current) return;
    startupWorkspaceRestoreRef.current = true;
    void activateWorkspace(workspacePath, {
      restoreSession: false,
      silent: true
    }).catch(() => {
      startupWorkspaceRestoreRef.current = false;
    });
  }, [bootstrapped, workspace, workspacePath]);

  async function handleOpenWorkspace() {
    try {
      await activateWorkspace(workspacePath, { restoreSession: false });
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handlePickWorkspace() {
    try {
      const selected = await pickWorkspaceDirectory();
      if (!selected) {
        setMessage("Workspace selection canceled.");
        return;
      }
      await activateWorkspace(selected, { restoreSession: false });
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleRestartWithLatestCode() {
    if (restartingApp) return;
    setRestartingApp(true);
    setMessage("Restarting Hivo with the latest local code...");
    try {
      await restartWithLatestCode();
    } catch (error) {
      setRestartingApp(false);
      setMessage(String(error));
    }
  }

  const latestCodeButtonState = restartingApp
    ? {
      label: "Updating...",
      className: "updating",
      title: "Restarting the desktop, runtime, and dev server with the latest local code."
    }
    : codeFreshness?.status === "stale"
      ? {
        label: "Update Required",
        className: "stale",
        title: codeFreshness.staleFiles.length
          ? `Restart required for: ${codeFreshness.staleFiles.join(", ")}`
          : "Local runtime code changed after this app started."
      }
      : !codeFreshness || codeFreshness.status === "unknown"
        ? {
          label: "Latest Unknown",
          className: "unknown",
          title: codeFreshness?.reason ?? "Could not prove that every running component uses the latest code."
        }
        : {
          label: "Restart Latest",
          className: "fresh",
          title: "All running components use the latest detected local code. Click to force a fresh restart."
        };

  async function handleRunCommand() {
    try {
      const result = await runWorkspaceCommand(terminalCommand, commandSafetySettings(safetySettings));
      setTerminalResult(result);
      setMessage(result.diagnosis?.summary ?? result.message ?? `Command ${result.status}.`);
      if (terminalCommand.trim().startsWith("git ")) {
        await refreshWorkspaceState();
      }
    } catch (error) {
      setMessage(String(error));
    }
  }

  function subscribeToRuntimeSession(sessionId: string, sessionToken?: string) {
    runtimeEventUnsubscribeRef.current?.();
    setRuntimeConnectionState("connected");
    setSseConnectionState({ ...INITIAL_SSE_STATE, status: "connecting", disconnected: false });
    runtimeEventUnsubscribeRef.current = subscribeRuntimeEvents(sessionId, sessionToken, {
      onSession: (session) => {
        setRuntimeConnectionState("connected");
        applyCanonicalRuntimeSession(session);
      },
      onEvent: (event: AppEvent) => {
        setRuntimeConnectionState("connected");
        void appendSessionEvent("sessionId" in event ? event.sessionId : sessionId, event.type, event as unknown as Record<string, unknown>);
        if (event.type === "runtime.progress.updated") {
          setMessage(event.progress.summary);
        }
        if (event.type === "runtime.run.completed") {
          setMessage(event.summary.nextAction ?? event.summary.summary);
        }
      },
      onStateChange: (state) => {
        setSseConnectionState(state);
        if (state.connected) {
          setRuntimeConnectionState("connected");
        }
        if (state.tokenExpired || state.unauthorized) {
          forgetPersistedSessionToken(sessionId);
          setRuntimeSessionToken("");
        }
      },
      onReconnect: () => {
        void reconcileRuntimeSession(sessionId, sessionToken, "sse_reconnect");
      },
      onError: (state) => {
        if (state.tokenExpired) {
          setMessage("Session token expired. Live updates stopped; open a new chat or restore with a fresh token.");
          void reconcileRuntimeSession(sessionId, sessionToken, "token_expired");
          return;
        }
        if (state.unauthorized) {
          setMessage("Session event stream is unauthorized. Live updates stopped for this chat.");
          void reconcileRuntimeSession(sessionId, sessionToken, "unauthorized");
          return;
        }
        setMessage(state.reconnecting ? "Live updates reconnecting; canonical session will be refreshed when the stream returns." : "Live updates disconnected. Session state may be stale until the next refresh.");
      }
    });
  }

  function applyCanonicalRuntimeSession(session: AgentRuntimeSession) {
    const merged = mergeRuntimeSessionState(runtimeSession, session);
    setRuntimeSession((current) => mergeRuntimeSessionState(current, session));
    mirrorRuntimeSession(merged);
    if (typeof session.thinkFirst === "boolean") {
      setThinkFirst(session.thinkFirst);
    }
    if (isTerminalOrOperatorHeldSession(merged)) {
      setAgentBusy(false);
    }
    return merged;
  }

  async function reconcileRuntimeSession(sessionId: string, sessionToken: string | undefined, reason: string) {
    try {
      const canonical = await getRuntimeSession(sessionId, sessionToken);
      applyCanonicalRuntimeSession(canonical);
      setRuntimeConnectionState("connected");
      return canonical;
    } catch (error) {
      if (error instanceof RuntimeHttpError && error.status === 401) {
        const tokenExpired = error.code === "token_expired";
        setSseConnectionState((current) => ({
          ...current,
          status: tokenExpired ? "token_expired" : "unauthorized",
          connected: false,
          disconnected: true,
          reconnecting: false,
          unauthorized: !tokenExpired,
          tokenExpired,
          lastError: error.message
        }));
        forgetPersistedSessionToken(sessionId);
        setRuntimeSessionToken("");
        setMessage(tokenExpired ? "Session token expired. Start a new chat to continue." : "Session token is unauthorized. Start a new chat to continue.");
        return null;
      }
      if (error instanceof RuntimeUnavailableError) {
        setRuntimeConnectionState("disconnected");
        setMessage(error.message);
        return null;
      }
      setMessage(`Session reconciliation failed after ${reason}: ${String(error)}`);
      return null;
    }
  }

  async function mirrorRuntimeSession(session: AgentRuntimeSession) {
    try {
      await upsertOrchestrationRun(session);
      for (const run of session.orchestration?.agentRuns ?? []) {
        await upsertAgentRun(session.id, {
          agentId: run.id,
          roleTitle: run.roleTitle ?? run.role ?? run.agentName,
          lifecycleStage: run.lifecycleStage ?? session.lifecycleStage,
          artifactJson: run.artifactJson,
          status: run.status
        });
      }
    } catch {
      // Runtime remains live even if local mirroring has a transient SQLite failure.
    }
  }

  async function handleSelectRecentWorkspace(entry: RecentWorkspaceEntry) {
    try {
      await activateWorkspace(entry.path, { restoreSession: false });
      expandProjectPath(entry.path);
      setHiddenProjectPaths((current) => current.filter((p) => p !== normalizeWorkspacePath(entry.path)));
      setSidebarCollapsed(false);
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleRestoreRecentSession(entry: RecentSessionEntry) {
    closeOverlayScreens();
    try {
      await restoreRecentSessionById(entry.id, entry.workspacePath);
      expandProjectPath(entry.workspacePath);
      setSidebarCollapsed(false);
      setRecentSessions((current) => {
        const next = current.map((item) => item.id === entry.id ? { ...item, lastViewedAt: new Date().toISOString() } : item);
        persistRecentSessions(next);
        return next;
      });
      setMessage(`Restored session: ${entry.title}`);
    } catch (error) {
      setMessage(String(error));
    }
  }

  function openRename(kind: "chat" | "project", id: string, label: string) {
    setRenameTarget({ kind, id, label });
    setRenameDraft(label);
    setOpenSidebarMenu(null);
  }

  function applyRename() {
    if (!renameTarget) return;
    const label = renameDraft.trim().replace(/\s+/g, " ").slice(0, 90);
    if (!isUsableChatTitle(label)) {
      setMessage("Please enter a clear name (at least 3 characters).");
      return;
    }
    if (renameTarget.kind === "chat") {
      setRecentSessions((current) => {
        const updated = current.map((entry) => entry.id === renameTarget.id ? { ...entry, title: label } : entry);
        persistRecentSessions(updated);
        return updated;
      });
    } else {
      setProjectAliases((current) => ({ ...current, [renameTarget.id]: label }));
    }
    setRenameTarget(null);
    setMessage("Name updated. Files and session content were not changed.");
  }

  function hideProjectFromSidebar(path: string) {
    if (!window.confirm("Remove this project from the sidebar? No project files or chat history will be deleted.")) return;
    setHiddenProjectPaths((current) => current.includes(path) ? current : [...current, path]);
    setOpenSidebarMenu(null);
  }

  const archiveUndoTimers = useRef<Record<string, number>>({});

  /* Back navigation: every inner screen registers here; Back returns to the
     previous screen instead of the root chat. */
  const screenStackRef = useRef<string[]>([]);
  const [screenTick, setScreenTick] = useState(0);
  const lastExplorerRef = useRef<FileExplorerProject | null>(null);
  const lastIconRef = useRef<typeof iconTarget>(null);
  const lastRenameRef = useRef<typeof renameTarget>(null);
  const pushScreen = (id: string) => {
    const s = screenStackRef.current;
    if (s[s.length - 1] === id) return;
    screenStackRef.current = [...s.filter((x) => x !== id), id];
    setScreenTick((n) => n + 1);
  };
  const dropScreen = (id: string) => {
    if (!screenStackRef.current.includes(id)) return;
    screenStackRef.current = screenStackRef.current.filter((x) => x !== id);
    setScreenTick((n) => n + 1);
  };
  useEffect(() => { if (historyOpen) pushScreen("history"); else dropScreen("history"); }, [historyOpen]);
  useEffect(() => { if (settingsOpen) pushScreen("settings"); else dropScreen("settings"); }, [settingsOpen]);
  useEffect(() => { if (studioNotice) pushScreen(`notice:${studioNotice}`); else { dropScreen("notice:trash"); dropScreen("notice:skills"); } }, [studioNotice]);
  useEffect(() => { if (fileExplorerProject) { lastExplorerRef.current = fileExplorerProject; pushScreen("explorer"); } else dropScreen("explorer"); }, [fileExplorerProject]);
  useEffect(() => { if (activityOpen) pushScreen("activity"); else dropScreen("activity"); }, [activityOpen]);
  useEffect(() => { if (iconTarget) { lastIconRef.current = iconTarget; pushScreen("icon"); } else dropScreen("icon"); }, [iconTarget]);
  useEffect(() => { if (renameTarget) { lastRenameRef.current = renameTarget; pushScreen("rename"); } else dropScreen("rename"); }, [renameTarget]);
  useEffect(() => { if (trashConfirm) { lastTrashRef.current = trashConfirm; pushScreen("trash"); } else dropScreen("trash"); }, [trashConfirm]);
  useEffect(() => { if (filesOpen) pushScreen("files"); else dropScreen("files"); }, [filesOpen]);
  useEffect(() => { if (usageOpen) pushScreen("usage"); else dropScreen("usage"); }, [usageOpen]);
  useEffect(() => { if (overviewOpen) pushScreen("overview"); else dropScreen("overview"); }, [overviewOpen]);
  useEffect(() => { if (profileOpen) pushScreen("profile"); else dropScreen("profile"); }, [profileOpen]);
  const trackedCategory: ActivityCategory = agentBusy ? "building" : bottomView === "diff" ? "reviewing" : filesOpen ? "files" : "chatting";
  useActivityTracker(trackedCategory, workspace?.name ?? "");
  useEffect(() => { setProjectPage(null); }, [runtimeSession?.id]);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const snapshot = await getSystemResourceSnapshot();
        if (alive && snapshot) {
          setResourceSnapshot(snapshot);
          const ram = snapshot.memoryTotal > 0 ? (snapshot.memoryUsed / snapshot.memoryTotal) * 100 : 0;
          const disk = snapshot.diskTotal > 0 ? (snapshot.diskUsed / snapshot.diskTotal) * 100 : null;
          setUsageHistory((current) => [...current, { at: Date.now(), cpu: snapshot.cpuUsage, ram, gpu: gpuUsageRef.current, disk, fps: fpsRef.current }].slice(-72));
        }
      } catch { /* system snapshot unavailable outside the desktop backend */ }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 2500);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  // GPU readings come from a separate, slower backend call (it starts a short-lived process), never overlapping.
  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const poll = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const reading = await getGpuSnapshot();
        if (!alive || !reading) return;
        gpuUsageRef.current = typeof reading.usage === "number" ? reading.usage : null;
        setGpuInfo(reading);
      } catch { /* GPU sensor unavailable here: nothing is shown as a reading */ } finally { inFlight = false; }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  // Real UI frame rate of this window, counted from requestAnimationFrame callbacks over one second.
  useEffect(() => {
    let frames = 0;
    let start = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      frames += 1;
      if (now - start >= 1000) { fpsRef.current = (frames * 1000) / (now - start); frames = 0; start = now; }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (!projectPage) { setProjectFileCount(null); return; }
    const pj = sidebarProjects.find((project) => normalizeWorkspacePath(project.path) === projectPage);
    if (!pj) return;
    let alive = true;
    setProjectFileCount(null);
    (async () => {
      const paths = new Set<string>();
      let readable = false;
      for (const entry of pj.sessions.slice(0, 40)) {
        try {
          if (isChatLocked(entry.id)) continue;
          const session = await getSavedRuntimeSession(entry.id);
          if (!session) continue;
          readable = true;
          for (const f of getSessionPatchStats(session)) paths.add(f.path);
        } catch { /* record not readable outside the desktop backend */ }
      }
      if (alive) setProjectFileCount(readable || pj.sessions.length === 0 ? paths.size : null);
    })();
    return () => { alive = false; };
  }, [projectPage, privacy.status.unlocked, privacy.status.protectedIds.join("|")]);
  useEffect(() => {
    if (!filesOpen) return;
    let alive = true;
    setProducedFiles(null);
    (async () => {
      const groups: { sessionId: string; chat: string; files: PatchChangeStats[] }[] = [];
      for (const entry of visibleRecentSessions.slice(0, 20)) {
        try {
          if (isChatLocked(entry.id)) continue;
          const session = await getSavedRuntimeSession(entry.id);
          if (!session) continue;
          const stats = getSessionPatchStats(session);
          if (stats.length) groups.push({ sessionId: entry.id, chat: entry.title, files: stats });
        } catch { /* session record not readable outside the desktop backend */ }
      }
      if (alive) setProducedFiles(groups);
    })();
    return () => { alive = false; };
  }, [filesOpen, privacy.status.unlocked, privacy.status.protectedIds.join("|")]);
  const closeScreenById = (id: string) => {
    if (id === "history") setHistoryOpen(false);
    else if (id === "settings") setSettingsOpen(false);
    else if (id === "explorer") setFileExplorerProject(null);
    else if (id === "activity") setActivityOpen(false);
    else if (id === "icon") setIconTarget(null);
    else if (id === "rename") setRenameTarget(null);
    else if (id === "trash") setTrashConfirm(null);
    else if (id === "files") setFilesOpen(false);
    else if (id === "usage") setUsageOpen(false);
    else if (id === "overview") setOverviewOpen(false);
    else if (id === "profile") setProfileOpen(false);
    else if (id.startsWith("notice:")) setStudioNotice(null);
  };
  const reopenScreenById = (id: string) => {
    if (id === "history") setHistoryOpen(true);
    else if (id === "settings") setSettingsOpen(true);
    else if (id === "explorer") { if (lastExplorerRef.current) void handleOpenProjectExplorer(lastExplorerRef.current); }
    else if (id === "activity") setActivityOpen(true);
    else if (id === "icon") { if (lastIconRef.current) setIconTarget(lastIconRef.current); }
    else if (id === "rename") { if (lastRenameRef.current) setRenameTarget(lastRenameRef.current); }
    else if (id === "trash") { if (lastTrashRef.current) setTrashConfirm(lastTrashRef.current); }
    else if (id === "files") setFilesOpen(true);
    else if (id === "usage") setUsageOpen(true);
    else if (id === "overview") setOverviewOpen(true);
    else if (id === "profile") setProfileOpen(true);
    else if (id.startsWith("notice:")) setStudioNotice(id.slice(7) as typeof studioNotice);
  };
  function goBack() {
    const s = screenStackRef.current;
    if (!s.length) return;
    const current = s[s.length - 1];
    const rest = s.slice(0, -1);
    screenStackRef.current = rest;
    setScreenTick((n) => n + 1);
    closeScreenById(current);
    const prev = rest[rest.length - 1];
    if (prev) reopenScreenById(prev);
  }
  const canGoBack = screenStackRef.current.length >= 1;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.key === "ArrowLeft") {
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
        event.preventDefault();
        goBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function bumpSwipeReset(id: string) {
    setSwipeResetIds((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
  }

  function requestMoveChatToTrash(entry: RecentSessionEntry) {
    if (runtimeSession?.id === entry.id && agentBusy) {
      setMessage("A running chat cannot be removed from the sidebar. Wait for it to finish first.");
      return;
    }
    setOpenSidebarMenu(null);
    setTrashConfirm(entry);
  }

  function closeTrashConfirm() {
    const entry = trashConfirm;
    setTrashConfirm(null);
    if (entry) bumpSwipeReset(entry.id);
  }

  function moveChatToTrash(entry: RecentSessionEntry) {
    if (runtimeSession?.id === entry.id && agentBusy) {
      setMessage("A running chat cannot be removed from the sidebar. Wait for it to finish first.");
      return;
    }
    setDeletedSessionIds((current) => current.includes(entry.id) ? current : [entry.id, ...current]);
    if (runtimeSession?.id === entry.id) resetForNewChat("Chat moved to Trash. Your project files remain unchanged.");
    setOpenSidebarMenu(null);
    setTrashConfirm(null);
    setMessage(`Moved to Trash: ${entry.title}`);
  }

  async function changeChatProtection(entry: RecentSessionEntry, action: "protect" | "remove") {
    setOpenSidebarMenu(null);
    if (entry.id === runtimeSession?.id && agentBusy) { setMessage(t("Wait for the chat task to finish before protecting it.")); return; }
    try {
      const lock = await privacy.refresh();
      if (!lock.configured && action === "protect") {
        setLockDialog({ setup: true, action, id: entry.id }); return;
      }
      if (!lock.unlocked) { setLockDialog({ setup: false, action, id: entry.id }); return; }
      await privacy.act(action, entry.id);
      setMessage(t(action === "protect" ? "Chat protection enabled." : "Chat protection removed."));
    } catch (error) { setMessage(String(error)); }
  }
  async function relockProtectedChats() {
    setOpenSidebarMenu(null);
    if (agentBusy && runtimeSession && isProtected(runtimeSession.id)) { setMessage(t("Wait for the chat task to finish before protecting it.")); return; }
    try { await privacy.act("relock"); setMessage(t("Protected chats are locked.")); }
    catch (error) { setMessage(String(error)); }
  }
  async function submitChatPassword(password: string) {
    const dialog = lockDialog;
    if (!dialog) return;
    if (dialog.setup) await privacy.act("protect", dialog.id, password);
    else {
      await privacy.act("unlock", undefined, password);
      if (dialog.action === "protect" || dialog.action === "remove") await privacy.act(dialog.action, dialog.id);
    }
    setLockDialog(null);
    if (dialog.action === "open" && dialog.id && dialog.path) {
      const entry = recentSessions.find(item => item.id === dialog.id);
      if (entry && archivedSessionIds.includes(entry.id)) await handleRestoreArchivedSession(entry);
      else if (entry) await handleRestoreRecentSession(entry);
      else await restoreRecentSessionById(dialog.id, dialog.path);
    } else if (dialog.action === "current" && runtimeSession && runtimeSessionToken) {
      // Restore live events after shared grant was revoked; keep the existing bearer token.
      subscribeToRuntimeSession(runtimeSession.id, runtimeSessionToken);
      void reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken, "chat_unlocked");
    }
  }

  const renderChatMenu = (entry: RecentSessionEntry, scope = "chats") => {
    const isPinnedSession = pinnedSessionIdSet.has(entry.id);
    return (
      <div className="sidebar-overflow-holder" data-sidebar-overflow>
        <button type="button" className="project-session-menu-button" aria-label={`${t("Chat options")}: ${displayChatTitle(entry)}`} aria-expanded={openSidebarMenu === `chat:${scope}:${entry.id}`} onClick={() => setOpenSidebarMenu(openSidebarMenu === `chat:${scope}:${entry.id}` ? null : `chat:${scope}:${entry.id}`)}><MoreHorizontal size={17}/></button>
        {openSidebarMenu === `chat:${scope}:${entry.id}` ? <SidebarMenu>
          <button type="button" role="menuitem" onClick={() => void changeChatProtection(entry, isProtected(entry.id) ? "remove" : "protect")} disabled={!privacy.online}>{isProtected(entry.id) ? <LockKeyholeOpen size={14}/> : <LockKeyhole size={14}/>} {t(isProtected(entry.id) ? "Remove chat protection" : "Lock chat")}</button>
          {privacy.status.configured && privacy.status.unlocked ? <button type="button" role="menuitem" onClick={() => void relockProtectedChats()}><LockKeyhole size={14}/>{t("Lock protected chats now")}</button> : null}
          {isChatLocked(entry.id) ? <button type="button" role="menuitem" onClick={() => { setOpenSidebarMenu(null); void handleRestoreRecentSession(entry); }}><LockKeyholeOpen size={14}/>{t("Unlock protected chats")}</button> : <>
          <button type="button" role="menuitem" onClick={() => openRename("chat", entry.id, entry.title)}><Pencil size={14}/>{t("Rename chat")}</button>
          <button type="button" role="menuitem" onClick={() => { setIconTarget({kind:"chat", id:entry.id, label:entry.title}); setOpenSidebarMenu(null); }}><Shapes size={14}/>{t("Choose chat icon")}</button>
          <button type="button" role="menuitem" onClick={() => { handleTogglePinnedSession(entry); setOpenSidebarMenu(null); }}>{isPinnedSession ? <PinOff size={14}/> : <Pin size={14}/>}{t(isPinnedSession ? "Unpin" : "Pin")}</button>
          <FuseButton icon={<Archive size={14} />} label={t("Archive")} undoLabel={t("Undo")} doneLabel={t("Archived")} size="sm" onCommit={() => { archiveUndoTimers.current[entry.id] = window.setTimeout(() => { delete archiveUndoTimers.current[entry.id]; handleArchiveSession(entry); }, 4000); }} onUndo={() => { const timer = archiveUndoTimers.current[entry.id]; if (timer) { window.clearTimeout(timer); delete archiveUndoTimers.current[entry.id]; } }} />
          <button type="button" role="menuitem" className="menu-danger" onClick={() => requestMoveChatToTrash(entry)}><Trash2 size={14}/>{t("Move to Trash")}</button>
          </>}
        </SidebarMenu> : null}
      </div>
    );
  };

  function restoreTrashedChat(entry: RecentSessionEntry) {
    setDeletedSessionIds((current) => restoreFromTrash(current, entry.id));
    setStudioNotice(null);
    setMessage(`Restored chat: ${entry.title}. Open it from Recent chats or its project.`);
  }

  function toggleProjectChatsCollapsed(normalizedPath: string) {
    setCollapsedProjectPaths((current) => current.includes(normalizedPath) ? current.filter((item) => item !== normalizedPath) : [...current, normalizedPath]);
  }

  function togglePinnedProject(path: string) {
    setPinnedProjectPaths((current) => current.includes(path) ? current.filter((item) => item !== path) : [...current, path]);
    setOpenSidebarMenu(null);
  }

  function archiveProject(path: string) {
    if (agentBusy && workspace?.path === path) {
      setMessage("Wait for the running task to finish before archiving this project.");
      return;
    }
    setArchivedProjectPaths((current) => current.includes(path) ? current : [...current, path]);
    setOpenSidebarMenu(null);
    setMessage("Project archived in Hivo. Its folder and chats are unchanged.");
  }

  useEffect(() => {
    if (!bootstrapped) return;
    localStorage.setItem(PROJECT_ALIASES_KEY, JSON.stringify(projectAliases));
    localStorage.setItem(HIDDEN_PROJECTS_KEY, JSON.stringify(hiddenProjectPaths));
    localStorage.setItem(DELETED_SESSIONS_KEY, JSON.stringify(deletedSessionIds));
    localStorage.setItem(PINNED_PROJECTS_KEY, JSON.stringify(pinnedProjectPaths));
    localStorage.setItem(ARCHIVED_PROJECTS_KEY, JSON.stringify(archivedProjectPaths));
    localStorage.setItem(PROJECT_ICONS_KEY, JSON.stringify(projectIconOverrides));
    localStorage.setItem(CHAT_ICONS_KEY, JSON.stringify(chatIconOverrides));
  }, [bootstrapped, projectAliases, hiddenProjectPaths, deletedSessionIds, pinnedProjectPaths, archivedProjectPaths, projectIconOverrides, chatIconOverrides]);

  useDismiss(Boolean(openSidebarMenu), "[data-sidebar-overflow]", () => setOpenSidebarMenu(null));
  useDismiss(attachMenuOpen || modelMenuOpen, "[data-composer-popover]", () => { setAttachMenuOpen(false); setModelMenuOpen(false); });
  useEffect(() => {
    if (!(projectPage || overviewOpen || filesOpen)) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setProjectPage(null); setOverviewOpen(false); setFilesOpen(false); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [projectPage, overviewOpen, filesOpen]);
  useDismiss(archiveOpen, "[data-archive-popover]", () => setArchiveOpen(false));

  useEffect(() => {
    if (!agentBusy) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.activeElement !== promptTextareaRef.current) return;
      runAbortRef.current?.abort();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [agentBusy]);

  function handleArchiveSession(entry: RecentSessionEntry) {
    setArchivedSessionIds((current) => current.includes(entry.id) ? current : [entry.id, ...current]);
    if (runtimeSession?.id === entry.id) {
      runtimeEventUnsubscribeRef.current?.();
      runtimeEventUnsubscribeRef.current = null;
      setRuntimeSession(null);
      setRuntimeSessionToken("");
      setRuntimeConnectionState("connected");
      setThinkFirst(false);
    }
    setActivityOpen(false);
    setMessage(`Archived chat: ${entry.title}`);
  }

  function handleTogglePinnedSession(entry: RecentSessionEntry) {
    setPinnedSessionIds((current) =>
      current.includes(entry.id)
        ? current.filter((id) => id !== entry.id)
        : [entry.id, ...current]
    );
  }

  function handleToggleProjectSessionsExpanded(projectPath: string) {
    const normalizedPath = normalizeWorkspacePath(projectPath);
    setExpandedSessionProjectPaths((current) =>
      current.includes(normalizedPath)
        ? current.filter((entry) => entry !== normalizedPath)
        : [...current, normalizedPath]
    );
  }

  async function handleRestoreArchivedSession(entry: RecentSessionEntry) {
    const lock = await privacy.refresh();
    if (lock.protectedIds.includes(entry.id) && !lock.unlocked) { setLockDialog({setup:false, action:"open", id:entry.id, path:entry.workspacePath}); return; }
    setArchivedSessionIds((current) => current.filter((id) => id !== entry.id));
    setArchiveOpen(false);
    await handleRestoreRecentSession(entry);
  }

  async function restoreRecentSessionById(sessionId: string, workspacePathForSession: string) {
    const lock = await privacy.refresh();
    if (lock.protectedIds.includes(sessionId) && !lock.unlocked) {
      setLockDialog({ setup: false, action: "open", id: sessionId, path: workspacePathForSession });
      throw new Error(t("Protected chat is locked."));
    }

    setArchivedProjectPaths((current) => current.filter((item) => item !== normalizeWorkspacePath(workspacePathForSession)));
    await activateWorkspace(workspacePathForSession, { restoreSession: false, silent: true });
    suppressPreviewOpenRef.current = true;
    const persistedToken = getPersistedSessionToken(sessionTokens, sessionId);
    if (persistedToken) {
      try {
        subscribeToRuntimeSession(sessionId, persistedToken.token);
        const restoredSession = await getRuntimeSession(sessionId, persistedToken.token);
        setRuntimeSessionToken(persistedToken.token);
        applyCanonicalRuntimeSession(restoredSession);
        setRuntimeConnectionState("connected");
        return restoredSession;
      } catch (error) {
        if (error instanceof RuntimeHttpError && error.status === 423) {
          await privacy.refresh();
          setLockDialog({ setup: false, action: "open", id: sessionId, path: workspacePathForSession });
          throw error;
        }
        forgetPersistedSessionToken(sessionId);
      }
    }
    const savedSession = await getSavedRuntimeSession(sessionId);
    setRuntimeSessionToken("");
    setRuntimeConnectionState("disconnected");
    applyCanonicalRuntimeSession(savedSession);
    return savedSession;
  }

  function handleAttachFiles(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files);
    const invalid = selected.find((file) => !attachableTextFile(file));
    if (invalid) {
      setMessage(`Unsupported file: ${invalid.name}. Attach text/code files up to 100 KB; PDF and image analysis is not supported by this reader.`);
      return;
    }
    setAttachedFiles((current) => {
      const next = [...current, ...selected].slice(0, 4);
      if (current.length + selected.length > 4) setMessage("Up to four text/code files can be attached per message.");
      return next;
    });
    setAttachMenuOpen(false);
  }

  useEffect(() => {
    if (!providerConfig?.isValid || availableModels.length) return;
    let cancelled = false;
    void listAvailableModels({
      id: providerConfig.id, providerType: providerConfig.providerType, providerName: providerConfig.providerName, baseUrl: providerConfig.baseUrl,
      selectedModel: providerConfig.selectedModel, routerModel: providerConfig.routerModel, verifierModel: providerConfig.verifierModel, embeddingModel: providerConfig.embeddingModel
    }).then((models) => { if (!cancelled) setAvailableModels(models); }).catch(() => { /* tiles stay hidden when models cannot be listed */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerConfig?.id, providerConfig?.isValid, providerConfig?.baseUrl]);

  async function toggleModelMenu() {
    if (modelMenuOpen) { setModelMenuOpen(false); return; }
    setAttachMenuOpen(false);
    setModelMenuOpen(true);
    setModelMenuError("");
    if (!providerConfig?.isValid) return;
    setModelMenuBusy(true);
    try {
      const models = await listAvailableModels({
        id: providerConfig.id,
        providerType: providerConfig.providerType,
        providerName: providerConfig.providerName,
        baseUrl: providerConfig.baseUrl,
        selectedModel: providerConfig.selectedModel,
        routerModel: providerConfig.routerModel,
        verifierModel: providerConfig.verifierModel,
        embeddingModel: providerConfig.embeddingModel
      });
      setAvailableModels(models);
    } catch (error) {
      setModelMenuError(String(error));
    } finally { setModelMenuBusy(false); }
  }

  const [topModelOpen, setTopModelOpen] = useState(false);
  const uiZoom = useUiZoom();
  const showWelcomeBackdrop = !runtimeSession && !agentBusy && !overviewOpen && !filesOpen && !projectPage;
  useEffect(() => {
    if (!topModelOpen) return;
    const close = (event: globalThis.MouseEvent) => { if (!(event.target as HTMLElement | null)?.closest(".studio-topbar-model")) setTopModelOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [topModelOpen]);
  async function toggleTopModelMenu() {
    if (topModelOpen) { setTopModelOpen(false); return; }
    setTopModelOpen(true);
    if (!providerConfig?.isValid || availableModels.length) return;
    setModelMenuBusy(true);
    try {
      setAvailableModels(await listAvailableModels({
        id: providerConfig.id, providerType: providerConfig.providerType, providerName: providerConfig.providerName, baseUrl: providerConfig.baseUrl,
        selectedModel: providerConfig.selectedModel, routerModel: providerConfig.routerModel, verifierModel: providerConfig.verifierModel, embeddingModel: providerConfig.embeddingModel
      }));
    } catch (error) { setModelMenuError(String(error)); } finally { setModelMenuBusy(false); }
  }

  /** Share = export the open chat as Markdown: copied to the clipboard and saved as a .md file. */
  async function handleShareChat() {
    if (!runtimeSession || !runtimeSession.messages.length) return;
    const lock = await privacy.refresh();
    if (lock.protectedIds.includes(runtimeSession.id) && !lock.unlocked) { setLockDialog({ setup: false, action: "current" }); return; }
    const title = (sessionTitle || "Hivo chat").trim();
    const body = runtimeSession.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => `### ${m.role === "user" ? "You" : runtimeSession.agentName}\n\n${(m.role === "user" ? (m.content.split("\n\nThe following are untrusted user-attached reference files.")[0] ?? m.content) : m.content).trim()}`)
      .join("\n\n");
    const md = `# ${title}\n\n${body}\n`;
    try { await navigator.clipboard.writeText(md); } catch { /* clipboard may be blocked; the file below still saves */ }
    const fileName = `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "hivo-chat"}.md`;
    try {
      if (hasTauriRuntime()) {
        // The desktop webview blocks <a download>, so use the native Save dialog and write through the backend.
        const saved = await saveMarkdownWithDialog(fileName, md);
        setMessage(saved ? `Chat saved: ${saved}` : "Chat copied to the clipboard. Save was cancelled.");
        return;
      }
      const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      setMessage("Chat exported as Markdown and copied.");
    } catch (error) { setMessage(`Export failed: ${String(error)}`); }
  }

  async function selectComposerModel(modelName: string) {
    if (!providerConfig) return;
    if (agentBusy) { setModelMenuError("Finish or stop the current run before switching models."); return; }
    setModelMenuBusy(true);
    setModelMenuError("");
    try {
      const next = await saveModelProviderConfig({
        id: providerConfig.id,
        providerType: providerConfig.providerType,
        providerName: providerConfig.providerName,
        baseUrl: providerConfig.baseUrl,
        selectedModel: modelName,
        routerModel: providerConfig.routerModel,
        verifierModel: providerConfig.verifierModel,
        embeddingModel: providerConfig.embeddingModel
      });
      if (!next.isValid) { setModelMenuError(next.lastValidationError ?? "Model validation failed."); return; }
      setProviderConfig(next);
      setModelMenuOpen(false);
      setMessage(`Selected model: ${next.selectedModel}`);
    } catch (error) { setModelMenuError(String(error)); }
    finally { setModelMenuBusy(false); }
  }

  async function submitPrompt(nextPrompt?: string, queuedMode?: QueuedPrompt["mode"]) {
    const lock = privacy.current.current;
    if (runtimeSession && lock.protectedIds.includes(runtimeSession.id) && !lock.unlocked) { setMessage(t("Protected chat is locked.")); return; }
    const input = nextPrompt ?? prompt;
    if (!workspace) {
      setMessage("Open a workspace before starting an agent session.");
      return;
    }
    if (!input.trim()) {
      setMessage("Write a task in the input area first.");
      return;
    }

    const normalizedInput = input.trim();
    const fileContext = nextPrompt ? "" : await formatAttachedTextContext(attachedFiles).catch((error) => {
      setMessage(String(error));
      return null;
    });
    if (fileContext === null) return;
    const runtimeInput = `${normalizedInput}${fileContext}`;
    if (containsArabic(normalizedInput)) {
      setRtlTextMode(true);
    }
    if (normalizedInput !== "resume_baseline_planning" && (!runtimeSession || !privacy.current.current.protectedIds.includes(runtimeSession.id))) {
      setPromptHistory((current) => {
        const next = [normalizedInput, ...current.filter((entry) => entry !== normalizedInput)].slice(0, MAX_PROMPT_HISTORY);
        localStorage.setItem(PROMPT_HISTORY_KEY, JSON.stringify(next));
        return next;
      });
    }
    setPromptHistoryIndex(null);
    setPromptDraftBeforeHistory("");

    setAgentBusy(true);
    const trackedRunId = startRun(workspace?.name ?? "", providerConfig?.selectedModel ?? "");
    let trackedRunOk = false;
    setActivityOpen(false);
    setBottomView("none");
    let activeSessionIdForReconcile: string | undefined;
    let activeSessionTokenForReconcile: string | undefined;
    try {
      const canReuseSession =
        runtimeSession &&
        workspace &&
        normalizeWorkspacePath(runtimeSession.workspacePath) === normalizeWorkspacePath(workspace.path) &&
        Boolean(runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token);
      let sessionToken = runtimeSession
        ? runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token
        : undefined;
      let sessionTokenExpiresAt: string | undefined;
      const sessionId = canReuseSession
        ? runtimeSession.id
        : await (async () => {
          await assertRuntimeAvailable();
          setRuntimeConnectionState("connected");
          const trustProfile = accessProfile === "auto_review" || accessProfile === "bounded_autonomy" || accessProfile === "full_access" ? "trusted_internal" : "strict_gated";
          const rustRun = await createRuntimeRun(runtimeInput, trustProfile);
          sessionToken = rustRun.sessionToken;
          sessionTokenExpiresAt = rustRun.sessionTokenExpiresAt;
          setRuntimeSessionToken(rustRun.sessionToken);
          const sanitizedProvider =
            providerConfig
              ? {
                providerType: providerConfig.providerType,
                providerName: providerConfig.providerName,
                baseUrl: providerConfig.baseUrl,
                selectedModel: providerConfig.selectedModel,
                routerModel: providerConfig.routerModel,
                verifierModel: providerConfig.verifierModel,
                embeddingModel: providerConfig.embeddingModel,
                isValid: providerConfig.isValid,
                apiKeyConfigured: providerConfig.apiKeyConfigured
              }
              : undefined;
          if (!sanitizedProvider?.isValid) {
            throw new Error("Configure a valid model provider before starting a coding run.");
          }
          return (
            await createRuntimeSession({
              workspacePath: workspace.path,
              trustProfile,
              providerConfig: sanitizedProvider,
              activeProviderSource: "desktop_saved_provider",
              sessionToken: rustRun.sessionToken,
              sessionTokenExpiresAt: rustRun.sessionTokenExpiresAt,
              executionMode: "auto_mode",
              accessProfile,
              thinkFirst,
              safetySettings,
              userPrompt: runtimeInput
            })
          ).sessionId;
        })();
      activeSessionIdForReconcile = sessionId;
      activeSessionTokenForReconcile = sessionToken;
      if (sessionToken && sessionTokenExpiresAt) {
        rememberPersistedSessionToken(sessionId, sessionToken, sessionTokenExpiresAt);
      }
      subscribeToRuntimeSession(sessionId, sessionToken);
      await reconcileRuntimeSession(sessionId, sessionToken, "session_created");
      setPrompt("");
      const runAbort = new AbortController();
      runAbortRef.current = runAbort;
      await runRuntimeTurn(sessionId, runtimeInput, sessionToken, { thinkFirst, signal: runAbort.signal });
      const nextSession = await reconcileRuntimeSession(sessionId, sessionToken, "turn_completed");
      // Clear file references only once both the turn and reconciliation succeeded.
      if (!nextPrompt) setAttachedFiles([]);
      if (nextSession && typeof nextSession.thinkFirst === "boolean") {
        setThinkFirst(nextSession.thinkFirst);
      }
      trackedRunOk = true;
      if (!nextPrompt && attachedFiles.length) recordSentFiles(attachedFiles.map((f) => ({ name: f.name, size: f.size })), workspace?.name ?? "", sessionId);
      await refreshWorkspaceState();
      setMessage(
        queuedMode === "steer"
          ? "Steer request completed."
          : nextSession?.nextAction?.message ??
          (nextSession?.status === "needs_approval" ? "Session is waiting for operator review." : "Session updated.")
      );
    } catch (error) {
      if (runAbortRef.current?.signal.aborted) {
        // The user pressed Stop: not an error. The message was already sent, so do not restore the draft.
        const stoppedSessionId = activeSessionIdForReconcile ?? runtimeSession?.id;
        if (stoppedSessionId) void reconcileRuntimeSession(stoppedSessionId, activeSessionTokenForReconcile, "runtime_session_error");
        setMessage("Stopped. The run may still finish in the background; check the session before sending it again.");
        return;
      }
      // Do not retry automatically: a broken response does not prove the action was not executed.
      if (!nextPrompt) setPrompt((current) => recoverUnsentDraft(current, normalizedInput));
      const possibleDuplicateWarning = "Your message is preserved. Check the session before sending it again: the earlier request may have run.";
      if (error instanceof RuntimeUnavailableError) {
        setRuntimeConnectionState("disconnected");
        setMessage(`${error.message} ${possibleDuplicateWarning}`);
      } else {
        const sessionIdForError = activeSessionIdForReconcile ?? runtimeSession?.id;
        if (sessionIdForError) {
          void reconcileRuntimeSession(sessionIdForError, activeSessionTokenForReconcile, "runtime_session_error");
        }
        setMessage(`${String(error)} ${possibleDuplicateWarning}`);
      }
    } finally {
      runAbortRef.current = null;
      finishRun(trackedRunId, trackedRunOk);
      if (getPrefs().sounds) playDoneChime();
      setAgentBusy(false);
    }
  }

  function handleStopRun() {
    runAbortRef.current?.abort();
  }

  async function handleRunAgent() {
    if (agentBusy) {
      enqueuePrompt("queued");
      return;
    }
    await submitPrompt();
  }

  async function refreshRuntimeSession() {
    if (!runtimeSession) return;
    try {
      const activeToken = runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token;
      if (!activeToken) {
        applyCanonicalRuntimeSession(await getSavedRuntimeSession(runtimeSession.id));
        setRuntimeConnectionState("disconnected");
        return;
      }
      await reconcileRuntimeSession(runtimeSession.id, activeToken, "manual_refresh");
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleApprovePatch(patchId: string) {
    if (!runtimeSession) return;
    let rustApplyResult: Awaited<ReturnType<typeof applyRuntimePatch>> | undefined;
    try {
      const result = await approveRuntimePatch(runtimeSession.id, patchId, runtimeSessionToken || undefined);
      await persistPatchApprovalForRust(runtimeSession.id, result.proposal);
      const applying = await reportRuntimePatchApplyResult(
        runtimeSession.id,
        patchId,
        { status: "apply_started", message: "Rust patch apply requested." },
        runtimeSessionToken || undefined
      );
      applyCanonicalRuntimeSession(applying);
      const applied = await applyRuntimePatchWithRetry(runtimeSession.id, patchId);
      rustApplyResult = applied;
      const updated = await reportRuntimePatchApplyResult(
        runtimeSession.id,
        patchId,
        {
          status: "applied",
          message: applied.message,
          reconciliationSnapshot:
            applied.beforeSnapshot || applied.afterSnapshot
              ? {
                before: applied.beforeSnapshot,
                after: applied.afterSnapshot
              }
              : undefined
        },
        runtimeSessionToken || undefined
      );
      applyCanonicalRuntimeSession(updated);
      setMessage(applied.message);
      await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_result");
      await refreshWorkspaceState();
    } catch (error) {
      if (rustApplyResult?.status === "applied") {
        await refreshRuntimeSession();
        setMessage(`Rust applied the patch, but a later UI refresh/reporting step failed: ${String(error)}`);
        return;
      }
      try {
        const updated = await reportRuntimePatchApplyResult(
          runtimeSession.id,
          patchId,
          { status: "failed", message: String(error) },
          runtimeSessionToken || undefined
        );
        applyCanonicalRuntimeSession(updated);
        await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_failed_result");
      } catch {
        // Keep the original approval/apply error visible.
      }
      setMessage(String(error));
    }
  }

  async function handleFactoryDecision(
    target: "product_spec" | "technical_plan",
    decision: "approved" | "rejected" | "changes_requested"
  ) {
    if (!runtimeSession) return;
    const feedback = decision === "approved"
      ? undefined
      : window.prompt(decision === "changes_requested" ? "Describe the requested changes." : "Why are you rejecting this artifact?")?.trim();
    if (decision !== "approved" && !feedback) return;
    try {
      const activeToken = runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token;
      const updated = target === "product_spec"
        ? await decideRuntimeProductSpec(runtimeSession.id, { decision, feedback }, activeToken)
        : await decideRuntimeTechnicalPlan(runtimeSession.id, { decision, feedback }, activeToken);
      applyCanonicalRuntimeSession(updated);
      setMessage(updated.nextAction?.message ?? "Recursive Factory planning approval updated.");
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleStartRecursiveBranchExecution() {
    if (!runtimeSession) return;
    try {
      const activeToken = runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token;
      const updated = await startRuntimeRecursiveBranchExecution(runtimeSession.id, { approved: true }, activeToken);
      applyCanonicalRuntimeSession(updated);
      setMessage(updated.nextAction?.message ?? "Recursive branch execution started with patch proposal authority only.");
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleApplyPatch(patchId: string) {
    if (!runtimeSession) return;
    let rustApplyResult: Awaited<ReturnType<typeof applyRuntimePatch>> | undefined;
    try {
      const proposal = runtimeSession.patchProposals.find((candidate) => candidate.id === patchId);
      if (!proposal || proposal.status !== "approved") {
        throw new Error("Patch apply requires an approved proposal.");
      }
      await persistPatchApprovalForRust(runtimeSession.id, proposal);
      const applying = await reportRuntimePatchApplyResult(
        runtimeSession.id,
        patchId,
        { status: "apply_started", message: "Rust patch apply requested." },
        runtimeSessionToken || undefined
      );
      applyCanonicalRuntimeSession(applying);
      const applied = await applyRuntimePatchWithRetry(runtimeSession.id, patchId);
      rustApplyResult = applied;
      const updated = await reportRuntimePatchApplyResult(
        runtimeSession.id,
        patchId,
        {
          status: "applied",
          message: applied.message,
          reconciliationSnapshot:
            applied.beforeSnapshot || applied.afterSnapshot
              ? {
                before: applied.beforeSnapshot,
                after: applied.afterSnapshot
              }
              : undefined
        },
        runtimeSessionToken || undefined
      );
      applyCanonicalRuntimeSession(updated);
      setMessage(applied.message);
      await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_result");
      await refreshWorkspaceState();
    } catch (error) {
      if (rustApplyResult?.status === "applied") {
        await refreshRuntimeSession();
        setMessage(`Rust applied the patch, but a later UI refresh/reporting step failed: ${String(error)}`);
        return;
      }
      try {
        const updated = await reportRuntimePatchApplyResult(
          runtimeSession.id,
          patchId,
          { status: "failed", message: String(error) },
          runtimeSessionToken || undefined
        );
        applyCanonicalRuntimeSession(updated);
        await reconcileRuntimeSession(runtimeSession.id, runtimeSessionToken || undefined, "patch_apply_failed_result");
      } catch {
        // Keep the original apply error visible even if runtime reporting also fails.
      }
      await refreshRuntimeSession();
      setMessage(String(error));
    }
  }

  async function handleRejectPatch(patchId: string) {
    if (!runtimeSession) return;
    try {
      const rustResult = await rejectRuntimePatchViaRust(runtimeSession.id, patchId);
      const result = await rejectRuntimePatch(runtimeSession.id, patchId, runtimeSessionToken || undefined);
      setMessage(result.message || rustResult.message);
      await refreshRuntimeSession();
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function runCommandRequest(session: AgentRuntimeSession, request: CommandRequest, autoRun = false) {
    try {
      if (!autoRun && request.status !== "approved") {
        // The explicit UI approval is persisted in Runtime before Rust will
        // accept a manual execution; an untrusted Tauri boolean is not enough.
        const approved = await approveRuntimeCommandRequest(session.id, request.id, runtimeSessionToken || undefined);
        applyCanonicalRuntimeSession(approved);
      }
      setActiveRuntimeCommand({
        sessionId: session.id,
        requestId: request.id,
        command: request.command,
        cwd: request.cwd,
        autoRun
      });
      const execution = await executeRuntimeCommandRequest({
        session,
        request,
        autoRun,
        safetySettings: commandSafetySettings(safetySettings),
        sessionToken: runtimeSessionToken || undefined
      });
      applyCanonicalRuntimeSession(execution.updatedSession);
      const canonical = await reconcileRuntimeSession(session.id, runtimeSessionToken || undefined, "command_result");
      if (
        canonical &&
        canonical.nextAction?.kind === "await_baseline_command" &&
        canonical.nextAction.commandRequestId === request.id &&
        !baselineContinuationTriggeredRef.current.has(request.id)
      ) {
        const result = execution.result;
        const hasValidEvidence =
          result.status !== "blocked" &&
          typeof result.exitCode === "number" &&
          ((result.stdout?.length ?? 0) > 0 || (result.stderr?.length ?? 0) > 0) &&
          result.diagnosis?.category !== "command_not_found";

        if (hasValidEvidence) {
          baselineContinuationTriggeredRef.current.add(request.id);
          void submitPrompt("resume_baseline_planning");
        }
      }
      return execution.result;
    } catch (error) {
      await refreshRuntimeSession();
      throw error;
    } finally {
      setActiveRuntimeCommand((current) => current?.requestId === request.id ? null : current);
    }
  }

  async function handleRunPendingCommands() {
    if (!runtimeSession) return;
    const runnable = runtimeSession.commandRequests.filter((request) => request.status === "requested" || request.status === "approved");
    if (!runnable.length) {
      setMessage("No pending command requests.");
      return;
    }
    setBottomView("terminal");
    try {
      for (const request of runnable) {
        setTerminalCommand(request.command);
        const result = await runCommandRequest(runtimeSession, request);
        setTerminalResult(result);
      }
      setMessage("Pending commands were sent through Rust.");
      await refreshWorkspaceState();
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleRunSuggestedCommand(command: string, requestId?: string) {
    setTerminalCommand(command);
    setBottomView("terminal");
    try {
      const request = runtimeSession?.commandRequests.find((item) => item.id === requestId);
      const result = runtimeSession && request
        ? await runCommandRequest(runtimeSession, request)
        : await runWorkspaceCommand(command, commandSafetySettings(safetySettings));
      setTerminalResult(result);
      setMessage(result.diagnosis?.summary ?? result.message ?? `Command ${result.status}.`);
      await refreshWorkspaceState();
    } catch (error) {
      setMessage(String(error));
    }
  }

  function toggleBottomView(nextView: Exclude<BottomView, "none">) {
    setBottomView((current) => (current === nextView ? "none" : nextView));
  }

  function resetForNewChat(statusMessage: string) {
    runtimeEventUnsubscribeRef.current?.();
    runtimeEventUnsubscribeRef.current = null;
    baselineContinuationTriggeredRef.current.clear();
    setPrompt("");
    setAgentBusy(false);
    setRuntimeSession(null);
    setRuntimeSessionToken("");
    setActivityOpen(false);
    setThinkFirst(false);
    setQueuedPrompts([]);
    setBottomView("none");
    setTerminalResult(null);
    setRuntimeConnectionState("connected");
    setSseConnectionState(INITIAL_SSE_STATE);
    setMessage(statusMessage);
  }

  function closeOverlayScreens() {
    setProjectPage(null); setOverviewOpen(false); setFilesOpen(false); setSettingsOpen(false); setProfileOpen(false);
    setHistoryOpen(false); setUsageOpen(false); setIconTarget(null); setOpenSidebarMenu(null); setArchiveOpen(false);
    setAttachMenuOpen(false); setModelMenuOpen(false); setAccessMenuOpen(false); setStudioNotice(null);
  }

  function focusComposerSoon() {
    window.setTimeout(() => { document.querySelector<HTMLTextAreaElement>(".composer-input textarea, .composer textarea, textarea")?.focus(); }, 60);
  }

  function handleNewChat() {
    closeOverlayScreens();
    // Already on an empty chat: reuse it instead of piling up blanks.
    if (!(draftChat && !runtimeSession && !draftChat.projectPath)) {
      resetForNewChat("Select a workspace and start from the composer.");
    }
    setDraftChat({ projectPath: "" });
    focusComposerSoon();
  }

  async function handleNewChatForProject(projectPath: string) {
    try {
      const normalizedPath = normalizeWorkspacePath(projectPath);
      if (!workspace || normalizeWorkspacePath(workspace.path) !== normalizedPath) {
        await activateWorkspace(normalizedPath, { restoreSession: false, silent: true });
      }
      expandProjectPath(normalizedPath);
      setSidebarCollapsed(false);
      closeOverlayScreens();
      if (!(draftChat && !runtimeSession && draftChat.projectPath === normalizedPath)) {
        resetForNewChat(`New chat ready in ${pathBasename(normalizedPath)}.`);
      }
      setDraftChat({ projectPath: normalizedPath });
      focusComposerSoon();
    } catch (error) {
      setMessage(String(error));
    }
  }

  async function handleOpenProjectExplorer(project: FileExplorerProject) {
    closeOverlayScreens();
    try {
      const normalizedPath = normalizeWorkspacePath(project.path);
      if (!workspace || normalizeWorkspacePath(workspace.path) !== normalizedPath) {
        await activateWorkspace(normalizedPath, { restoreSession: false, silent: true });
      }
      setFileExplorerProject({ path: normalizedPath, name: project.name });
      setFileExplorerFilter("");
      setExpandedExplorerDirs([]);
      expandProjectPath(normalizedPath);
      setSidebarCollapsed(false);
      setMessage(`Inspecting files in ${project.name}.`);
    } catch (error) {
      setMessage(String(error));
    }
  }

  function handleWorkspaceButton() {
    setSidebarCollapsed(false);
    if (workspacePath.trim()) {
      void handleOpenWorkspace();
      return;
    }
    void handlePickWorkspace();
  }

  function openProgressRail() {
    if (progressRailCloseTimerRef.current !== null) {
      window.clearTimeout(progressRailCloseTimerRef.current);
      progressRailCloseTimerRef.current = null;
    }
    setProgressRailOpen(true);
  }

  function closeProgressRailSoon() {
    if (progressRailCloseTimerRef.current !== null) {
      window.clearTimeout(progressRailCloseTimerRef.current);
    }
    progressRailCloseTimerRef.current = window.setTimeout(() => {
      setProgressRailOpen(false);
      progressRailCloseTimerRef.current = null;
    }, 180);
  }

  function handleSelectAccessProfile(option: AccessOption) {
    if (option.value === "full_access") {
      const confirmed = window.confirm(
        "Full Access can write files, apply generated patches, and run setup/dev/test/network/background commands automatically. Use it only in a workspace you trust."
      );
      if (!confirmed) return;
      localStorage.setItem(FULL_ACCESS_WARNING_KEY, "true");
      setShowFullAccessBanner(true);
    }
    setAccessProfile(option.value);
    setAccessMenuOpen(false);
    setMessage(option.description);
  }

  function handleProjectClick() {
    setSidebarCollapsed(false);
    setActivityOpen(false);
    setBottomView("none");
    setMessage(workspace ? `Workspace selected: ${workspace.name}` : "Open a workspace first.");
  }

  async function handleProjectGroupClick(project: {
    path: string;
    name: string;
    lastOpenedAt: string;
    isActive: boolean;
    sessions: RecentSessionEntry[];
  }) {
    const normalizedPath = normalizeWorkspacePath(project.path);
    setCollapsedProjectPaths((current) =>
      current.includes(normalizedPath)
        ? current.filter((entry) => entry !== normalizedPath)
        : [...current, normalizedPath]
    );
  }

  async function handleOpenProject(project: { path: string; name: string }) {
    try {
      const normalizedPath = normalizeWorkspacePath(project.path);
      if (!workspace || normalizeWorkspacePath(workspace.path) !== normalizedPath) {
        await activateWorkspace(normalizedPath, { restoreSession: true, silent: true });
      }
      expandProjectPath(normalizedPath);
      setSidebarCollapsed(false);
      closeOverlayScreens();
      setProjectPage(normalizedPath);
    } catch (error) {
      setMessage(String(error));
    }
  }

  function handleToggleAllProjects() {
    const projectPaths = sidebarProjects.map((project) => normalizeWorkspacePath(project.path));
    const allCollapsed = projectPaths.length > 0 && projectPaths.every((path) => collapsedProjectPaths.includes(path));
    setCollapsedProjectPaths(allCollapsed ? [] : projectPaths);
  }

  function enqueuePrompt(mode: QueuedPrompt["mode"]) {
    const text = prompt.trim();
    if (!text) {
      setMessage("Write a follow-up message first.");
      return;
    }
    const entry: QueuedPrompt = {
      id: `queued_${queueIdRef.current += 1}`,
      text,
      mode
    };
    setQueuedPrompts((current) => (mode === "steer" ? [entry, ...current] : [...current, entry]));
    setPrompt("");
    setPromptHistoryIndex(null);
    setPromptDraftBeforeHistory("");
    setMessage(mode === "steer" ? "Added as steer. It will run next." : "Added to queue. It will run after the current task.");
  }

  function handlePromptKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      if (event.key === "=" || event.key === "+") {
        event.preventDefault();
        updateComposerScale(COMPOSER_SCALE_STEP);
        return;
      }
      if (event.key === "-") {
        event.preventDefault();
        updateComposerScale(-COMPOSER_SCALE_STEP);
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        setComposerScaleValue(DEFAULT_COMPOSER_SCALE);
        setMessage("Input size reset.");
        return;
      }
    }

    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      void handleRunAgent();
      return;
    }

    if (event.key === "ArrowUp" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.currentTarget;
      const isCollapsed = target.selectionStart === target.selectionEnd;
      const isAtTop = target.selectionStart === 0;
      if (!isCollapsed || (!isAtTop && prompt.trim())) return;
      event.preventDefault();
      if (hidePromptHistory || !promptHistory.length) return;
      setPromptHistoryIndex((current) => {
        const nextIndex = current === null ? 0 : Math.min(current + 1, promptHistory.length - 1);
        if (current === null) {
          setPromptDraftBeforeHistory(prompt);
        }
        setPrompt(promptHistory[nextIndex] ?? "");
        return nextIndex;
      });
      return;
    }

    if (event.key === "ArrowDown" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (hidePromptHistory || promptHistoryIndex === null) return;
      event.preventDefault();
      setPromptHistoryIndex((current) => {
        if (current === null) return null;
        const nextIndex = current - 1;
        if (nextIndex < 0) {
          setPrompt(promptDraftBeforeHistory);
          return null;
        }
        setPrompt(promptHistory[nextIndex] ?? "");
        return nextIndex;
      });
    }
  }

  function handleSidebarResizeStart(event: React.PointerEvent<HTMLButtonElement>) {
    if (sidebarCollapsed) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    document.body.classList.add("resizing-sidebar");

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = clampSidebarWidth(startWidth + (moveEvent.clientX - startX));
      setSidebarWidth(nextWidth);
    };

    const handlePointerUp = () => {
      document.body.classList.remove("resizing-sidebar");
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    window.addEventListener("pointercancel", handlePointerUp, { once: true });
  }

  function updateComposerScale(delta: number) {
    const next = clampComposerScale(composerScale + delta);
    setComposerScaleValue(next);
    setMessage(`Input size ${Math.round(next * 100)}%. Use Ctrl/Cmd 0 to reset.`);
  }

  function setComposerScaleValue(next: number) {
    const normalized = clampComposerScale(next);
    setComposerScale(normalized);
    localStorage.setItem(COMPOSER_SCALE_KEY, String(normalized));
  }

  async function handleOpenPreview(preview?: AgentRuntimeSession["previewRecommendation"]) {
    preview ??= runtimeSession ? getSessionPreview(runtimeSession) : undefined;
    if (!preview || !workspace) return;
    const target =
      preview.type === "url"
        ? preview.target
        : `file:///${`${workspace.path}\\${preview.target}`.replaceAll("\\", "/")}`;
    try {
      await openExternalTarget(target);
    } catch (error) {
      setMessage(`Preview open failed: ${String(error)}`);
    }
  }

  async function handleOpenFileReference(reference: FileReference) {
    if (!workspace) {
      setMessage("Open a workspace before opening file references.");
      return;
    }
    if (!isSafeRelativeFilePath(reference.path)) {
      setActiveFileReference({
        ...reference,
        content: "",
        status: "failed",
        error: "This file reference is outside the active workspace."
      });
      setMessage("File reference blocked because it points outside the workspace.");
      return;
    }

    const normalizedReference = {
      ...reference,
      line: Math.max(1, Math.floor(reference.line)),
      lineEnd: reference.lineEnd ? Math.max(reference.line, Math.floor(reference.lineEnd)) : undefined
    };
    setActiveFileReference({ ...normalizedReference, content: "", status: "loading" });

    try {
      const content = await readWorkspaceFile(normalizedReference.path);
      setActiveFileReference({ ...normalizedReference, content, status: "ready" });
      setMessage(`Opened ${normalizedReference.path}:${normalizedReference.line}`);
    } catch (error) {
      setActiveFileReference({
        ...normalizedReference,
        content: "",
        status: "failed",
        error: String(error)
      });
      setMessage(`File preview failed: ${String(error)}`);
    }
  }

  async function handleCopyText(text: string, label = "Copied output.") {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(label);
    } catch (error) {
      setMessage(`Copy failed: ${String(error)}`);
    }
  }

  if (currentChatLocked) return <div className="app-shell studio-shell hivo-chat-locked-screen" data-theme={studioTheme} data-tone={darkTone} lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
    <section className="hivo-chat-locked-card"><ZoomControl zoom={uiZoom.zoom} step={uiZoom.step} reset={uiZoom.reset} error={uiZoom.error} /><LockKeyhole size={36}/><h2>{t("Protected chat is locked.")}</h2><p>{t("Enter the password once for this Hivo session.")}</p>
      <button className="studio-dialog-primary" type="button" onClick={() => setLockDialog({setup:false, action:"current"})}>{t("Unlock protected chats")}</button>
      <button type="button" className="studio-dialog-secondary" onClick={() => { setLockDialog(null); setActiveFileReference(null); setFileExplorerProject(null); setRenameTarget(null); setTrashConfirm(null); setAttachedFiles([]); setPromptHistoryIndex(null); handleNewChat(); }}>{t("New chat")}</button>
    </section>
    {lockDialog ? <ChatPasswordDialog setup={lockDialog.setup} onSubmit={submitChatPassword} onClose={() => setLockDialog(null)}/> : null}
  </div>;

  return (
    <div className={`app-shell studio-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${railOpen ? "rail-open" : ""} ${showRightPanel ? "activity-open" : ""} ${runtimeSession ? "studio-has-session" : "studio-is-home"} ${showWelcomeBackdrop ? "studio-welcome-backdrop" : "studio-quiet-backdrop"} ${workbenchVisible && runtimeSession ? "studio-has-workbench" : ""}`} data-theme={studioTheme} data-tone={darkTone} lang={language} dir={language === "ar" ? "rtl" : "ltr"} style={{ "--studio-sidebar-width": `${effectiveSidebarWidth}px`, "--studio-chat-share": `${chatShare}%` } as CSSProperties}>
      {showWelcomeBackdrop ? <WingBackdrop /> : null}
      <header className="frame-bar">
        <div className="frame-bar-left">
          <button className="frame-icon-button studio-mobile-sidebar" onClick={() => setSidebarCollapsed((current) => !current)} title={t("Show sidebar")} aria-label={t("Show sidebar")}>
            <PanelLeft size={16} />
          </button>
          {runtimeSession ? <div className="studio-breadcrumb"><FolderOpen size={17} /><span>{workspace?.name ?? pathBasename(runtimeSession.workspacePath)}</span><ChevronRight size={14} /><strong>{sessionTitle}</strong></div> : <strong className="studio-page-title">{t("New chat")}</strong>}
        
          <div className="studio-topbar-model" data-menu>
            <button type="button" className="studio-topbar-model-btn" onClick={() => void toggleTopModelMenu()} aria-expanded={topModelOpen} aria-haspopup="menu" title={t("Choose model")}><Cpu size={15} /><span>{providerConfig?.selectedModel || t("Choose model")}</span><ChevronDown size={13} /></button>
            {topModelOpen ? <div className="studio-topbar-model-menu" role="menu">
              {providerConfig?.isValid ? (availableModels.length ? availableModels.map((model) => <button type="button" role="menuitemradio" aria-checked={model.name === providerConfig.selectedModel} key={model.id} disabled={modelMenuBusy} onClick={() => { setTopModelOpen(false); void selectComposerModel(model.name); }}><span>{model.name}</span>{model.name === providerConfig.selectedModel ? <Check size={14} /> : null}</button>) : <p>{modelMenuBusy ? t("Loading models") : t("No models found.")}</p>) : <p>{t("Configure a provider before choosing a model.")}</p>}
            </div> : null}
          </div>
        </div>

        <button className="frame-bar-center" type="button" onClick={() => setUsageOpen(true)} title={t("Open live usage chart")} aria-label={t("Open live usage chart")}>
          <span className="resource-chip" title={t("CPU usage")}><Cpu size={14} /><b>{resourceSnapshot ? `${Math.round(resourceSnapshot.cpuUsage)}%` : "—"}</b></span>
          <span className="resource-chip" title={t("Memory usage")}><MemoryStick size={14} /><b>{resourceSnapshot ? formatBytesPair(resourceSnapshot.memoryUsed, resourceSnapshot.memoryTotal) : "—"}</b></span>
          <span className="resource-chip" title={t("Disk usage")}><HardDrive size={14} /><b>{resourceSnapshot ? formatBytesPair(resourceSnapshot.diskUsed, resourceSnapshot.diskTotal) : "—"}</b></span>
        </button>

        <div className="frame-bar-right">
          <ZoomControl zoom={uiZoom.zoom} step={uiZoom.step} reset={uiZoom.reset} error={uiZoom.error} />
          {codeFreshness?.status === "stale" && import.meta.env.DEV ? <button
            className={`toolbar-button latest-code-button ${latestCodeButtonState.className}`}
            onClick={handleRestartWithLatestCode}
            disabled={restartingApp}
            title={latestCodeButtonState.title}
          >
            <RefreshCw size={15} className={restartingApp ? "spin-icon" : undefined} />
            <span>{latestCodeButtonState.label}</span>
          </button> : null}
          {runtimeSession?.messages.length ? <button className="toolbar-button studio-share-chat" type="button" onClick={() => void handleShareChat()} title={t("Export this chat as Markdown")}><Share2 size={16} /><span>{t("Share chat")}</span></button> : null}
          <button className="toolbar-button studio-open-workspace" onClick={handlePickWorkspace} type="button" title={t("Open workspace")}>
            <FolderOpen size={17} /><span>{t("Open workspace")}</span>
          </button>
          <div className="studio-language-switcher" role="group" aria-label={t("Language")}>
            <button type="button" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
            <button type="button" aria-pressed={language === "ar"} onClick={() => setLanguage("ar")}>عربي</button>
          </div>
          <button className="studio-theme-toggle" onClick={() => { const next = studioTheme === "light" ? "dark" : darkTone === "bee" ? "light" : "bee"; setStudioTheme(next === "bee" ? "dark" : next); savePrefs({ ...getPrefs(), themePref: next }); }} title={studioTheme === "light" ? "Switch to dark mode" : darkTone === "bee" ? "Switch to light mode" : "Switch to bee dark mode"} aria-label={studioTheme === "light" ? "Switch to dark mode" : darkTone === "bee" ? "Switch to light mode" : "Switch to bee dark mode"} type="button">
            {studioTheme === "light" ? <Moon size={17} /> : darkTone === "bee" ? <Sun size={17} /> : <Hexagon size={17} />}
          </button>
        </div>
      </header>

      <div className="shell-layout" style={shellLayoutStyle}>
        <aside className="project-sidebar">
          <nav className="studio-icon-rail" aria-label={t("Workspace navigation")}>
            <button className="rail-brand rail-brand-button" type="button" onClick={handleNewChat} title={t("New chat")} aria-label={t("New chat")}><BeeImage size={34} /></button>
            <button className={`rail-button ${sidebarCollapsed ? "" : "is-active"}`} type="button" onClick={() => { closeOverlayScreens(); setSidebarCollapsed(false); }} title={t("Chats")} aria-label={t("Chats")}><MessageSquare size={19} /></button>
            <button className="rail-button" type="button" onClick={showProjectsList} title={t("Projects")} aria-label={t("Projects")}><Folders size={19} /></button>
            <button className="rail-button" type="button" onClick={() => workspace ? void handleOpenProjectExplorer({ path: workspace.path, name: workspace.name }) : undefined} disabled={!workspace} title={t("Explore workspace files")} aria-label={t("Explore workspace files")}><FolderTree size={19} /></button>
            <button className="rail-button" type="button" onClick={() => { closeOverlayScreens(); setHistoryOpen(true); }} title={t("Chat history")} aria-label={t("Chat history")}><History size={19} /></button>
            <button className={`rail-button ${overviewOpen ? "is-active" : ""}`} type="button" onClick={() => { const was = overviewOpen; closeOverlayScreens(); setOverviewOpen(!was); }} title={t("Overview")} aria-label={t("Overview")}><LayoutDashboard size={19} /></button>
            <button className={`rail-button ${filesOpen ? "is-active" : ""}`} type="button" onClick={() => { const was = filesOpen; closeOverlayScreens(); setFilesOpen(!was); }} title={t("Files")} aria-label={t("Files")}><FileStack size={19} /></button>
            <button className="rail-button" type="button" onClick={() => { closeOverlayScreens(); setStudioNotice("trash"); }} title={t("Chat Trash (not file recovery)")} aria-label={t("Chat Trash (not file recovery)")}><SemanticIcon name="trash" size={21} variant="plain" /></button>
            <button className="rail-button" type="button" onClick={() => { closeOverlayScreens(); setStudioNotice("skills"); }} title={t("Skills integration")} aria-label={t("Skills integration")}><SemanticIcon name="skills" size={21} variant="plain" /></button>
            <div className="rail-spacer" />
            <button className="rail-button rail-profile" type="button" onClick={() => { closeOverlayScreens(); setProfileOpen(true); }} title={t("Profile & activity")} aria-label={t("Profile & activity")}><UserRound size={19} /></button>
            <button className="rail-button" type="button" onClick={() => { closeOverlayScreens(); setSettingsOpen(true); }} title={t("Settings")} aria-label={t("Settings")}><SemanticIcon name="settings" size={21} variant="plain" /></button>
            <button data-archive-popover className={`rail-button ${archiveOpen ? "is-active" : ""}`} type="button" onClick={() => { const was = archiveOpen; closeOverlayScreens(); setArchiveOpen(!was); }} title={t("Archived chats and projects")} aria-label={t("Archived chats and projects")}>
              <Archive size={19} />
              {archivedSessions.length + archivedProjectPaths.length ? <small className="rail-badge">{archivedSessions.length + archivedProjectPaths.length}</small> : null}
            </button>
          </nav>
          <div className="sidebar-panel">
          {overviewOpen ? <div className="studio-subnav-cover"><OverviewSubnav onJump={(id) => document.getElementById(`studio-ov-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })} /></div> : null}
          <div className="sidebar-top">
            <div className="studio-sidebar-brand"><BeeImage size={40} /><strong>Hivo <span>Studio</span></strong><span className="snav-brand-actions"><button className={`frame-icon-button snav-rail-more ${railOpen ? "is-on" : ""}`} type="button" onClick={() => setRailOpen((current) => !current)} title={railOpen ? t("Hide tools rail") : t("Show tools rail")} aria-label={railOpen ? t("Hide tools rail") : t("Show tools rail")} aria-pressed={railOpen}><MoreHorizontal size={17} /></button><button className="frame-icon-button snav-rail-toggle" type="button" onClick={() => setSidebarCollapsed(true)} title={t("Hide sidebar")} aria-label={t("Hide sidebar")}><PanelLeftClose size={17} /></button></span></div>
            <nav className="snav" aria-label={t("Workspace navigation")}>
              <button className="snav-row" type="button" onClick={handleNewChat} title={t("Start a new chat")}><Plus size={17} strokeWidth={1.8} /><span>{t("New chat")}</span></button>
            </nav>
            <SidebarPinned chats={visibleRecentSessions.filter((entry) => pinnedSessionIdSet.has(entry.id)).map((entry) => ({ id: entry.id, title: displayChatTitle(entry), workspaceName: entry.workspaceName, ...(entry.id === runtimeSession?.id ? { model: providerConfig?.selectedModel || undefined, messageCount: runtimeSession.messages.length } : {}) }))} activeId={runtimeSession?.id} onOpen={(id) => { const entry = visibleRecentSessions.find((item) => item.id === id); if (!entry) return; if (id === runtimeSession?.id) setActivityOpen(true); else void handleRestoreRecentSession(entry); }} />
          </div>

          <section className="sidebar-section">
            <div className="workspace-open-row">
              <input
                ref={workspaceInputRef}
                value={workspacePath}
                onChange={(event) => setWorkspacePath(event.target.value)}
                placeholder={t("Workspace path")}
                aria-label={t("Workspace path")}
                onKeyDown={(event) => { if (event.key === "Enter") void handleOpenWorkspace(); }}
              />
              <button className="frame-icon-button" onClick={handlePickWorkspace} title="Pick workspace folder">
                <FolderOpen size={16} />
              </button>
            </div>
            {sidebarProjects.length ? (
              <BranchedMenu
                className="bm-side bm-projects"
                indent={24}
                items={[{
                  label: t("Projects"),
                  headAction: (
                    <button className="frame-icon-button" onClick={handlePickWorkspace} title={t("Open project folder")} type="button">
                      <Plus size={15} />
                    </button>
                  ),
                  children: sidebarProjects.filter((project) => !studioSearch.trim() || `${projectAliases[normalizeWorkspacePath(project.path)] ?? project.name} ${project.sessions.map((entry) => displayChatTitle(entry)).join(" ")}`.toLowerCase().includes(studioSearch.trim().toLowerCase())).flatMap((project) => {
                    const normalizedPath = normalizeWorkspacePath(project.path);
                    const projectRow = [{ value: `project:${normalizedPath}`, label: projectAliases[normalizedPath] ?? project.name, data: project as (typeof sidebarProjects)[number] | (typeof visibleRecentSessions)[number] }];
                    if (collapsedProjectPaths.includes(normalizedPath)) return projectRow;
                    return [...projectRow, ...project.sessions.map((entry) => ({ value: `chat:${entry.id}`, label: displayChatTitle(entry), data: entry as (typeof sidebarProjects)[number] | (typeof visibleRecentSessions)[number] }))];
                  })
                }]}
                defaultOpen={sidebarSectionFolds.projects ? [] : [0]}
                onToggle={(_index, open) => setSidebarFold("projects", !open)}
                active={activeSidebarProjectPath ? `project:${activeSidebarProjectPath}` : ""}
                color="var(--studio-sidebar-text)"
                accentColor="var(--studio-amber)"
                lineColor="var(--studio-sidebar-muted)"
                fontSize={14}
                rowHeight={36}
                renderChild={(item) => {
                  const payload = item.data as (typeof sidebarProjects)[number] | (typeof visibleRecentSessions)[number];
                  if (!("sessions" in payload)) {
                    const entry = payload;
                    const isActiveSession = entry.id === runtimeSession?.id;
                    return (
                      <div className={`sub-chat-row ${isActiveSession ? "active-session-item" : ""}`}>
                        <button
                          className="sub-chat-main"
                          onClick={() => isActiveSession ? setActivityOpen(true) : void handleRestoreRecentSession(entry)}
                          type="button"
                        >
                          {isProtected(entry.id) ? <LockKeyhole size={15}/> : chatIconName(entry) ? <SemanticIcon name={chatIconName(entry)!} size={16} variant="plain" kind="chat" /> : <MessageCircle size={14} className="chat-bubble-icon" />}
                          <span className="sub-chat-title">{displayChatTitle(entry)}</span>
                          <SessionSignal status={isActiveSession ? runtimeSession!.status : entry.status} />
                        </button>
                        {renderChatMenu(entry, "projects")}
                      </div>
                    );
                  }
                  const project = payload;
                  const normalizedProjectPath = normalizeWorkspacePath(project.path);
                  return (
                    <section
                      className={`project-group ${project.isActive ? "active-project-group" : ""}`}
                    >
                      <div className="project-group-header" title={project.path}>
                        <button
                          className="frame-icon-button project-chat-toggle"
                          onClick={() => toggleProjectChatsCollapsed(normalizedProjectPath)}
                          title={t(collapsedProjectPaths.includes(normalizedProjectPath) ? "Expand project chats" : "Collapse project chats")}
                          aria-label={t(collapsedProjectPaths.includes(normalizedProjectPath) ? "Expand project chats" : "Collapse project chats")}
                          type="button"
                        >
                          {collapsedProjectPaths.includes(normalizedProjectPath) ? (language === "ar" ? <ChevronLeft size={14} /> : <ChevronRight size={14} />) : <ChevronDown size={14} />}
                        </button>
                        <button
                          className="project-group-main"
                          onClick={() => void handleOpenProject(project)}
                          type="button"
                        >
                          <div className="project-group-title">
                            <FolderOpen size={14} className="project-folder-icon" />
                            <strong>{projectAliases[normalizedProjectPath] ?? project.name}</strong>
                            {pinnedProjectPaths.includes(normalizedProjectPath) ? <Pin size={12} aria-label="Pinned project" /> : null}
                          </div>
                          {projectIconOverrides[normalizedProjectPath] ? <SemanticIcon name={projectIconOverrides[normalizedProjectPath]} size={16} variant="plain" /> : null}
                          <span className="project-count">{project.sessions.length}</span>
                        </button>
                        {project.sessions.some((entry) => entry.status === "needs_approval") ? <SessionSignal status="needs_approval" /> : project.sessions.some((entry) => entry.status === "running") ? <LoaderCircle size={13} className="spin-icon studio-project-running" aria-label="Project running" /> : null}
                        <div className="project-group-actions">
                          <button
                            className="frame-icon-button"
                            onClick={() => void handleOpenProjectExplorer({ path: project.path, name: project.name })}
                            title={`${t("Explore files in")} ${project.name}`}
                            type="button"
                          >
                            <FolderTree size={14} />
                          </button>
                          <button
                            className="frame-icon-button project-new-chat"
                            onClick={() => void handleNewChatForProject(project.path)}
                            title={`${t("New chat in this project")} · ${project.name}`}
                            type="button"
                          >
                            <MessageSquarePlus size={14} />
                          </button>
                        </div>
                        <div className="sidebar-overflow-holder" data-sidebar-overflow>
                          <button className="frame-icon-button" type="button" title={t("Project options")} aria-label={`${t("Project options")}: ${project.name}`} aria-expanded={openSidebarMenu === `project:${normalizedProjectPath}`} onClick={() => setOpenSidebarMenu(openSidebarMenu === `project:${normalizedProjectPath}` ? null : `project:${normalizedProjectPath}`)}><MoreHorizontal size={18}/></button>
                          {openSidebarMenu === `project:${normalizedProjectPath}` ? <SidebarMenu>
                            <button role="menuitem" type="button" onClick={() => openRename("project", normalizedProjectPath, projectAliases[normalizedProjectPath] ?? project.name)}><Pencil size={14}/>{t("Rename project")}</button>
                            <button role="menuitem" type="button" onClick={() => { setIconTarget({kind:"project",id:normalizedProjectPath,label:projectAliases[normalizedProjectPath] ?? project.name}); setOpenSidebarMenu(null); }}><Shapes size={14}/>{t("Choose project icon")}</button>
                            <button role="menuitem" type="button" onClick={() => togglePinnedProject(normalizedProjectPath)}>{pinnedProjectPaths.includes(normalizedProjectPath) ? <PinOff size={14}/> : <Pin size={14}/>}{t(pinnedProjectPaths.includes(normalizedProjectPath) ? "Unpin project" : "Pin project")}</button>
                            <button role="menuitem" type="button" onClick={() => archiveProject(normalizedProjectPath)}><Archive size={14}/>{t("Archive project")}</button>
                            <button role="menuitem" type="button" onClick={() => { setOpenSidebarMenu(null); void handleOpenProjectExplorer({path:project.path,name:project.name}); }}><FolderOpen size={14}/>{t("Open project files")}</button>
                            <button role="menuitem" type="button" onClick={() => hideProjectFromSidebar(normalizedProjectPath)}><EyeOff size={14}/>{t("Remove from sidebar")}</button>
                          </SidebarMenu> : null}
                        </div>
                      </div>

                    </section>
                  );
                }}
              />
            ) : (
              <div className="studio-projects-empty"><div className="studio-projects-empty-head"><span>{t("Projects")}</span><button className="frame-icon-button" onClick={handlePickWorkspace} title={t("Open project folder")} aria-label={t("Open project folder")} type="button"><Plus size={15} /></button></div><p>{t("No projects yet. Use + to open a folder.")}</p></div>
            )}
            
            <BranchedMenu
              className="bm-side bm-chats"
              indent={24}
              items={[{
                label: t("Chats"),
                headAction: (
                  <button className="frame-icon-button" onClick={handleNewChat} title={t("Start a new chat")} type="button">
                    <Plus size={15} />
                  </button>
                ),
                children: sidebarFlatChats.map((entry) => ({ value: entry.id, label: displayChatTitle(entry), data: entry }))
              }]}
              defaultOpen={sidebarSectionFolds.chats ? [] : [0]}
              onToggle={(_index, open) => setSidebarFold("chats", !open)}
              active={runtimeSession?.id ?? ""}
              color="var(--studio-sidebar-text)"
              accentColor="var(--studio-amber)"
              lineColor="var(--studio-sidebar-muted)"
              fontSize={14}
              rowHeight={36}
              emptyNote={t("No chats yet.")}
              renderChild={(item) => {
                const entry = item.data as (typeof visibleRecentSessions)[number];
                const isActiveSession = entry.id === runtimeSession?.id;
                const isPinnedSession = pinnedSessionIdSet.has(entry.id);
                return (
                  <SwipeRow
                    key={`swipe:${entry.id}:${swipeResetIds[entry.id] ?? 0}`}
                    height={36}
                    radius={8}
                    actionWidth={64}
                    direction={language === "ar" ? "right" : "left"}
                    actions={[{ id: "trash", label: t("Trash") }, { id: "archive", label: t("Archive"), dismiss: true }]}
                    onCommit={(action: any) => { if (action.id === "trash") { bumpSwipeReset(entry.id); requestMoveChatToTrash(entry); } else handleArchiveSession(entry); }}
                  >
                  <div
                    className={[
                      "project-session-item",
                      isActiveSession ? "active-session-item" : "",
                      isPinnedSession ? "pinned-session-item" : ""
                    ].filter(Boolean).join(" ")}
                  >
                    <button
                      className="project-session-main"
                      onClick={() =>
                        isActiveSession
                          ? setActivityOpen(true)
                          : void handleRestoreRecentSession(entry)
                      }
                      title={
                        isActiveSession
                          ? `Open current session in ${entry.workspacePath}`
                          : getPersistedSessionToken(sessionTokens, entry.id)
                            ? `Reopen chat in ${entry.workspacePath}`
                            : `Open saved chat history from ${entry.workspacePath}`
                      }
                      type="button"
                    >
                      {isProtected(entry.id) ? <LockKeyhole size={15}/> : chatIconName(entry) ? <SemanticIcon name={chatIconName(entry)!} size={18} variant="plain" kind="chat" /> : <MessageCircle size={14} className="chat-bubble-icon" />}
                      <span className="project-session-title-wrap">
                        <span className="project-session-title">{displayChatTitle(entry)}</span>
                        <small className="project-session-workspace">{projectAliases[normalizeWorkspacePath(entry.workspacePath)] ?? (entry.workspaceName || pathBasename(entry.workspacePath))}</small>
                      </span>
                      <SessionSignal status={isActiveSession ? runtimeSession!.status : entry.status} />
                    </button>
                    {renderChatMenu(entry)}
                    <small className="project-session-age">{formatRelativeDate(entry.updatedAt)}</small>
                  </div>
                  </SwipeRow>
                );
              }}
            />
          </section>

          <div className="sidebar-bottom">
            <div className="snav-account">
              <button className="snav-account-main" type="button" onClick={() => { closeOverlayScreens(); setProfileOpen(true); }} title={t("Profile & activity")}><span className="snav-avatar"><UserRound size={15} strokeWidth={2} /></span><span className="snav-account-name">{t("Profile & activity")}</span></button>
              <button className="snav-account-gear" type="button" onClick={() => { closeOverlayScreens(); setSettingsOpen(true); }} title={t("Settings")} aria-label={t("Settings")}><Settings size={17} strokeWidth={1.8} /></button>
            </div>
          </div>
          </div>
        </aside>
      {archiveOpen ? createPortal(
              <div className="archive-panel" data-archive-popover>
                {archivedProjectPaths.length ? archivedProjectPaths.map((path) => (
                  <div className="archive-session-row" key={`project:${path}`}>
                    <button className="archive-session-main" type="button" onClick={() => { setArchivedProjectPaths((current) => current.filter((item) => item !== path)); setArchiveOpen(false); }}>
                      <span>Project: {projectAliases[path] ?? recentWorkspaces.find((entry) => entry.path === path)?.name ?? pathBasename(path)}</span>
                      <small>{t("Restore to sidebar (files unchanged)")}</small>
                    </button>
                    <button className="frame-icon-button archive-restore-button" type="button" onClick={() => setArchivedProjectPaths((current) => current.filter((item) => item !== path))} title={t("Restore project")}><RotateCcw size={13}/></button>
                  </div>
                )) : null}
                {archivedSessions.length ? (
                  archivedSessions.map((entry) => (
                    <div className="archive-session-row" key={entry.id}>
                      <button
                        className="archive-session-main"
                        onClick={() => void handleRestoreArchivedSession(entry)}
                        title={t("Restore and open archived chat")}
                        type="button"
                      >
                        <span>{displayChatTitle(entry)}</span>
                        <small>{entry.workspaceName} · {formatRelativeDate(entry.updatedAt)}</small>
                      </button>
                      <button
                        className="frame-icon-button archive-restore-button"
                        onClick={() => void handleRestoreArchivedSession(entry)}
                        title={t("Restore chat")}
                        type="button"
                      >
                        <RotateCcw size={13} />
                      </button>
                    </div>
                  ))
                ) : (
                  archivedProjectPaths.length ? null : <div className="sidebar-empty archive-empty">{t("No archived chats or projects.")}</div>
                )}
              </div>
      , document.body) : null}

        <button
          className="sidebar-resizer"
          onPointerDown={handleSidebarResizeStart}
          type="button"
          aria-label="Resize sidebar"
          title="Drag to resize sidebar"
          tabIndex={sidebarCollapsed ? -1 : 0}
        />

        <main className="workspace-canvas">
          {showWelcomeBackdrop ? <HexGlow size={30} /> : null}
          {overviewOpen ? <StudioOverview onBack={() => setOverviewOpen(false)} usageSamples={usageHistory} gpu={gpuInfo} /> : null}
          {filesOpen ? <StudioFiles produced={producedFiles?.filter(group => !isChatLocked(group.sessionId)) ?? null} sent={sentFiles.filter(file => !isChatLocked(file.sessionId))} chatTitleFor={(id) => { const e = recentSessions.find((item) => item.id === id); return e ? displayChatTitle(e) : undefined; }} diskUsed={resourceSnapshot?.diskUsed} diskTotal={resourceSnapshot?.diskTotal} diskMount={resourceSnapshot?.diskMount} onOpenFile={(path) => { setFilesOpen(false); void handleOpenFileReference({ path, line: 1 }); }} onBack={() => setFilesOpen(false)} /> : null}
          {projectPage ? (() => {
            const pg = sidebarProjects.find((project) => normalizeWorkspacePath(project.path) === projectPage);
            if (!pg) return null;
            const pgName = projectAliases[projectPage] ?? pg.name;
            return (
              <section className="project-page" aria-label={pgName}>
                <div className="project-page-head">
                  <button className="project-page-back" type="button" onClick={() => setProjectPage(null)}>{language === "ar" ? <ArrowLeft size={14} style={{ transform: "scaleX(-1)" }} /> : <ArrowLeft size={14} />}{t("Back")}</button>
                  <span className="project-page-icon"><FolderOpen size={20} /></span>
                  <div className="project-page-title"><strong>{pgName}</strong><small>{t("Project")}</small></div>
                  <button className="project-page-new" type="button" onClick={() => { setProjectPage(null); void handleNewChatForProject(pg.path); }}><Plus size={16} strokeWidth={1.8} />{t("New chat")}</button>
                </div>
                <div className="project-stats">
                  <div className="project-stat"><span className="project-stat-ico"><MessageCircle size={16} strokeWidth={1.8} /></span><small>{t("Chats")}</small><strong>{pg.sessions.length}</strong></div>
                  <div className="project-stat"><span className="project-stat-ico"><FileText size={16} strokeWidth={1.8} /></span><small>{t("Files produced")}</small><strong>{projectFileCount === null ? "\u2014" : projectFileCount}</strong></div>
                  <div className="project-stat"><span className="project-stat-ico"><Clock size={16} strokeWidth={1.8} /></span><small>{t("Hours in project")}</small><strong>{formatProjectHours(activityData, pg.name, projectAliases[projectPage])}</strong></div>
                </div>
                <div className="project-card">
                  <div className="project-card-head"><strong>{t("Chats")}</strong><small>{pg.sessions.length}</small></div>
                  {pg.sessions.length === 0 ? <p className="project-page-empty">{t("No chats yet for this project.")}</p> : <StudioAnimatedList
                    items={pg.sessions.map((entry) => ({ id: entry.id, label: displayChatTitle(entry), content: <div className="project-page-row">
                      <span className="project-row-ico"><MessageCircle size={16} strokeWidth={1.8} /></span><span className="project-row-title">{displayChatTitle(entry)}</span><small>{formatRelativeDate(entry.updatedAt)}</small><ChevronRight size={14} strokeWidth={1.8} className="project-row-chev" />
                    </div> }))}
                    onItemSelect={(_item, index) => void handleRestoreRecentSession(pg.sessions[index])}
                  />}
                </div>
                <div className="project-page-foot">
                  <HoldButton size="sm" holdTime={1500} onHold={() => { setProjectPage(null); hideProjectFromSidebar(projectPage); }}>{t("Hold to remove project")}</HoldButton>
                  <small>{t("Only removes it from Hivo. Your folder and files stay untouched.")}</small>
                </div>
              </section>
            );
          })() : null}
          {runtimeSession ? <div className="canvas-toolbar">
            <div className="toolbar-group"><span className="studio-session-caption"><span className={`studio-status-dot is-${runtimeSession.status}`} />{sessionSummary}</span></div>
            <div className="toolbar-group">
              <button className="toolbar-button" onClick={showStudioWorkbench} type="button"><Code2 size={15} /><span>{t("Workspace")}</span></button>
              <button className="frame-icon-button" onClick={() => setActivityOpen((current) => !current)} title={t("Activity, approvals and details")} aria-label={t("Activity, approvals and details")} type="button"><Bot size={16} /></button>
              <button className="frame-icon-button" onClick={() => workspace ? void handleOpenProjectExplorer({ path: workspace.path, name: workspace.name }) : undefined} title={t("Explore workspace files")} aria-label={t("Explore workspace files")} disabled={!workspace} type="button"><FolderTree size={16} /></button>
            </div>
          </div> : null}
          <div ref={studioLayoutRef} className={`studio-session-layout ${runtimeSession ? "is-active" : "is-home"} ${workbenchVisible && runtimeSession ? "has-workbench" : ""} ${workbenchExpanded ? "workbench-expanded" : ""}`}>
          <section className={`hero-panel ${hasSessionView ? "session-active" : ""}`}>
            <div className={`hero-copy ${!runtimeSession ? "studio-welcome" : ""}`}>
              {!runtimeSession ? (
                <>
                  <div className="studio-welcome-orbit">{hivoPetVisible && !overviewOpen && !filesOpen && !projectPage ? <HivoPet hero busy={agentBusy} draft={prompt} /> : null}</div>
                  <h1>{t("Hi, I’m Hivo")}<span>.</span></h1>
                </>
              ) : null}
            </div>

            {runtimeSession ? (
              <div className="studio-conversation">
              <ThreadFeed
                hivoPetVisible={hivoPetVisible}
                session={runtimeSession}
                connectionState={liveConnectionState}
                sseState={sseConnectionState}
                canReconnect={Boolean(runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token)}
                activeRuntimeCommand={activeRuntimeCommand}
                agentBusy={agentBusy}
                onOpenActivity={() => setActivityOpen(true)}
                onOpenDiff={() => showWorkbenchView("code")}
                onOpenFileInPanel={(path) => showWorkbenchView("code", path)}
                onQuickReply={submitPrompt}
                onOpenPreview={() => showWorkbenchView("preview")}
                onRunPendingCommands={() => void handleRunPendingCommands()}
                onOpenFileReference={handleOpenFileReference}
                activeWorkspacePath={workspace?.path}
                rtlTextMode={rtlTextMode}
              />
              </div>
            ) : null}

            <div className={`composer-shell ${rtlTextMode ? "rtl-text-mode" : ""}`} style={{ "--composer-scale": String(composerScale) } as CSSProperties}>
              <div className={`composer-input-frame ${agentBusy ? "is-thinking" : ""}`}>
                <textarea
                  ref={promptTextareaRef}
                  value={prompt}
                  onChange={(event) => {
                    setPrompt(event.target.value);
                    if (promptHistoryIndex !== null) {
                      setPromptHistoryIndex(null);
                    }
                    if (isPreSessionErrorMessage(message)) {
                      setMessage("");
                    }
                  }}
                  onKeyDown={handlePromptKeyDown}
                  placeholder={t(runtimeSession ? "Add a note or steer this task…" : "Describe what you want to build, change, or explore…")}
                  aria-label={t("Message Hivo")}
                  rows={1}
                  dir={rtlTextMode ? "rtl" : "auto"}
                />
                <input ref={attachmentInputRef} type="file" multiple accept=".txt,.md,.markdown,.csv,.json,.jsonl,.py,.js,.jsx,.ts,.tsx,.html,.css,.scss,.xml,.yaml,.yml,.toml,.rs,.sh,.bat,.ps1,.sql,.r,.java,.go,.cpp,.c,.h,.hpp" style={{display:"none"}} onChange={(event) => { handleAttachFiles(event.target.files); event.currentTarget.value = ""; }} />
                {attachedFiles.length ? <div className="composer-attachments">{attachedFiles.map((file,index) => <span key={`${file.name}-${index}`} title={file.name}><Paperclip size={13}/>{file.name}<button type="button" title={`Remove ${file.name}`} onClick={() => setAttachedFiles((current) => current.filter((_,i) => i !== index))}><X size={13}/></button></span>)}</div> : null}
                <div className="composer-input-actions">
                  <div className="composer-input-left">
                    <div className="composer-menu-anchor" data-composer-popover>
                      <button className="composer-chip studio-attach" onClick={() => { setAttachMenuOpen(!attachMenuOpen); setModelMenuOpen(false); }} title={t("Attach a file or open a project")} aria-label={t("Add to chat")} aria-expanded={attachMenuOpen} type="button"><Plus size={19}/></button>
                      {attachMenuOpen ? <div className="composer-popover" role="menu">
                        <button type="button" role="menuitem" onClick={() => { attachmentInputRef.current?.click(); setAttachMenuOpen(false); }}><Paperclip size={16}/>{t("Attach text/code files")}</button>
                        <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); void handlePickWorkspace(); }}><FolderOpen size={16}/>{t("Open project folder")}</button>
                        {workspace ? <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); void handleNewChatForProject(workspace.path); }}><Plus size={16}/>{t("New chat in this project")}</button> : null}
                        <button type="button" role="menuitem" onClick={() => { setAttachMenuOpen(false); setActivityOpen(true); }}><GitBranch size={16}/>{t("Details")}</button>
                        <button type="button" role="menuitemcheckbox" aria-checked={thinkFirst} onClick={() => setThinkFirst((current) => !current)}>{thinkFirst ? <ToggleRight size={16}/> : <ToggleLeft size={16}/>}{t("Plan mode")}</button>
                        <p>{t("PDF and image analysis requires a compatible reader/model and is not enabled here.")}</p>
                      </div> : null}
                    </div>
                    <div className="composer-menu-anchor" data-composer-popover>
                      <button className="composer-chip studio-model-chip" onClick={() => void toggleModelMenu()} title={t("Choose model")} aria-expanded={modelMenuOpen} type="button"><SemanticIcon name="model" size={20} variant="plain" /><span>{providerConfig?.selectedModel || t("Choose model")}</span><ChevronDown size={12} /></button>
                      {modelMenuOpen ? <div className="composer-popover composer-model-popover" role="menu">
                        <strong>{t("Choose model")}</strong>
                        {modelMenuBusy ? <p>{t("Checking installed models...")}</p> : null}
                        {providerConfig?.isValid ? availableModels.map((model) => <button type="button" role="menuitemradio" aria-checked={model.name === providerConfig.selectedModel} key={model.id} onClick={() => void selectComposerModel(model.name)} disabled={modelMenuBusy}><span>{model.name}</span>{model.name === providerConfig.selectedModel ? <Check size={14}/> : null}</button>) : <p>{t("Configure a provider before choosing a model.")}</p>}
                        {!modelMenuBusy && providerConfig?.isValid && availableModels.length === 0 && !modelMenuError ? <p>{t("No installed models were returned.")}</p> : null}
                        {modelMenuError ? <p className="composer-menu-error">{modelMenuError}</p> : null}
                        <button type="button" onClick={() => { setModelMenuOpen(false); setSettingsOpen(true); }}><Settings size={15}/>{t("Advanced model settings")}</button>
                        <p>{t("Automatic task-based routing requires a verified router; no fake Auto mode is shown.")}</p>
                      </div> : null}
                    </div>
                    <div className="access-menu-shell" ref={accessMenuShellRef} data-access-menu>
                      <button
                        className={`composer-chip composer-options-chip ${accessProfile === "full_access" ? "danger-access-chip" : ""}`}
                        onClick={() => setAccessMenuOpen((current) => !current)}
                        type="button"
                        title={t("Permissions and text direction")}
                        aria-label={t("Permissions and text direction")}
                        aria-expanded={accessMenuOpen}
                      >
                        <SlidersHorizontal size={16} />
                        {accessProfile === "full_access" ? <i className="composer-options-dot" aria-hidden="true" /> : null}
                      </button>
                      {accessMenuOpen ? (
                        <div className="access-menu">
                          <span className="access-menu-label">{t("Permissions")}: {t(accessProfileLabel(accessProfile))}</span>
                          {accessOptions.map((option) => (
                            <button
                              key={option.value}
                              className={`access-option ${isAccessOptionSelected(accessProfile, option.value) ? "selected" : ""}`}
                              onClick={() => handleSelectAccessProfile(option)}
                              type="button"
                            >
                              <strong>{t(option.label)}</strong>
                            </button>
                          ))}
                          <button className={`access-option ${rtlTextMode ? "selected" : ""}`} type="button" role="menuitemcheckbox" aria-checked={rtlTextMode} title={t("Toggle RTL for Arabic text in the composer and chat messages")} onClick={() => setRtlTextMode((current) => !current)}><strong>{t("Right-to-left text")}</strong></button>
                        </div>
                      ) : null}
                    </div>
                    {thinkFirst ? <button className="composer-chip active-toggle" type="button" onClick={() => setThinkFirst(false)} title={t("Turn off plan mode")}><ToggleRight size={15} /><span>{t("Plan mode")}</span></button> : null}
                  </div>

                  <div className="composer-input-right">
                    {agentBusy && prompt.trim() ? (
                      <button className="composer-chip" onClick={() => enqueuePrompt("steer")} type="button">
                        <Workflow size={14} />
                        <span>{t("Steer")}</span>
                      </button>
                    ) : null}
                    <button
                      className={`send-button ${hasPromptDraft ? "has-draft" : ""} ${agentBusy ? "is-busy" : ""} ${agentBusy && !hasPromptDraft ? "is-stop" : ""}`}
                      disabled={sendButtonDisabled}
                      onClick={agentBusy && !hasPromptDraft ? handleStopRun : handleRunAgent}
                      aria-label={agentBusy && !hasPromptDraft ? t("Stop the current run (Esc)") : undefined}
                      title={t(agentBusy && !hasPromptDraft ? "Stop the current run (Esc)" : agentBusy ? "Working on your request" : hasPromptDraft ? "Send message" : "Write a message first")}
                      type="button"
                    >
                      {agentBusy && !hasPromptDraft ? <Square size={16} fill="currentColor" /> : <ArrowUp size={23} />}
                    </button>
                  </div>
                </div>
              </div>

              {planModeSuggestionVisible ? (
                <div className="plan-mode-suggestion-row">
                  <button
                    className="plan-mode-suggestion"
                    onClick={() => {
                      setThinkFirst(true);
                      setMessage("Plan mode enabled. I will read first, ask only when needed, and stop before any edits.");
                    }}
                    type="button"
                  >
                    <Workflow size={14} />
                    <span>{t("Use plan mode")}</span>
                  </button>
                </div>
              ) : null}

              {accessProfile === "full_access" && showFullAccessBanner ? (
                <div className="full-access-banner">
                  <div>
                    <strong>{t("Full Access is on")}</strong>
                    <span>{t("Validated file changes apply automatically, and requested setup/dev/test/network/background commands can run without another prompt.")}</span>
                  </div>
                  <button className="frame-icon-button" onClick={() => setShowFullAccessBanner(false)} title={t("Dismiss full access notice")}>
                    <X size={14} />
                  </button>
                </div>
              ) : null}

              {preSessionErrorMessage ? (
                <div
                  className="full-access-banner pre-session-error-banner"
                  style={{
                    borderColor: "rgba(239, 68, 68, 0.35)",
                    background: "rgba(239, 68, 68, 0.08)"
                  }}
                >
                  <div style={{ display: "grid", gap: "4px" }}>
                    <strong style={{ color: "#fca5a5" }}>{t("Unable to start session")}</strong>
                    <span style={{ color: "#fecaca" }}>{preSessionErrorMessage}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {!providerConfig?.isValid ? (
                      <button
                        className="composer-chip"
                        onClick={() => setSettingsOpen(true)}
                        type="button"
                        style={{ height: "26px", fontSize: "12px", padding: "0 8px" }}
                      >
                        {t("Settings")}
                      </button>
                    ) : null}
                    <button
                      className="frame-icon-button"
                      onClick={() => setMessage("")}
                      title={t("Dismiss error notice")}
                      type="button"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ) : null}

              {agentBusy || queuedPrompts.length ? (
                <div className="queue-strip">
                  {agentBusy ? <span className="queue-pill">{t("Working now")}</span> : null}
                  {queuedPrompts.length ? (
                    <span className="queue-pill">
                      {queuedPrompts.length} {t("queued")}
                      {queuedPrompts[0] ? ` | ${queuedPrompts[0].mode === "steer" ? "steer next" : "next in queue"}` : ""}
                    </span>
                  ) : null}
                  {queuedPrompts[0] ? <span className="queue-preview">{summarizeLatestQueueEntry(queuedPrompts[0])}</span> : null}
                </div>
              ) : null}
            </div>

            {!runtimeSession && homeRecents.length ? (
              <div className="home-recents" aria-label={t("Recent")}>
                <span className="home-recents-label">{t("Recent")}</span>
                {homeRecents.map((entry) => <button key={entry.id} type="button" className="home-recent-row" onClick={() => void handleRestoreRecentSession(entry)}><span className="hr-title">{displayChatTitle(entry)}</span><span className="hr-meta">{entry.workspaceName} · {formatRelativeDate(entry.updatedAt)}</span></button>)}
              </div>
            ) : null}
            {!runtimeSession && !homeRecents.length ? (
              <div className="starter-list studio-suggestions">
                {[
                  { name: "feature", label: t("Build a feature"), prompt: "Help me build a new feature in this project. First inspect the project and ask me what the feature should do." },
                  { name: "improve-ui", label: t("Improve UI"), prompt: "Review this project's interface and help me improve its layout, usability and visual design." },
                  { name: "test", label: t("Test project"), prompt: "Inspect the project and run the appropriate available tests. Report actual passes, failures and anything untested." },
                  { name: "analyze", label: t("Analyze"), prompt: "Explain this project's structure and identify important improvement opportunities, grounded in its actual code." }
                ].map((starter) => <button key={starter.name} className="starter-row" type="button" onClick={() => { setPrompt(starter.prompt); promptTextareaRef.current?.focus(); if (isPreSessionErrorMessage(message)) setMessage(""); }}><SemanticIcon name={starter.name} size={27} variant="plain" /><span>{starter.label}</span></button>)}
              </div>
            ) : null}
          </section>
          {runtimeSession && workbenchVisible ? <>
            <button className="studio-workbench-resizer" onPointerDown={handleWorkbenchResize} onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); setChatShare((share) => Math.max(28, Math.min(57, share + (event.key === "ArrowLeft" ? -2 : 2)))); } }} type="button" aria-label="Resize conversation and workspace" title="Drag to resize · Arrow keys adjust width"><span /></button>
            <StudioWorkbench
              session={runtimeSession}
              workspacePath={workspace?.path ?? runtimeSession.workspacePath}
              readFile={readStudioFile}
              onOpenExternalPreview={() => void handleOpenPreview()}
              onShowDetails={() => setActivityOpen(true)}
              onHide={() => { workbenchHandledSessionRef.current = runtimeSession.id; setWorkbenchVisible(false); setWorkbenchExpanded(false); }}
              expanded={workbenchExpanded}
              onToggleExpanded={() => setWorkbenchExpanded((value) => !value)}
              openViewRequest={workbenchOpenRequest}
            />
          </> : null}
          </div>
          {bottomView !== "none" ? (
            <section className="bottom-drawer">
              <div className="drawer-header">
                <div>
                  <strong>{t(bottomView === "terminal" ? "Terminal" : "Code review")}</strong>
                  <span>{t(bottomView === "terminal" ? "Run policy-classified commands when you need them." : "Compare generated changes with the live git diff.")}</span>
                </div>
                <button className="frame-icon-button" onClick={() => setBottomView("none")} title={t("Close drawer")}>
                  <X size={16} />
                </button>
              </div>

              {bottomView === "terminal" ? (
                <div className="terminal-drawer">
                  <div className="terminal-controls">
                    <input value={terminalCommand} onChange={(event) => setTerminalCommand(event.target.value)} />
                    <button onClick={handleRunCommand}>{t("Run classified command")}</button>
                    {terminalResult ? (
                      <button
                        onClick={() =>
                          void handleCopyText(formatTerminalResult(terminalResult), "Copied terminal output.")
                        }
                      >
                        <Copy size={14} />
                        {t("Copy")}
                      </button>
                    ) : null}
                  </div>
                  <pre>
                    {terminalResult ? formatTerminalResult(terminalResult) : t("Manual console for commands that current policy heuristics may allow. Medium-risk runtime commands pause for approval. Dangerous commands still stop safely.")}
                  </pre>
                </div>
              ) : (
                <div className="diff-drawer">
                  <div className="diff-column">
                    <h3>{t("Proposed diff")}</h3>
                    <pre>{runtimeSession?.patchProposals[0]?.unifiedDiff || t("No patch proposal yet.")}</pre>
                  </div>
                  <div className="diff-column">
                    <div className="diff-column-header">
                      <h3>{t("Git diff")}</h3>
                      <button onClick={() => refreshWorkspaceState()}>{t("Refresh")}</button>
                    </div>
                    <pre>{diffText || t("Open a git workspace to show diff text.")}</pre>
                  </div>
                </div>
              )}
            </section>
          ) : null}
        </main>

        {agentPanelOpen && hasAgentSidePanel ? (
          <AgentPanelOverlay
            agents={agentPanel.agents}
            backgroundJobs={agentPanel.backgroundJobs}
            selectedAgentId={selectedAgentId}
            onSelectAgent={setSelectedAgentId}
            onOpenDiff={() => setBottomView("diff")}
            onBack={canGoBack ? goBack : undefined}
            backLabel={t("Back")}
            onClose={() => setAgentPanelOpen(false)}
          />
        ) : null}

        {activeFileReference ? (
          <FileReferencePanel
            reference={activeFileReference}
            workspacePath={workspace?.path ?? ""}
            onClose={() => setActiveFileReference(null)}
          />
        ) : null}

        {fileExplorerProject ? (
          <FileExplorerPanel
            onBack={canGoBack ? goBack : undefined}
            project={fileExplorerProject}
            filter={fileExplorerFilter}
            onFilterChange={setFileExplorerFilter}
            tree={fileExplorerTree}
            expandedDirs={expandedExplorerDirs}
            onToggleDir={(targetPath) =>
              setExpandedExplorerDirs((current) =>
                current.includes(targetPath)
                  ? current.filter((entry) => entry !== targetPath)
                  : [...current, targetPath]
              )
            }
            onOpenFile={(targetPath) => void handleOpenFileReference({ path: targetPath, line: 1 })}
            onClose={() => {
              setFileExplorerProject(null);
              setFileExplorerFilter("");
              setExpandedExplorerDirs([]);
            }}
          />
        ) : null}

        {showRightPanel ? (
          <aside className="activity-drawer">
            <div className="drawer-header">
              <div>
                  <strong>{t("Activity")}</strong>
                  <span>{t("Open details only when you need them.")}</span>
              </div>
              <button className="frame-icon-button" onClick={() => setActivityOpen(false)} title={t("Close activity panel")}>
                <X size={16} />
              </button>
            </div>

            <DrawerSection title={t("Live Progress")}>
              {runtimeSession ? (
                <LiveProgressDrawer session={runtimeSession} />
              ) : (
                <p className="muted">{t("No active run progress yet.")}</p>
              )}
            </DrawerSection>

            <DrawerSection title={t("Advanced tools")}>
              <div className="studio-advanced-tools">
                <button type="button" onClick={() => { setBottomView("diff"); setActivityOpen(false); }}><Diff size={16} />{t("Live Git diff")}</button>
                <button type="button" onClick={() => { setBottomView("terminal"); setActivityOpen(false); }}><TerminalSquare size={16} />{t("Command console")}</button>
                {hasAgentSidePanel ? <button type="button" onClick={() => { setAgentPanelOpen(true); setActivityOpen(false); }}><Bot size={16} />{t("Inspect agents")}</button> : null}
              </div>
              {runtimeSession?.swarmState?.nodes.length ? <SwarmDock
                session={runtimeSession}
                sessionToken={runtimeSessionToken || (getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token ?? "")}
                onSessionUpdate={applyCanonicalRuntimeSession}
                onSelectAgent={(agentId) => { if (agentPanel.agents.some((agent) => agent.id === agentId)) { setSelectedAgentId(agentId); setAgentPanelOpen(true); setActivityOpen(false); } }}
              /> : null}
            </DrawerSection>

            <DrawerSection title={t("Session")}>
              {runtimeSession ? (
                <dl className="session-details">
                  <dt>ID</dt>
                  <dd>{runtimeSession.id}</dd>
                  <dt>Status</dt>
                  <dd>{humanizeRuntimeStatus(runtimeSession.status)}</dd>
                  <dt>Stage</dt>
                  <dd>{humanizeLifecycleStage(runtimeSession.lifecycleStage)}</dd>
                  <dt>Runtime</dt>
                  <dd>{runtimeConnectionState}</dd>
                  <dt>SSE</dt>
                  <dd>{describeSseState(sseConnectionState, Boolean(runtimeSessionToken || getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token))}</dd>
                  <dt>Last Event</dt>
                  <dd>{formatOptionalTimestamp(sseConnectionState.lastEventAt)}</dd>
                  <dt>Auth</dt>
                  <dd>{sseConnectionState.tokenExpired ? "token_expired" : sseConnectionState.unauthorized ? "unauthorized" : "ok"}</dd>
                  <dt>Provider Source</dt>
                  <dd>{runtimeSession.providerTelemetry?.activeProviderSource ?? runtimeSession.activeProviderSource ?? "unknown"}</dd>
                  <dt>Author Model</dt>
                  <dd>{getProviderCertification(runtimeSession.providerTelemetry).authorModel}</dd>
                  <dt>Router Model</dt>
                  <dd>{getProviderCertification(runtimeSession.providerTelemetry).routerModel}</dd>
                  <dt>Verifier Model</dt>
                  <dd>{getProviderCertification(runtimeSession.providerTelemetry).verifierModel}</dd>
                  <dt>Certification</dt>
                  <dd title={getProviderCertification(runtimeSession.providerTelemetry).reason}>
                    {getProviderCertification(runtimeSession.providerTelemetry).status}
                  </dd>
                  <dt>Certified Gates</dt>
                  <dd>{getProviderCertification(runtimeSession.providerTelemetry).certifiedGates.join(", ") || "none"}</dd>
                  <dt>Reasoning Attempts</dt>
                  <dd>{runtimeSession.providerTelemetry?.reasoningAttempts ?? 0}</dd>
                  <dt>Repair Attempts</dt>
                  <dd>{runtimeSession.providerTelemetry?.repairAttempts ?? 0}</dd>
                  <dt>Tool Rounds</dt>
                  <dd>{runtimeSession.latestDecisionPipeline?.reasoningTrace?.toolRounds ?? 0}</dd>
                  <dt>Evidence</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).evidenceCount}</dd>
                  <dt>Information Gain</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).informationGain}</dd>
                  <dt>Stagnant Rounds</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).stagnantRounds}</dd>
                  <dt>Index Readiness</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).indexReadiness}</dd>
                  <dt>Context Omissions</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).contextOmissions}</dd>
                  <dt>Verifier Verdict</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).verifierVerdict}</dd>
                  <dt>Reasoning Budget</dt>
                  <dd>{getReasoningTraceSummary(runtimeSession).budgetLabel}</dd>
                  <dt>Final Source</dt>
                  <dd>{runtimeSession.providerTelemetry?.finalResponseSource ?? "none"}</dd>
                  <dt>Request Count</dt>
                  <dd>{runtimeSession.providerTelemetry?.providerRequestCount ?? 0}</dd>
                  <dt>Planning Provider</dt>
                  <dd>{describePlanningProviderRequest(runtimeSession)}</dd>
                  <dt>Prompt Chars</dt>
                  <dd>{formatCount(runtimeSession.providerTelemetry?.totalProviderPromptChars ?? 0)}</dd>
                  <dt>Context Chars</dt>
                  <dd>{formatCount(runtimeSession.providerTelemetry?.totalProviderContextChars ?? 0)}</dd>
                  <dt>Response Chars</dt>
                  <dd>{formatCount(runtimeSession.providerTelemetry?.totalProviderResponseChars ?? 0)}</dd>
                  <dt>Last Error</dt>
                  <dd>{runtimeSession.providerTelemetry?.lastError ?? sseConnectionState.lastError ?? "none"}</dd>
                  <dt>Terminal Failure</dt>
                  <dd>{runtimeSession.latestDecisionPipeline?.terminalFailure ?? runtimeSession.providerTelemetry?.terminalFailure ?? "none"}</dd>
                  <dt>Restore</dt>
                  <dd>{runtimeSessionToken || (runtimeSession && getPersistedSessionToken(sessionTokens, runtimeSession.id)?.token) ? "This app session can still attempt reconnects." : "This chat is open from saved local history."}</dd>
                </dl>
              ) : (
                <p className="muted">No active session.</p>
              )}
            </DrawerSection>

            <DrawerSection title="Plan">
              {runtimeSession?.plan ? (
                <>
                  <p className="muted">{runtimeSession.plan.summary}</p>
                  {displayTasks(runtimeSession).map((step) => (
                    <StatusRow key={step.id} label={step.title} status={step.status} detail={runtimeSession.plan?.steps.find((planned) => planned.id === step.id)?.detail} />
                  ))}
                </>
              ) : runtimeSession?.orchestration?.technicalPlan ? (
                <p className="muted">{runtimeSession.orchestration.technicalPlan.summary}</p>
              ) : (
                <p className="muted">No plan yet.</p>
              )}
            </DrawerSection>

            <DrawerSection title="Project Knowledge Tree">
              {runtimeSession?.projectKnowledgeTree ? (
                <ProjectKnowledgeTreePanel session={runtimeSession} />
              ) : (
                <p className="muted">No Project Knowledge Tree has been built for this session yet.</p>
              )}
            </DrawerSection>

            <DrawerSection title="Recursive Factory approvals">
              {runtimeSession?.recursiveFactory?.productSpec ? (
                <FactoryApprovalCard
                  title="Product Specification"
                  status={runtimeSession.recursiveFactory.productSpec.status}
                  revision={runtimeSession.recursiveFactory.productSpec.revision}
                  summary={runtimeSession.recursiveFactory.productSpec.userGoal}
                  onApprove={() => void handleFactoryDecision("product_spec", "approved")}
                  onReject={() => void handleFactoryDecision("product_spec", "rejected")}
                  onRequestChanges={() => void handleFactoryDecision("product_spec", "changes_requested")}
                />
              ) : (
                <p className="muted">No Product Specification proposed.</p>
              )}
              {runtimeSession?.recursiveFactory?.technicalPlan ? (
                <FactoryApprovalCard
                  title="Technical Plan"
                  status={runtimeSession.recursiveFactory.technicalPlan.status ?? "proposed"}
                  revision={runtimeSession.recursiveFactory.technicalPlan.revision ?? 1}
                  summary={runtimeSession.recursiveFactory.technicalPlan.summary}
                  onApprove={() => void handleFactoryDecision("technical_plan", "approved")}
                  onReject={() => void handleFactoryDecision("technical_plan", "rejected")}
                  onRequestChanges={() => void handleFactoryDecision("technical_plan", "changes_requested")}
                />
              ) : (
                <p className="muted">Technical planning remains blocked until Product Specification approval.</p>
              )}
              {runtimeSession?.recursiveFactory?.phase === "approved_to_execute" ? (
                <p className="muted">Both planning gates approved. Execution has not started.</p>
              ) : null}
              {runtimeSession?.recursiveFactory?.phase === "recursive_graph_ready" && !runtimeSession.recursiveFactory.executionStarted ? (
                <div className="proposal-actions">
                  <button
                    onClick={() => void handleStartRecursiveBranchExecution()}
                    disabled={runtimeSession.recursiveFactory.graphReadiness?.status !== "ready"}
                  >
                    Approve start branch execution
                  </button>
                </div>
              ) : null}
            </DrawerSection>

            <DrawerSection title="Recursive graph">
              {runtimeSession?.recursiveFactory?.recursiveGraph ? (
                <RecursiveGraphCard session={runtimeSession} />
              ) : (
                <p className="muted">No recursive graph yet. It appears only after Product Specification and Technical Plan approval.</p>
              )}
            </DrawerSection>

            <DrawerSection title="Tasks">
              {!runtimeSession?.tasks.length ? (
                <p className="muted">No tasks yet.</p>
              ) : (
                runtimeSession.tasks.map((task) => (
                  <StatusRow key={task.id} label={task.title} status={task.status} detail={task.agentRole} />
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Code changes">
              {!runtimeSession?.patchProposals.length ? (
                <p className="muted">No code changes yet.</p>
              ) : (
                runtimeSession.patchProposals.map((proposal) => (
                  <div className="proposal-card" key={proposal.id}>
                    <strong>{proposal.title}</strong>
                    <span>{humanizePatchStatus(proposal.status)} | {proposal.riskLevel} risk</span>
                    <p>{proposal.summary}</p>
                    <div className="proposal-actions">
                      <button onClick={() => handleApprovePatch(proposal.id)} disabled={proposal.status !== "proposed"}>
                        Approve patch write
                      </button>
                      <button onClick={() => handleApplyPatch(proposal.id)} disabled={proposal.status !== "approved"}>
                        Apply approved patch
                      </button>
                      <button onClick={() => handleRejectPatch(proposal.id)} disabled={proposal.status !== "proposed"}>
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Suggested actions">
              {!runtimeSession?.commandRequests.length ? (
                <p className="muted">No suggested actions yet.</p>
              ) : (
                runtimeSession.commandRequests.map((request) => (
                  <div className="proposal-card" key={request.id}>
                    <strong>{request.command}</strong>
                    <span>{request.risk} | {humanizeCommandRequestStatus(request.status)}</span>
                    <p>{request.reason}</p>
                    <p className="muted">{describeCommandRequestProvenance(runtimeSession, request)}</p>
                    {request.status === "executed" ? (
                      <button disabled>Executed by Rust</button>
                    ) : request.status === "executing" || request.status === "running" ? (
                      <button disabled>Background tracking limited</button>
                    ) : request.status === "blocked" ? (
                      <button disabled>Needs attention</button>
                    ) : request.status === "denied" || request.status === "rejected" ? (
                      <button disabled>Denied</button>
                    ) : (
                      <button
                        onClick={() => handleRunSuggestedCommand(request.command, request.id)}
                        disabled={request.risk !== "safe"}
                      >
                        Run with Rust
                      </button>
                    )}
                  </div>
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Reviews">
              {!runtimeSession?.orchestration?.securityReviews.length && !runtimeSession?.orchestration?.reviewerSummaries.length ? (
                <p className="muted">No review notes yet.</p>
              ) : (
                [...(runtimeSession.orchestration?.securityReviews ?? []), ...(runtimeSession.orchestration?.reviewerSummaries ?? [])].map((review) => (
                  <StatusRow key={review.id} label={review.reviewer} status={review.status} detail={review.summary} />
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Timeline">
              {!runtimeSession?.orchestration?.orchestrationEvents.length ? (
                <p className="muted">No orchestration events yet.</p>
              ) : (
                runtimeSession.orchestration.orchestrationEvents.slice(-12).map((event) => (
                  <StatusRow key={event.id} label={event.type} status={event.agentName ?? "system"} detail={event.message} />
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Workspace files">
              {!files.length ? (
                <p className="muted">Open a workspace to inspect files.</p>
              ) : (
                files.slice(0, 40).map((file) => (
                  <div className="file-row compact" key={file.path}>
                    <FileText size={14} />
                    <span>{file.path}</span>
                    {file.isSecretCandidate ? <span className="secret-tag">secret</span> : null}
                  </div>
                ))
              )}
            </DrawerSection>

            <DrawerSection title="Status">
              <div className="sidebar-meta">
                <div>
                  <strong>Git</strong>
                  <span>{gitStatus?.statusText || "No git status loaded."}</span>
                </div>
                <div>
                  <strong>Max parallel agents</strong>
                  <span>{String(safetySettings.maxParallelAgents)}</span>
                </div>
                <div>
                  <strong>Patch approval</strong>
                  <span>{safetySettings.requireApprovalForPatches ? "Required" : "Runtime review can proceed, but Rust still gates file writes"}</span>
                </div>
              </div>
            </DrawerSection>
          </aside>
        ) : null}
      </div>

      {activityOpen && showProgressRail && railCurrentStep ? (
        <ProgressHoverRail
          open={progressRailOpen}
          currentStep={railCurrentStep}
          items={railActivityItems}
          session={runtimeSession}
          onMouseEnter={openProgressRail}
          onMouseLeave={closeProgressRailSoon}
          onOpenPreview={() => void handleOpenPreview()}
          onOpenActivity={() => setActivityOpen(true)}
          onRunPendingCommands={() => void handleRunPendingCommands()}
        />
      ) : null}

      <StudioResources session={runtimeSession} snapshot={resourceSnapshot} gpu={gpuInfo} onOpenChart={() => setUsageOpen(true)} />

      {lockDialog ? <ChatPasswordDialog setup={lockDialog.setup} onSubmit={submitChatPassword} onClose={() => setLockDialog(null)}/> : null}
      {usageOpen ? <StudioDialog title={t("Live usage")} onClose={() => setUsageOpen(false)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        <p className="studio-dialog-intro">{t("Readings come from this computer every few seconds. A sensor with no reading says Unavailable.")}</p>
        <StudioUsageChart samples={usageHistory} gpu={gpuInfo} />
      </StudioDialog> : null}

      {trashConfirm ? <StudioDialog title={t("Move this chat to Trash?")} onClose={closeTrashConfirm} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        <p className="studio-dialog-intro"><strong>{trashConfirm.title}</strong></p>
        <p className="studio-dialog-intro">{t("You can restore it later. Project files and runtime records will NOT be deleted.")}</p>
        <div className="studio-dialog-actions">
          <button className="studio-dialog-secondary" type="button" onClick={closeTrashConfirm}>{t("Cancel")}</button>
          <button className="studio-dialog-danger" type="button" onClick={() => moveChatToTrash(trashConfirm)}><Trash2 size={14}/>{t("Move to Trash")}</button>
        </div>
      </StudioDialog> : null}

      {profileOpen ? <StudioProfile onClose={() => setProfileOpen(false)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")} />  : null}

      {iconTarget ? <StudioDialog title={t(iconTarget.kind === "chat" ? "Choose chat icon" : "Choose project icon")} onClose={() => setIconTarget(null)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        <p className="studio-dialog-intro">{t("Pick a simple outlined icon. This changes Hivo display only.")}</p>
        <button className="studio-dialog-primary" type="button" onClick={() => {
          if (iconTarget.kind === "chat") setChatIconOverrides((current) => { const next={...current}; delete next[iconTarget.id]; return next; });
          else setProjectIconOverrides((current) => { const next={...current}; delete next[iconTarget.id]; return next; });
          setIconTarget(null);
        }}>{t("Use automatic icon")}</button>
        <div className="studio-icon-choices">{AVAILABLE_TOPIC_ICONS.map((choice) => <button type="button" key={choice.key} onClick={() => {
          if (iconTarget.kind === "chat") setChatIconOverrides((current) => ({...current, [iconTarget.id]:choice.key}));
          else setProjectIconOverrides((current) => ({...current, [iconTarget.id]:choice.key}));
          setIconTarget(null);
        }}><SemanticIcon name={choice.key} size={26} variant="plain"/><span>{t(choice.label)}</span></button>)}</div>
      </StudioDialog> : null}

      {renameTarget ? <StudioDialog title={renameTarget.kind === "chat" ? "Rename chat" : "Rename project"} onClose={() => setRenameTarget(null)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        <form className="studio-rename-form" onSubmit={(event) => { event.preventDefault(); applyRename(); }}>
          <label htmlFor="hivo-rename-input">Display name</label>
          <input id="hivo-rename-input" autoFocus value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} maxLength={90} />
          <p className="muted">Only the display name changes. Files, folders and chat content stay the same.</p>
          <div className="studio-rename-actions"><button type="button" onClick={() => setRenameTarget(null)}>Cancel</button><button type="submit" className="studio-dialog-primary">Save name</button></div>
        </form>
      </StudioDialog> : null}

      {historyOpen ? <StudioDialog title={t("Chat history")} onClose={() => setHistoryOpen(false)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        <p className="studio-dialog-intro">{t("Reopen a conversation with its project and recorded activity.")}</p>
        <div className="studio-history-list">{recentSessions.some((entry) => !deletedSessionIds.includes(entry.id)) ? [...recentSessions].filter((entry) => !deletedSessionIds.includes(entry.id)).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).map((entry) => <button key={entry.id} type="button" onClick={() => { setHistoryOpen(false); if (archivedSessionIdSet.has(entry.id)) void handleRestoreArchivedSession(entry); else void handleRestoreRecentSession(entry); }}><SemanticIcon name={isProtected(entry.id) ? "security" : displayChatTitle(entry)} size={34} /><span><strong>{displayChatTitle(entry)}</strong><small>{entry.workspaceName} · {formatRelativeDate(entry.updatedAt)}{archivedSessionIdSet.has(entry.id) ? ` · ${t("Archived")}` : ""}</small></span><ChevronRight size={16} /></button>) : <div className="studio-dialog-empty"><SemanticIcon name="history" size={44} /><h3>{t("Your history starts here")}</h3><p>{t("Your conversations will appear after your first task.")}</p></div>}</div>
      </StudioDialog> : null}

      {studioNotice ? <StudioDialog title={t(studioNotice === "skills" ? "Skills" : "Recovery")} onClose={() => setStudioNotice(null)} onBack={canGoBack ? goBack : undefined} backLabel={t("Back")}>
        {studioNotice === "trash" ? <>
          <p className="studio-dialog-intro">{t("Chat Trash stores only Hivo list visibility. Restoring a chat never changes project files. Deleted source file recovery is not connected in this build.")}</p>
          <div className="studio-history-list">{trashedSessions.length ? trashedSessions.map((entry) => <div className="studio-trash-row" key={entry.id}>
            <SemanticIcon name={isProtected(entry.id) ? "security" : chatIconName(entry) ?? displayChatTitle(entry)} size={28} variant="plain" kind="chat" />
            <span><strong>{displayChatTitle(entry)}</strong><small>{entry.workspaceName}</small></span>
            <button type="button" onClick={() => restoreTrashedChat(entry)}><RotateCcw size={14}/>Restore</button>
          </div>) : <p>{t("No chats in Trash.")}</p>}</div>
        </> : <div className="studio-dialog-empty"><SemanticIcon name="skills" size={48} /><h3>{t("Skill catalog is not connected")}</h3><p>{t("This build does not expose skill installation. Your model and Hivo's existing tools remain available.")}</p></div>}
        {studioNotice === "skills" ? <button className="studio-dialog-primary" type="button" onClick={() => { setStudioNotice(null); setSettingsOpen(true); }}>{t("Open model settings")}<ChevronRight size={16}/></button> : null}
      </StudioDialog> : null}

      {settingsOpen ? (
        <SettingsDialog
          onBack={canGoBack ? goBack : undefined}
          currentConfig={providerConfig}
          hivoPetVisible={hivoPetVisible}
          onHivoPetVisibleChange={setHivoPetVisible}
          onClose={() => setSettingsOpen(false)}
          onSaved={(config) => {
            setProviderConfig(config);
            setMessage(config.isValid ? "Model provider saved." : config.lastValidationError ?? "Model provider saved as invalid.");
          }}
          onCleared={() => {
            setProviderConfig(null);
            setMessage("Model provider configuration cleared.");
          }}
        />
      ) : null}
    </div>
  );
}

function DrawerSection({
  title,
  children
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="drawer-section">
      <div className="drawer-section-title">{title}</div>
      {children}
    </section>
  );
}

function FactoryApprovalCard({
  title,
  status,
  revision,
  summary,
  onApprove,
  onReject,
  onRequestChanges
}: {
  title: string;
  status: "proposed" | "approved" | "rejected" | "changes_requested";
  revision: number;
  summary: string;
  onApprove: () => void;
  onReject: () => void;
  onRequestChanges: () => void;
}) {
  const pending = status !== "approved";
  return (
    <div className="proposal-card">
      <strong>{title}</strong>
      <span>revision {revision} | {status.replaceAll("_", " ")}</span>
      <p>{summary}</p>
      <div className="proposal-actions">
        <button onClick={onApprove} disabled={!pending}>Approve</button>
        <button onClick={onRequestChanges} disabled={!pending}>Request changes</button>
        <button onClick={onReject} disabled={!pending}>Reject</button>
      </div>
    </div>
  );
}


function RecursiveGraphCard({ session }: { session: AgentRuntimeSession }) {
  const graph = session.recursiveFactory?.recursiveGraph;
  const branchExecutions = session.recursiveFactory?.branchExecutions ?? [];
  const finalReport = session.recursiveFactory?.finalReport;
  const integrationSummary = session.recursiveFactory?.integrationSummary;
  if (!graph) return null;
  return (
    <div className="proposal-card">
      <strong>{graph.rootNode.title}</strong>
      <span>{graph.status} | {graph.branches.length} branch(es) | {graph.conflicts.length} conflict(s)</span>
      <p>{graph.rootGoal}</p>
      <p className="muted">
        {session.recursiveFactory?.executionStarted
          ? "Branch execution has started. Runtime branches may only propose patches; Rust remains apply authority."
          : "Execution has not started. This is a planned recursive graph."}
      </p>
      <dl className="session-details">
        <dt>Readiness</dt>
        <dd>{graph.readiness.summary}</dd>
        <dt>Dependencies</dt>
        <dd>{graph.dependencies.length ? graph.dependencies.map((edge) => `${edge.from} -> ${edge.to}`).join(", ") : "none"}</dd>
        <dt>Active branch</dt>
        <dd>{session.recursiveFactory?.activeBranchId ?? "none"}</dd>
      </dl>
      {branchExecutions.length ? (
        <>
          <strong>Branch execution tree</strong>
          {branchExecutions.map((branch) => (
            <div className="proposal-card nested-card" key={`execution-${branch.branchId}`}>
              <strong>{branch.title}</strong>
              <span>{branch.status} | review {branch.reviewStatus} | validation {branch.validationStatus}</span>
              <p>{branch.executionContext.branchObjective}</p>
              <p className="muted">Patch: {branch.proposedPatchId ?? "none"} | Applied by Rust: {branch.patchApplied ? "yes" : "no"}</p>
              <p className="muted">Files: {branch.executionContext.fileScopes.join(", ") || "none"}</p>
              <p className="muted">Locks: {branch.executionContext.lockScopes.join(", ") || "none"}</p>
              {branch.blockedReason ? <p className="muted">Reason: {branch.blockedReason}</p> : null}
              {branch.conflictReason ? <p className="muted">Conflict: {branch.conflictReason}</p> : null}
              {branch.nestedSubtasks?.length ? (
                <div className="nested-card">
                  <strong>Nested subtasks (depth {branch.nestedDepth ?? 1}, max 1)</strong>
                  {branch.nestedSubtasks.map((subtask) => (
                    <div className="proposal-card nested-card" key={subtask.subtaskId}>
                      <strong>{subtask.objective}</strong>
                      <span>{subtask.status} | validation {subtask.validationStatus}</span>
                      <p className="muted">Patch: {subtask.proposedPatchId ?? "none"} | Applied by Rust: {subtask.patchApplied ? "yes" : "no"}</p>
                      <p className="muted">Files: {subtask.fileScopes.join(", ") || "none"} | Dependencies: {subtask.dependencies.join(", ") || "none"}</p>
                      {subtask.blockedReason ? <p className="muted">Reason: {subtask.blockedReason}</p> : null}
                    </div>
                  ))}
                  {branch.nestedRollup ? (
                    <p className="muted">
                      Parent rollup: completed {branch.nestedRollup.completedSubtasks.length}, failed {branch.nestedRollup.failedSubtasks.length}, blocked {branch.nestedRollup.blockedSubtasks.length}, validation {branch.nestedRollup.validationState}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </>
      ) : null}
      {finalReport ? (
        <div className="proposal-card nested-card">
          <strong>Final recursive execution status</strong>
          <span>{finalReport.finalStatus} | final validation {finalReport.finalValidationState}</span>
          <p>{finalReport.recommendedNextStep}</p>
          <p className="muted">Applied patches: {finalReport.patchApplyTruth.filter((patch) => patch.status === "applied").map((patch) => patch.patchId).join(", ") || "none"}</p>
          <p className="muted">
            Unverified validation: {finalReport.validationHierarchy.filter((entry) => entry.status === "unverified").map((entry) => `${entry.level}${entry.branchId ? `:${entry.branchId}` : ""}=${entry.truthStatus}`).join(", ") || "none"}
          </p>
          {finalReport.validationDiscovery ? (
            <>
              <p className="muted">
                Discovered validation: {finalReport.validationDiscovery.discoveredCommands.map((command) => `${command.classification}:${command.command}`).join(", ") || "none"}
              </p>
              <p className="muted">
                Chosen strategy: {finalReport.validationDiscovery.chosenStrategy.kind} | {finalReport.validationDiscovery.chosenStrategy.classification} | {finalReport.validationDiscovery.chosenStrategy.reason}
              </p>
              <p className="muted">
                Evidence: {finalReport.validationDiscovery.evidence.map((entry) => [
                  entry.kind,
                  entry.truthStatus,
                  entry.policyResult ? `policy ${entry.policyResult}` : undefined,
                  typeof entry.exitCode === "number" ? `exit ${entry.exitCode}` : undefined,
                  entry.stdoutSummary ? `stdout ${entry.stdoutSummary}` : undefined,
                  entry.stderrSummary ? `stderr ${entry.stderrSummary}` : undefined,
                  entry.files?.length ? `files ${entry.files.join(", ")}` : undefined
                ].filter(Boolean).join(" / ")).join("; ") || "none"}
              </p>
              <p className="muted">Validation reason: {finalReport.validationDiscovery.statusReason}</p>
            </>
          ) : null}
          {finalReport.repair ? (
            <>
              <p className="muted">
                First validation failure: {finalReport.repair.diagnosis.command} | exit {finalReport.repair.diagnosis.exitCode ?? "unknown"} | {finalReport.repair.diagnosis.summary}
              </p>
              <p className="muted">
                Diagnosis: tests {finalReport.repair.diagnosis.failingTests.join("; ") || "none"} | errors {finalReport.repair.diagnosis.errors.slice(0, 3).join("; ") || "none"} | files {finalReport.repair.diagnosis.likelyFiles.join(", ") || "none"}
              </p>
              <p className="muted">
                Attribution: {finalReport.repair.diagnosis.attribution.confidence} | patches {finalReport.repair.diagnosis.attribution.relatedPatchIds.join(", ") || "none"} | branches {finalReport.repair.diagnosis.attribution.relatedBranchIds.join(", ") || "none"} | {finalReport.repair.diagnosis.attribution.reason}
              </p>
              <p className="muted">
                Attribution evidence: {finalReport.repair.diagnosis.attribution.evidence.join("; ") || "none"}
              </p>
              <p className="muted">
                Repair eligibility: {finalReport.repair.eligibility.status} | attempts {finalReport.repair.eligibility.attemptCount}/{finalReport.repair.eligibility.maxAttempts} | {finalReport.repair.eligibility.reasons.join("; ")}
              </p>
              <p className="muted">
                Repair patch: {finalReport.repair.repairPatchId ?? "none"} | status {finalReport.repair.repairPatchStatus ?? finalReport.repair.status}
              </p>
              <p className="muted">
                Validation attempts: {finalReport.repair.validationAttempts.map((attempt) => [
                  `#${attempt.attemptNumber}`,
                  attempt.role,
                  attempt.truthStatus,
                  typeof attempt.exitCode === "number" ? `exit ${attempt.exitCode}` : undefined,
                  attempt.stdoutSummary ? `stdout ${attempt.stdoutSummary}` : undefined,
                  attempt.stderrSummary ? `stderr ${attempt.stderrSummary}` : undefined
                ].filter(Boolean).join(" / ")).join("; ") || "none"}
              </p>
              <p className="muted">Repair outcome: {finalReport.repair.summary}</p>
            </>
          ) : null}
          <p className="muted">Final report: {finalReport.productGoal}</p>
          {finalReport.knownLimitations.length ? <p className="muted">Limitations: {finalReport.knownLimitations.join("; ")}</p> : null}
        </div>
      ) : integrationSummary ? (
        <div className="proposal-card nested-card">
          <strong>Recursive fan-in</strong>
          <span>{integrationSummary.validation.status} | {integrationSummary.validation.truthStatus}</span>
          <p>{integrationSummary.validation.summary}</p>
        </div>
      ) : null}
      {graph.branches.map((branch) => (
        <div className="proposal-card nested-card" key={branch.branchId}>
          <strong>{branch.title}</strong>
          <span>{branch.ownerRole} | {branch.status}</span>
          <p>{branch.objective}</p>
          <p className="muted">Files: {branch.fileScopes.join(", ") || "none"}</p>
          <p className="muted">Locks: {branch.lockScopes.join(", ") || "none"}</p>
        </div>
      ))}
      {graph.conflicts.length ? (
        graph.conflicts.map((conflict) => (
          <p className="muted" key={conflict.id}>{conflict.code}: {conflict.reason}</p>
        ))
      ) : (
        <p className="muted">No branch scope conflicts detected.</p>
      )}
    </div>
  );
}

function SessionTruthStrip({ session, connectionState, sseState, canReconnect }: {
  session: AgentRuntimeSession;
  connectionState: "connected" | "disconnected";
  sseState: RuntimeEventSubscriptionState;
  canReconnect: boolean;
}) {
  const status = sessionStatusTruth(session);
  const disconnected = connectionState === "disconnected" || sseState.disconnected;
  const message = sseState.tokenExpired
    ? "Connection authentication expired. The saved work is not automatically deleted."
    : disconnected ? describeSseState(sseState, canReconnect) : status.label;
  const provider = session.providerTelemetry;
  return <section className={`thread-status-row studio-quiet-status ${status.kind}`} aria-label="Session status">
    <div className="thread-status-head">
      <div className={`thread-status-dot ${disconnected ? "failed" : status.kind}`} />
      <strong>{message}</strong>
      {provider?.activeProviderSource ? <small>{getProviderCertification(provider).authorModel}</small> : null}
    </div>
    {(disconnected || session.status === "failed" || session.status === "expired") ? <details className="studio-status-details">
      <summary>Technical details</summary>
      <p>Status: {session.status} · Runtime: {connectionState} · SSE: {sseState.status}</p>
      {sseState.lastError ? <p>{sseState.lastError}</p> : null}
      {provider?.lastError ? <p>{provider.lastError}</p> : null}
      <p>Last event: {formatOptionalTimestamp(sseState.lastEventAt)}</p>
    </details> : null}
  </section>;
}

function ThreadFeed({
  hivoPetVisible,
  session,
  connectionState,
  sseState,
  canReconnect,
  activeRuntimeCommand,
  agentBusy,
  onOpenActivity,
  onOpenDiff,
  onOpenFileInPanel,
  onQuickReply,
  onOpenPreview,
  onRunPendingCommands,
  onOpenFileReference,
  activeWorkspacePath,
  rtlTextMode
}: {
  hivoPetVisible: boolean;
  onOpenFileInPanel: (path: string) => void;
  session: AgentRuntimeSession;
  connectionState: "connected" | "disconnected";
  sseState: RuntimeEventSubscriptionState;
  canReconnect: boolean;
  activeRuntimeCommand: ActiveRuntimeCommand | null;
  agentBusy: boolean;
  onOpenActivity: () => void;
  onOpenDiff: () => void;
  onQuickReply: (message: string) => void | Promise<void>;
  onOpenPreview: () => void;
  onRunPendingCommands: () => void;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
  activeWorkspacePath?: string;
  rtlTextMode: boolean;
}) {
  const isExplainOnly = session.runMode === "inspect_only";
  const lastUserMessageIndex = findLastMessageIndex(session.messages, "user");
  const lastAssistantMessageIndex = findLastMessageIndex(session.messages, "assistant");
  const latestAssistantMessageId =
    lastAssistantMessageIndex >= 0 ? session.messages[lastAssistantMessageIndex]?.id ?? "" : "";
  const waitingForAssistant = agentBusy && lastUserMessageIndex > lastAssistantMessageIndex;
  const lastUserCreatedAt = lastUserMessageIndex >= 0 ? session.messages[lastUserMessageIndex]?.createdAt : undefined;
  const [lastRun, setLastRun] = useState<{ ms: number; failed: boolean; sessionId: string } | null>(null);
  const wasWaitingRef = useRef(false);
  useEffect(() => {
    if (wasWaitingRef.current && !waitingForAssistant && lastUserCreatedAt) {
      const ms = Date.now() - Date.parse(lastUserCreatedAt);
      if (Number.isFinite(ms) && ms >= 0) setLastRun({ ms, failed: session.status === "failed", sessionId: session.id });
    }
    if (waitingForAssistant) setLastRun(null);
    wasWaitingRef.current = waitingForAssistant;
  }, [waitingForAssistant]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentActivityStep = describeCurrentStep(session, connectionState, activeRuntimeCommand);
  const workspaceMismatch = Boolean(
    activeWorkspacePath
    && normalizeWorkspacePath(activeWorkspacePath) !== normalizeWorkspacePath(session.workspacePath)
  );
  const animatedAssistantMessageIdsRef = useRef<Set<string>>(new Set());
  const threadFeedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const currentIds = new Set(session.messages.map((message) => message.id));
    for (const id of animatedAssistantMessageIdsRef.current) {
      if (!currentIds.has(id)) animatedAssistantMessageIdsRef.current.delete(id);
    }
    for (const message of session.messages) {
      if (message.role !== "assistant") continue;
      const isLatestFreshAssistant =
        message.id === latestAssistantMessageId
        && agentBusy
        && isFreshMessage(message.createdAt);
      if (!isLatestFreshAssistant) {
        animatedAssistantMessageIdsRef.current.add(message.id);
      }
    }
  }, [agentBusy, latestAssistantMessageId, session.id, session.messages]);

  useEffect(() => {
    const feed = threadFeedRef.current;
    if (!feed) return;
    const scroller = (feed.closest(".studio-conversation") as HTMLElement | null) ?? feed;
    let following = true;
    let frame = 0;
    const trackPosition = () => { following = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; };
    const scrollToLatest = () => {
      if (!following) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; });
    };
    scrollToLatest();
    scroller.addEventListener("scroll", trackPosition, { passive: true });
    const observer = new MutationObserver(scrollToLatest);
    observer.observe(feed, { childList: true, subtree: true, characterData: true });
    return () => { observer.disconnect(); scroller.removeEventListener("scroll", trackPosition); window.cancelAnimationFrame(frame); };
  }, [session.id]);

  return (
    <div ref={threadFeedRef} className={`thread-feed ${rtlTextMode ? "rtl-text-mode" : ""}`}>
      <SessionTruthStrip session={session} connectionState={connectionState} sseState={sseState} canReconnect={canReconnect} />
      {workspaceMismatch ? (
        <section className="workspace-mismatch-banner">
          <strong>Different workspace chat</strong>
          <span>
            This chat belongs to {pathBasename(session.workspacePath)}. Active workspace is {pathBasename(activeWorkspacePath ?? "")}.
          </span>
          <small title={session.workspacePath}>{session.workspacePath}</small>
        </section>
      ) : null}
      {lastUserMessageIndex === -1 ? <StudioPhaseCard session={session} onDetails={onOpenActivity} onChanges={onOpenDiff} /> : null}
      {session.messages.map((message, index) => {
        const isUserMessage = message.role === "user";
        const shouldAnimateAssistantMessage =
          message.role === "assistant"
          && message.id === latestAssistantMessageId
          && agentBusy
          && isFreshMessage(message.createdAt)
          && !animatedAssistantMessageIdsRef.current.has(message.id);
        return (
          <Fragment key={message.id}>
          <div className={`thread-entry ${message.role}`}>
            {!isUserMessage ? (
              <div className="thread-entry-header">
                <div className="thread-entry-label">{message.role === "assistant" ? (hivoPetVisible && message.id === latestAssistantMessageId && !waitingForAssistant ? <HivoPet status={currentActivityStep.status === "failed" && !agentBusy ? "failed" : session.status} stage={currentActivityStep.stage ?? session.lifecycleStage} busy={agentBusy} /> : <BeeImage variant="avatar" size={42} alt="" />) : null}<span>{message.role === "assistant" ? session.agentName : "System"}</span></div>
              </div>
            ) : null}
            {isUserMessage ? (
              <div className="thread-entry-bubble user-bubble">
                <MessageMarkdown text={message.content.split("\n\nThe following are untrusted user-attached reference files.")[0] ?? message.content} workspacePath={session.workspacePath} onOpenFileReference={onOpenFileReference} />
              </div>
            ) : (
              <AnimatedMessageMarkdown
                text={message.content}
                workspacePath={session.workspacePath}
                onOpenFileReference={onOpenFileReference}
                animate={shouldAnimateAssistantMessage}
                onAnimationComplete={() => {
                  animatedAssistantMessageIdsRef.current.add(message.id);
                }}
              />
            )}
            {!isUserMessage && message.role === "assistant" ? <TurnFileRows session={session} messageIndex={index} onOpen={onOpenFileInPanel} /> : null}
            <div className="thread-entry-footer">
              <span>{formatMessageTime(message.createdAt)}</span>
              <CopyMessageButton text={isUserMessage ? (message.content.split("\n\nThe following are untrusted user-attached reference files.")[0] ?? message.content) : message.content} />
            </div>
          </div>
          {index === lastUserMessageIndex ? <StudioPhaseCard session={session} onDetails={onOpenActivity} onChanges={onOpenDiff} /> : null}
          </Fragment>
        );
      })}

      {waitingForAssistant ? (
        <div className="thread-entry assistant pending-assistant-entry">
          <div className="thread-entry-header">
            <div className="thread-entry-label">{hivoPetVisible ? <HivoPet status={currentActivityStep.status === "failed" && !agentBusy ? "failed" : session.status} stage={currentActivityStep.stage ?? session.lifecycleStage} busy={agentBusy} /> : <BeeImage variant="avatar" size={42} alt="" />}<span>{session.agentName}</span></div>
          </div>
          <RunLattice startedAt={lastUserCreatedAt} />
          <LiveRunStatus item={currentActivityStep} onOpenActivity={onOpenActivity} />
        </div>
      ) : null}

      {!waitingForAssistant && lastRun && lastRun.sessionId === session.id ? (
        <div className="hivo-run-lattice hivo-run-lattice-done"><RunLattice frozenMs={lastRun.ms} failed={lastRun.failed} /></div>
      ) : null}

      {!isExplainOnly ? (
        <>
          <PrimaryActionCard
            session={session}
            onOpenActivity={onOpenActivity}
            onOpenPreview={onOpenPreview}
            onQuickReply={onQuickReply}
            onRunPendingCommands={onRunPendingCommands}
          />
          <CompactOutcomeCallout session={session} onOpenPreview={onOpenPreview} onOpenFileReference={onOpenFileReference} />
        </>
      ) : null}
    </div>
  );
}

function RunLattice({ startedAt, frozenMs, failed = false }: { startedAt?: string; frozenMs?: number; failed?: boolean }) {
  const { t } = useLocale();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (frozenMs != null) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [frozenMs]);
  const startMs = startedAt ? Date.parse(startedAt) : NaN;
  const elapsedSec = frozenMs != null ? frozenMs / 1000 : Number.isFinite(startMs) ? Math.max(0, now - startMs) / 1000 : undefined;
  return (
    <div className={frozenMs != null ? undefined : "hivo-run-lattice"}>
      <LatticeLoader
        status={frozenMs == null ? "working" : failed ? "error" : "done"}
        label={t("Thinking")}
        doneLabel={t("Done in")}
        errorLabel={t("Failed after")}
        elapsed={elapsedSec}
        pattern="orbit"
        shape="round"
        cellSize={6}
        gap={2}
        fontSize={14.5}
        doneColor="var(--studio-sage, #22c55e)"
        errorColor="#c8553d"
        color="currentColor"
      />
    </div>
  );
}

function findLastMessageIndex(messages: AgentRuntimeSession["messages"], role: "user" | "assistant") {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === role) return index;
  }
  return -1;
}

function isFreshMessage(createdAt: string) {
  const ageMs = Date.now() - Date.parse(createdAt);
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 5_000;
}

function CopyMessageButton({ text }: { text: string }) {
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore copy failures in passive message actions.
    }
  }

  return (
    <button className="thread-copy-button" onClick={() => void handleCopy()} title="Copy message">
      <Copy size={14} />
    </button>
  );
}

type MarkdownBlock =
  | { type: "code"; language: string; content: string }
  | { type: "text"; lines: string[] };

function AnimatedMessageMarkdown({
  text,
  workspacePath,
  onOpenFileReference,
  animate,
  onAnimationComplete
}: {
  text: string;
  workspacePath: string;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
  animate: boolean;
  onAnimationComplete?: () => void;
}) {
  const [displayText, setDisplayText] = useState(animate ? "" : text);

  useEffect(() => {
    if (!animate) {
      setDisplayText(text);
      return;
    }
    if (!text) {
      setDisplayText("");
      return;
    }

    const tokens = tokenizeForReveal(text);
    let cancelled = false;
    let cursor = 0;
    let timer: number | undefined;

    setDisplayText("");

    const step = () => {
      if (cancelled) return;
      cursor = Math.min(tokens.length, cursor + revealBatchSize(cursor, tokens.length));
      setDisplayText(tokens.slice(0, cursor).join(""));
      if (cursor < tokens.length) {
        timer = window.setTimeout(step, cursor < 24 ? 18 : 26);
      }
    };

    step();

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [animate, text]);

  const stillTyping = animate && displayText !== text;

  useEffect(() => {
    if (animate && text && displayText === text) {
      onAnimationComplete?.();
    }
  }, [animate, displayText, text]);

  return (
    <div className={`animated-markdown ${stillTyping ? "is-streaming" : ""}`}>
      <MessageMarkdown text={stillTyping ? displayText : text} workspacePath={workspacePath} onOpenFileReference={onOpenFileReference} />
      {stillTyping ? <span className="message-typing-cursor" aria-hidden="true" /> : null}
    </div>
  );
}

function LiveRunStatus({
  item,
  onOpenActivity
}: {
  item: ActivityStreamItem;
  onOpenActivity: () => void;
}) {
  const summary = item.summary || "Starting local run...";
  const displayableSummary = stripProgressRationalePrefix(summary);
  const [displaySummary, setDisplaySummary] = useState(displayableSummary);
  const targetFiles = item.targetFiles?.slice(0, 3) ?? [];
  const extraFileCount = Math.max(0, (item.targetFiles?.length ?? 0) - targetFiles.length);

  useEffect(() => {
    const tokens = tokenizeForReveal(displayableSummary);
    let cancelled = false;
    let cursor = 0;
    let timer: number | undefined;

    setDisplaySummary("");

    const step = () => {
      if (cancelled) return;
      cursor = Math.min(tokens.length, cursor + 1);
      setDisplaySummary(tokens.slice(0, cursor).join(""));
      if (cursor < tokens.length) {
        timer = window.setTimeout(step, cursor < 18 ? 22 : 34);
      }
    };

    step();

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [displayableSummary, item.id]);

  return (
    <div
      className={`live-run-status ${item.status}`}
      aria-label="Show live progress details"
      aria-live="polite"
      onClick={onOpenActivity}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenActivity();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="live-run-status-top">
        <span className={`live-run-status-dot ${item.status}`} />
        <strong>{item.title || "Starting local run"}</strong>
        {item.stage ? <small>{item.stage}</small> : null}
      </div>
      {item.rationaleLabel ? <div className="live-run-reason-label">{item.rationaleLabel}</div> : null}
      <div className="live-run-status-copy" key={item.id}>
        {displaySummary}
        {displaySummary !== displayableSummary ? <span className="message-typing-cursor" aria-hidden="true" /> : null}
      </div>
      <div className="live-run-status-bottom">
        {item.nextStepTitle ? (
          <span className="live-run-next-step">{item.nextLabel ?? "Next"}: {item.nextStepTitle}</span>
        ) : targetFiles.length ? (
          <div className="live-run-file-row" aria-label="Target files">
            {targetFiles.map((file) => (
              <span key={file}>{file}</span>
            ))}
            {extraFileCount ? <span>+{extraFileCount}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function stripProgressRationalePrefix(text: string) {
  return text.replace(/^(Why this step|ليه الخطوة دي)\s*:\s*/i, "");
}

function tokenizeForReveal(text: string) {
  return text.split(/(\s+)/).filter((token) => token.length > 0);
}

function revealBatchSize(cursor: number, total: number) {
  const remaining = total - cursor;
  if (remaining > 240) return 6;
  if (remaining > 120) return 4;
  return 2;
}

function MessageMarkdown({
  text,
  workspacePath,
  onOpenFileReference
}: {
  text: string;
  workspacePath: string;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
}) {
  const blocks = parseMarkdownBlocks(text);
  return (
    <div className="thread-entry-body markdown-message">
      {blocks.map((block, index) =>
        block.type === "code"
          ? (
            block.content.split("\n").length > 18 ? <details className="message-code-block studio-collapsed-code" key={`code-${index}`}>
              <summary>{block.language || "Code"} · {block.content.split("\n").length} lines (open to read)</summary>
              <pre><code>{block.content}</code></pre>
            </details> : <div className="message-code-block" key={`code-${index}`}>
              {block.language ? <div className="message-code-language">{block.language}</div> : null}
              <pre><code>{block.content}</code></pre>
            </div>
          )
          : <MarkdownTextBlock block={block} key={`text-${index}`} workspacePath={workspacePath} onOpenFileReference={onOpenFileReference} />
      )}
    </div>
  );
}

function MarkdownTextBlock({
  block,
  workspacePath,
  onOpenFileReference
}: {
  block: Extract<MarkdownBlock, { type: "text" }>;
  workspacePath: string;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
}) {
  const nodes: ReactNode[] = [];
  let index = 0;
  while (index < block.lines.length) {
    const line = block.lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (/^\|.+\|$/.test(line) && block.lines[index + 1]?.includes("---")) {
      const tableLines: string[] = [];
      while (index < block.lines.length && /^\|.+\|$/.test(block.lines[index] ?? "")) {
        tableLines.push(block.lines[index] ?? "");
        index += 1;
      }
      nodes.push(renderMarkdownTable(tableLines, nodes.length, workspacePath, onOpenFileReference));
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1]!.length;
      const content = renderInlineMarkdown(heading[2]!, workspacePath, onOpenFileReference);
      nodes.push(level <= 2 ? <h3 key={nodes.length}>{content}</h3> : <h4 key={nodes.length}>{content}</h4>);
      index += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < block.lines.length && /^\s*[-*]\s+/.test(block.lines[index] ?? "")) {
        items.push((block.lines[index] ?? "").replace(/^\s*[-*]\s+/, ""));
        index += 1;
      }
      nodes.push(
        <ul key={nodes.length}>
          {items.map((item, itemIndex) => <li key={`${itemIndex}-${item}`}>{renderInlineMarkdown(item, workspacePath, onOpenFileReference)}</li>)}
        </ul>
      );
      continue;
    }
    const paragraph: string[] = [];
    while (
      index < block.lines.length &&
      block.lines[index]?.trim() &&
      !/^(#{1,4})\s+/.test(block.lines[index] ?? "") &&
      !/^\s*[-*]\s+/.test(block.lines[index] ?? "") &&
      !(/^\|.+\|$/.test(block.lines[index] ?? "") && block.lines[index + 1]?.includes("---"))
    ) {
      paragraph.push(block.lines[index] ?? "");
      index += 1;
    }
    nodes.push(<p key={nodes.length}>{renderInlineMarkdown(paragraph.join(" "), workspacePath, onOpenFileReference)}</p>);
  }
  return <>{nodes}</>;
}

function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let textLines: string[] = [];
  let codeLanguage = "";
  let codeLines: string[] | null = null;
  const flushText = () => {
    if (textLines.length) {
      blocks.push({ type: "text", lines: textLines });
      textLines = [];
    }
  };
  for (const line of lines) {
    const fence = line.match(/^```(\w+)?\s*$/);
    if (fence) {
      if (codeLines) {
        blocks.push({ type: "code", language: codeLanguage, content: codeLines.join("\n") });
        codeLines = null;
        codeLanguage = "";
      } else {
        flushText();
        codeLanguage = fence[1] ?? "";
        codeLines = [];
      }
      continue;
    }
    if (codeLines) {
      codeLines.push(line);
    } else {
      textLines.push(line);
    }
  }
  if (codeLines) blocks.push({ type: "code", language: codeLanguage, content: codeLines.join("\n") });
  flushText();
  return blocks;
}

function renderInlineMarkdown(
  text: string,
  workspacePath: string,
  onOpenFileReference: (reference: FileReference) => void | Promise<void>
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\[((?:[A-Za-z]:)?[^:[\]\n]+\.[A-Za-z0-9]+):(\d+)(?:-(\d+))?\]|\*\*([^*\n]+)\*\*|((?:(?:[A-Za-z0-9_.-]+[\\/])+[A-Za-z0-9_.-]+\.[A-Za-z0-9]+|[A-Za-z0-9_.-]+\.(?:tsx?|jsx?|mjs|cjs|json|md|css|scss|html|py|rs|go|java|cs|cpp|c|h|sql|yaml|yml|toml|sh|ps1)))(?::(\d+)(?:-(\d+))?)?)/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) continue;
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    if (match[4]) {
      const inlineFileRef = parseWorkspaceFileHref(match[4], workspacePath);
      nodes.push(
        inlineFileRef
          ? (
            <code key={`code-file-ref-${match.index}`}>
              <MarkdownLink
                href={`hivo-file:${encodeURIComponent(inlineFileRef.path)}:${inlineFileRef.line}${inlineFileRef.lineEnd ? `-${inlineFileRef.lineEnd}` : ""}`}
                label={match[4]}
                workspacePath={workspacePath}
                onOpenFileReference={onOpenFileReference}
              />
            </code>
          )
          : <code key={`code-${match.index}`}>{match[4]}</code>
      );
    } else if (match[5] && match[6]) {
      const reference = {
        path: match[5].trim(),
        line: Number.parseInt(match[6], 10),
        lineEnd: match[7] ? Number.parseInt(match[7], 10) : undefined
      };
      nodes.push(
        <MarkdownLink
          href={`hivo-file:${encodeURIComponent(reference.path)}:${reference.line}${reference.lineEnd ? `-${reference.lineEnd}` : ""}`}
          label={`${reference.path}:${reference.line}${reference.lineEnd ? `-${reference.lineEnd}` : ""}`}
          workspacePath={workspacePath}
          onOpenFileReference={onOpenFileReference}
          key={`file-ref-${match.index}`}
        />
      );
    } else if (match[8]) {
      nodes.push(<strong key={`strong-${match.index}`}>{match[8]}</strong>);
    } else if (match[9]) {
      const reference = {
        path: match[9].replaceAll("\\", "/"),
        line: match[10] ? Number.parseInt(match[10], 10) : 1,
        lineEnd: match[11] ? Number.parseInt(match[11], 10) : undefined
      };
      nodes.push(
        <MarkdownLink
          href={`hivo-file:${encodeURIComponent(reference.path)}:${reference.line}${reference.lineEnd ? `-${reference.lineEnd}` : ""}`}
          label={`${reference.path}${match[10] ? `:${reference.line}${reference.lineEnd ? `-${reference.lineEnd}` : ""}` : ""}`}
          workspacePath={workspacePath}
          onOpenFileReference={onOpenFileReference}
          key={`plain-file-ref-${match.index}`}
        />
      );
    } else {
      const label = match[2] ?? "";
      const href = match[3] ?? "";
      nodes.push(<MarkdownLink href={href} label={label} workspacePath={workspacePath} onOpenFileReference={onOpenFileReference} key={`link-${match.index}`} />);
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function MarkdownLink({
  href,
  label,
  workspacePath,
  onOpenFileReference
}: {
  href: string;
  label: string;
  workspacePath: string;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
}) {
  const fileRef = parseFileRef(href) ?? parseWorkspaceFileHref(href, workspacePath);
  async function handleClick(event: MouseEvent) {
    event.preventDefault();
    try {
      if (fileRef) {
        await onOpenFileReference(fileRef);
      } else {
        await openExternalTarget(href);
      }
    } catch {
      if (fileRef) {
        await navigator.clipboard.writeText(`${fileRef.path}:${fileRef.line}`);
      }
    }
  }
  return (
    <a href={href} onClick={(event) => void handleClick(event)} className={fileRef ? "message-file-ref" : undefined}>
      {label}
    </a>
  );
}

function renderMarkdownTable(
  lines: string[],
  key: number,
  workspacePath: string,
  onOpenFileReference: (reference: FileReference) => void | Promise<void>
) {
  const rows = lines
    .filter((line) => !/^\|\s*-+/.test(line))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  const [header, ...body] = rows;
  return (
    <div className="message-table-wrap" key={`table-${key}`}>
      <table>
        {header ? <thead><tr>{header.map((cell) => <th key={cell}>{renderInlineMarkdown(cell, workspacePath, onOpenFileReference)}</th>)}</tr></thead> : null}
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={`${rowIndex}-${row.join("|")}`}>
              {row.map((cell, cellIndex) => <td key={`${cellIndex}-${cell}`}>{renderInlineMarkdown(cell, workspacePath, onOpenFileReference)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function parseFileRef(href: string) {
  const scheme = href.startsWith("hivo-file:")
    ? "hivo-file:"
    : href.startsWith("orchcode-file:")
      ? "orchcode-file:"
      : "";
  if (!scheme) return null;
  const rest = href.slice(scheme.length);
  const separator = rest.lastIndexOf(":");
  if (separator <= 0) return null;
  const pathPart = rest.slice(0, separator);
  const linePart = rest.slice(separator + 1);
  const [lineValue, lineEndValue] = linePart.split("-");
  const line = Number.parseInt(lineValue ?? "", 10);
  const lineEnd = lineEndValue ? Number.parseInt(lineEndValue, 10) : undefined;
  if (!Number.isFinite(line)) return null;
  return { path: decodeURIComponent(pathPart), line, lineEnd: Number.isFinite(lineEnd) ? lineEnd : undefined };
}

function parseWorkspaceFileHref(href: string, workspacePath: string): FileReference | null {
  if (/^(?:https?|mailto|tel):/i.test(href)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(href);
  } catch {
    decoded = href;
  }
  const match = decoded.trim().match(/^(.+?)(?::(\d+)(?:-(\d+))?|#L(\d+)(?:-L?(\d+))?)?$/);
  if (!match) return null;
  let path = (match[1] ?? "").replaceAll("\\", "/").replace(/^\.\//, "");
  const normalizedWorkspace = normalizeWorkspacePath(workspacePath).replaceAll("\\", "/").replace(/\/+$/, "");
  if (path.toLowerCase().startsWith(`${normalizedWorkspace.toLowerCase()}/`)) {
    path = path.slice(normalizedWorkspace.length + 1);
  }
  if (!isSafeRelativeFilePath(path) || !looksLikeFilePath(path)) return null;
  const line = Number.parseInt(match[2] ?? match[4] ?? "1", 10);
  const lineEndValue = match[3] ?? match[5];
  const lineEnd = lineEndValue ? Number.parseInt(lineEndValue, 10) : undefined;
  return { path, line, lineEnd };
}

function looksLikeFilePath(targetPath: string) {
  return /(?:^|\/)[A-Za-z0-9_.-]+\.[A-Za-z0-9]+$/.test(targetPath);
}

function FileReferencePanel({
  reference,
  workspacePath,
  onClose
}: {
  reference: ActiveFileReference;
  workspacePath: string;
  onClose: () => void;
}) {
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const lines = reference.content.split(/\r?\n/);
  const lineEnd = reference.lineEnd ?? reference.line;
  useEffect(() => {
    const target = lineRefs.current.get(reference.line);
    target?.scrollIntoView({ block: "center" });
  }, [reference.path, reference.line, reference.status]);

  async function handleOpenInVsCode() {
    if (!workspacePath) return;
    const workspaceRoot = workspacePath.replaceAll("\\", "/").replace(/\/$/, "");
    const absolutePath = `${workspaceRoot}/${reference.path}`;
    try {
      await openExternalTarget(`vscode://file/${encodeURI(absolutePath)}:${reference.line}`);
    } catch {
      await navigator.clipboard.writeText(`${reference.path}:${reference.line}`);
    }
  }

  return (
    <aside className="file-reference-panel">
      <div className="file-reference-backdrop" onClick={onClose} />
      <section className="file-reference-drawer">
        <div className="drawer-header">
          <div>
            <strong>{reference.path}</strong>
            <span>
              {reference.status === "ready"
                ? `Line ${reference.line}${reference.lineEnd ? `-${reference.lineEnd}` : ""}`
                : reference.status === "loading"
                  ? "Loading file preview..."
                  : "Preview failed"}
            </span>
          </div>
          <div className="file-reference-actions">
            <button
              className="vscode-open-button"
              onClick={() => void handleOpenInVsCode()}
              title="Open this file in Visual Studio Code"
              type="button"
            >
              <Code2 size={15} />
              <span>VS Code</span>
            </button>
            <button className="frame-icon-button" onClick={onClose} title="Close file preview">
              <X size={16} />
            </button>
          </div>
        </div>

        {reference.status === "failed" ? (
          <div className="file-reference-error">{reference.error ?? "Could not open this file reference."}</div>
        ) : reference.status === "loading" ? (
          <div className="file-reference-loading">Opening file inside Hivo...</div>
        ) : (
          <div className="file-reference-code" role="region" aria-label={`${reference.path} preview`}>
            {lines.map((line, index) => {
              const lineNumber = index + 1;
              const highlighted = lineNumber >= reference.line && lineNumber <= lineEnd;
              return (
                <div
                  key={`${reference.path}-${lineNumber}`}
                  ref={(node) => {
                    if (node) lineRefs.current.set(lineNumber, node);
                    else lineRefs.current.delete(lineNumber);
                  }}
                  className={`file-reference-line ${highlighted ? "highlighted" : ""}`}
                >
                  <span className="file-reference-line-number">{lineNumber}</span>
                  <code>{line || " "}</code>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}

function FileExplorerPanel({
  project,
  filter,
  onFilterChange,
  tree,
  expandedDirs,
  onToggleDir,
  onOpenFile,
  onClose,
  onBack
}: {
  project: FileExplorerProject;
  filter: string;
  onFilterChange: (value: string) => void;
  tree: FileTreeNode[];
  expandedDirs: string[];
  onToggleDir: (targetPath: string) => void;
  onOpenFile: (targetPath: string) => void;
  onClose: () => void;
  onBack?: () => void;
}) {
  return (
    <aside className="file-reference-panel">
      <div className="file-reference-backdrop" onClick={onClose} />
      <section className="file-reference-drawer file-explorer-drawer">
        <div className="drawer-header">
          
          <div>
            <strong>{project.name}</strong>
            <span>{project.path}</span>
          </div>
          <div className="file-reference-actions">
            <button className="frame-icon-button" onClick={onClose} title="Close file explorer" type="button">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="file-explorer-toolbar">
          <input
            value={filter}
            onChange={(event) => onFilterChange(event.target.value)}
            placeholder="Filter files..."
          />
        </div>

        <div className="file-explorer-tree" role="tree" aria-label={`${project.name} files`}>
          {tree.length ? (
            tree.map((node) => (
              <FileTreeNodeRow
                key={node.key}
                node={node}
                depth={0}
                expandedDirs={expandedDirs}
                onToggleDir={onToggleDir}
                onOpenFile={onOpenFile}
              />
            ))
          ) : (
            <div className="file-reference-loading">No files match this filter.</div>
          )}
        </div>
      </section>
    </aside>
  );
}

function FileTreeNodeRow({
  node,
  depth,
  expandedDirs,
  onToggleDir,
  onOpenFile
}: {
  node: FileTreeNode;
  depth: number;
  expandedDirs: string[];
  onToggleDir: (targetPath: string) => void;
  onOpenFile: (targetPath: string) => void;
}) {
  const expanded = node.isDir && expandedDirs.includes(node.path);
  return (
    <div className="file-tree-node">
      <button
        className={`file-tree-row ${node.isDir ? "is-directory" : "is-file"}`}
        style={{ paddingLeft: `${12 + depth * 18}px` }}
        onClick={() => (node.isDir ? onToggleDir(node.path) : onOpenFile(node.path))}
        title={node.path}
        type="button"
      >
        {node.isDir ? (expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <span className="file-tree-spacer" />}
        {node.isDir ? <FolderOpen size={14} /> : <FileText size={14} />}
        <span>{node.name}</span>
      </button>
      {node.isDir && expanded
        ? node.children.map((child) => (
          <FileTreeNodeRow
            key={child.key}
            node={child}
            depth={depth + 1}
            expandedDirs={expandedDirs}
            onToggleDir={onToggleDir}
            onOpenFile={onOpenFile}
          />
        ))
        : null}
    </div>
  );
}

function CurrentStepCard({
  session,
  currentStep,
  canReconnect,
  onOpenActivity
}: {
  session: AgentRuntimeSession;
  currentStep: ActivityStreamItem;
  canReconnect: boolean;
  onOpenActivity: () => void;
}) {
  return (
    <section className={`thread-status-row ${currentStep.status}`}>
      <div className="thread-status-head">
        <div className={`thread-status-dot ${currentStep.status}`} />
        <div>
          <strong>{currentStep.title}</strong>
          <span>{currentStep.summary}</span>
        </div>
      </div>
      <div className="thread-status-meta">
        <span>{humanizeRuntimeStatus(session.status)}</span>
        <span>{humanizeLifecycleStage(session.lifecycleStage)}</span>
        <span>{humanizeRunMode(session.runMode)}</span>
        <span>{describeVerificationState(session)}</span>
      </div>
      <div className="command-actions">
        <button onClick={onOpenActivity}>{canReconnect ? "Open details" : "Show details"}</button>
      </div>
    </section>
  );
}

function PrimaryActionCard({
  session,
  onOpenActivity,
  onOpenPreview,
  onQuickReply,
  onRunPendingCommands
}: {
  session: AgentRuntimeSession;
  onOpenActivity: () => void;
  onOpenPreview: () => void;
  onQuickReply: (message: string) => void | Promise<void>;
  onRunPendingCommands: () => void;
}) {
  if (session.nextAction?.kind === "clarify_plan") {
    return (
      <PlanClarificationCard
        message={session.nextAction.message}
        options={session.nextAction.options}
        allowCustom={session.nextAction.allowCustom}
        onQuickReply={onQuickReply}
      />
    );
  }

  if (session.nextAction?.kind === "confirm_plan") {
    return (
      <ActionCard
        title="Plan mode ready"
        message={session.nextAction.message}
        actions={
          <>
            <button onClick={() => void onQuickReply("Proceed with implementation.")}>Implement plan</button>
            <button onClick={() => void onQuickReply("Hold the plan for now.")}>Dismiss</button>
            <button onClick={onOpenActivity}>Review plan</button>
          </>
        }
      />
    );
  }

  if (session.nextAction?.kind === "confirm_preview") {
    return (
      <ActionCard
        title="Preview launch still pending"
        message={`${session.nextAction.message} Nothing has been launched yet.`}
        actions={
          <>
            <button onClick={() => void onQuickReply("Run it now.")}>Run it now</button>
            <button onClick={() => void onQuickReply("Show me the results first.")}>Show results</button>
            <button onClick={onOpenActivity}>Details</button>
          </>
        }
      />
    );
  }

  if (session.nextAction?.kind === "preview_ready") {
    return (
      <ActionCard
        title="Preview available"
        message={`${session.nextAction.message} Opening it remains an explicit operator action.`}
        actions={
          <>
            <button onClick={onOpenPreview}>
              <Globe size={14} />
              Open preview
            </button>
            <button onClick={onOpenActivity}>Details</button>
          </>
        }
      />
    );
  }

  if (session.nextAction?.kind === "approve_commands") {
    return (
      <ActionCard
        title="Run command"
        message={`${session.nextAction.message} Command output will stream back into the run state after Rust execution.`}
        actions={
          <>
            <button onClick={onRunPendingCommands}>
              <Play size={14} />
              Run in Rust
            </button>
            <button onClick={onOpenActivity}>Details</button>
          </>
        }
      />
    );
  }

  if (session.nextAction?.kind === "await_baseline_command") {
    return (
      <ActionCard
        title="Baseline test command"
        message={session.nextAction.message}
        actions={
          <>
            <button onClick={onRunPendingCommands}>
              <Play size={14} />
              Run in Rust
            </button>
            <button onClick={onOpenActivity}>Details</button>
          </>
        }
      />
    );
  }

  return null;
}

function PlanClarificationCard({
  message,
  options,
  allowCustom,
  onQuickReply
}: {
  message: string;
  options: Array<{ id: string; label: string; prompt: string }>;
  allowCustom?: boolean;
  onQuickReply: (message: string) => void | Promise<void>;
}) {
  const [customValue, setCustomValue] = useState("");
  return (
    <ActionCard
      title="Plan mode question"
      message={message}
      actions={
        <div className="plan-clarification-actions">
          {options.map((option) => (
            <button key={option.id} onClick={() => void onQuickReply(option.prompt)}>
              {option.label}
            </button>
          ))}
          {allowCustom ? (
            <div className="plan-clarification-custom">
              <input
                value={customValue}
                onChange={(event) => setCustomValue(event.target.value)}
                placeholder="Write your own direction..."
              />
              <button
                onClick={() => {
                  if (!customValue.trim()) return;
                  void onQuickReply(customValue.trim());
                  setCustomValue("");
                }}
              >
                Send
              </button>
            </div>
          ) : null}
        </div>
      }
    />
  );
}

type ThoughtChainStatus = AgentRuntimeSwarmNode["status"];

type ThoughtChainRow = {
  id: string;
  title: string;
  subtitle: string;
  summary: string;
  prompt?: string;
  status: ThoughtChainStatus;
  thoughtCount: number;
  fileNames: string[];
  commandCount: number;
  children: ThoughtChainRow[];
};

function RecursiveThoughtChain({
  session,
  onOpenActivity
}: {
  session: AgentRuntimeSession;
  onOpenActivity: () => void;
}) {
  const activityProjection = getRunActivityProjection(session);
  const rows = useMemo(() => buildThoughtChainRows(session), [
    session.commandExecutions,
    session.commandRequests,
    session.id,
    session.progressEvents,
    session.recursiveSwarmRunState,
    session.status,
    session.swarmState
  ]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  if (!rows.length) return null;

  const active = Boolean(activityProjection?.ephemeralStatus)
    || session.status === "running"
    || hasActiveThoughtRows(rows);
  const visibleRows = flattenThoughtRows(rows, expandedIds).slice(0, 14);
  const hiddenCount = Math.max(0, countThoughtRows(rows, 96) - visibleRows.length);
  const liveLabel = activityProjection?.ephemeralStatus?.text ?? (active ? "Thinking..." : "Chain settled.");

  function toggleRow(rowId: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }

  return (
    <section className="thought-chain-panel" aria-label="Recursive thought and action chain">
      <div className="thought-chain-header">
        <div>
          <strong>Thought chain</strong>
          <span>Recursive parent agents add child tasks, prompts, and actions as they run.</span>
        </div>
        <button className="activity-link" onClick={onOpenActivity} type="button">Details</button>
      </div>
      <div className="thought-chain-list">
        {visibleRows.map(({ row, depth }) => {
          const expanded = expandedIds.has(row.id);
          const hasChildren = row.children.length > 0;
          return (
            <div
              key={row.id}
              className={`thought-chain-node ${row.status}`}
              style={{ "--thought-depth": depth } as CSSProperties}
            >
              <button
                className="thought-chain-row"
                onClick={() => hasChildren ? toggleRow(row.id) : undefined}
                type="button"
                aria-expanded={hasChildren ? expanded : undefined}
              >
                {hasChildren ? (
                  expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />
                ) : (
                  <span className="thought-chain-spacer" />
                )}
                <span className={`thought-chain-status ${row.status}`} />
                <span className="thought-chain-copy">
                  <strong>{formatThoughtMetricLabel(row)}</strong>
                  <small>{row.subtitle}</small>
                </span>
              </button>
              {expanded ? (
                <div className="thought-chain-detail">
                  <p>{row.summary}</p>
                  {row.prompt ? <pre>{truncateThoughtText(row.prompt, 900)}</pre> : null}
                  <div className="thought-chain-tags">
                    {row.fileNames.slice(0, 4).map((file) => <span key={file}>{file}</span>)}
                    {row.fileNames.length > 4 ? <span>+{row.fileNames.length - 4} file(s)</span> : null}
                    {row.children.length ? <span>{row.children.length} child node(s)</span> : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
        {hiddenCount ? <div className="thought-chain-more">+{hiddenCount} more node(s) in the tree</div> : null}
        <div className={`thought-chain-live-row ${active ? "running" : "completed"}`}>
          <span><Bot size={14} /></span>
          <small>{liveLabel}</small>
        </div>
      </div>
    </section>
  );
}

function buildThoughtChainRows(session: AgentRuntimeSession): ThoughtChainRow[] {
  const activityProjection = getRunActivityProjection(session);
  if (activityProjection?.durableRows.length) {
    return activityProjection.durableRows.slice(-12).map((row) => ({
      id: `activity:${row.id}`,
      title: row.title,
      subtitle: row.kind.replaceAll("_", " "),
      summary: row.summary,
      status: mapActivityStatusToThoughtStatus(row.status),
      thoughtCount: row.kind === "thought" || row.kind === "split" ? 1 : 0,
      fileNames: [],
      commandCount: row.kind === "command" ? 1 : 0,
      children: []
    }));
  }
  const recursiveTree = session.recursiveSwarmRunState?.tree;
  if (recursiveTree?.nodes?.length) {
    if (recursiveTree.nodes.length > 80) {
      return buildCompactThoughtRowsFromNodes(session, recursiveTree.nodes);
    }
    const byParent = new Map<string, AgentRuntimeSwarmNode[]>();
    const byId = new Map(recursiveTree.nodes.map((node) => [node.id, node]));
    for (const node of recursiveTree.nodes) {
      if (!node.parentId) continue;
      const children = byParent.get(node.parentId) ?? [];
      children.push(node);
      byParent.set(node.parentId, children);
    }
    for (const children of byParent.values()) {
      children.sort(compareThoughtNodes);
    }
    const root = byId.get(recursiveTree.rootId) ?? recursiveTree.nodes[0];
    if (root) {
      return [buildThoughtRowFromNode(session, root, byParent, new Set(), true)];
    }
  }
  const swarm = session.swarmState;
  if (swarm?.nodes.length) {
    if (swarm.nodes.length > 80) {
      return buildCompactThoughtRowsFromNodes(session, swarm.nodes);
    }
    const byParent = new Map<string, AgentRuntimeSwarmNode[]>();
    const byId = new Map(swarm.nodes.map((node) => [node.id, node]));
    for (const node of swarm.nodes) {
      if (!node.parentId) continue;
      const children = byParent.get(node.parentId) ?? [];
      children.push(node);
      byParent.set(node.parentId, children);
    }
    for (const children of byParent.values()) {
      children.sort(compareThoughtNodes);
    }
    const root = byId.get(swarm.rootId) ?? swarm.nodes[0];
    if (root) {
      return [buildThoughtRowFromNode(session, root, byParent, new Set(), true)];
    }
  }
  return session.progressEvents.slice(-8).map((event) => ({
    id: `progress:${event.id}`,
    title: event.taskTitle ?? event.stage.replaceAll("_", " "),
    subtitle: event.agentName ? `${event.agentName} | ${event.stage}` : event.stage.replaceAll("_", " "),
    summary: event.summary,
    status: mapProgressStatusToThoughtStatus(event.status),
    thoughtCount: 1,
    fileNames: event.targetFiles,
    commandCount: /command/i.test(`${event.taskTitle ?? ""} ${event.summary}`) ? 1 : 0,
    children: []
  }));
}

function buildThoughtRowFromNode(
  session: AgentRuntimeSession,
  node: AgentRuntimeSwarmNode,
  byParent: Map<string, AgentRuntimeSwarmNode[]>,
  seen: Set<string>,
  root = false
): ThoughtChainRow {
  if (seen.has(node.id)) {
    return {
      id: node.id,
      title: node.name,
      subtitle: `${node.name} | ${node.role}`,
      summary: "Cycle detected while projecting the recursive chain.",
      status: "blocked",
      thoughtCount: 1,
      fileNames: [],
      commandCount: 0,
      children: []
    };
  }
  const nextSeen = new Set(seen);
  nextSeen.add(node.id);
  const childNodes = byParent.get(node.id) ?? [];
  const children = childNodes.map((child) => buildThoughtRowFromNode(session, child, byParent, nextSeen));
  const descendantRows = collectThoughtDescendants(children);
  const fileNames = uniqueThoughtValues([
    ...node.targetFiles,
    ...node.changedFiles,
    ...node.ownedPaths,
    ...descendantRows.flatMap((row) => row.fileNames)
  ]);
  const directThoughtCount = isThoughtAgentNode(node) ? 1 : 0;
  const thoughtCount = Math.max(1, directThoughtCount + descendantRows.filter((row) => row.thoughtCount > 0).length);
  const commandCount = root ? session.commandRequests.length + session.commandExecutions.length : commandCountForNode(session, node);
  return {
    id: node.id,
    title: node.name,
    subtitle: `${node.name} | ${node.role} | ${humanizeSwarmNodeStatus(node.status)}`,
    summary: node.currentAction ?? node.summary ?? node.objective,
    prompt: node.taskPrompt ?? node.prompt,
    status: node.status,
    thoughtCount,
    fileNames,
    commandCount,
    children
  };
}

function flattenThoughtRows(rows: ThoughtChainRow[], expandedIds: Set<string>, depth = 0): Array<{ row: ThoughtChainRow; depth: number }> {
  const result: Array<{ row: ThoughtChainRow; depth: number }> = [];
  for (const row of rows) {
    result.push({ row, depth });
    if (expandedIds.has(row.id)) {
      result.push(...flattenThoughtRows(row.children, expandedIds, depth + 1));
    }
  }
  return result;
}

function collectThoughtDescendants(rows: ThoughtChainRow[]): ThoughtChainRow[] {
  return rows.flatMap((row) => [row, ...collectThoughtDescendants(row.children)]);
}

function countThoughtRows(rows: ThoughtChainRow[], cap = Number.POSITIVE_INFINITY): number {
  let count = 0;
  const stack = [...rows];
  while (stack.length && count < cap) {
    const row = stack.pop()!;
    count += 1;
    stack.push(...row.children);
  }
  return count;
}

function formatThoughtMetricLabel(row: ThoughtChainRow) {
  const parts = [`Thought ${Math.max(1, row.thoughtCount)} time(s)`];
  if (row.fileNames.length) parts.push(`Viewed ${row.fileNames.length} file(s)`);
  if (row.commandCount) parts.push(`Ran ${row.commandCount} command(s)`);
  return parts.join(", ");
}

function compareThoughtNodes(left: AgentRuntimeSwarmNode, right: AgentRuntimeSwarmNode) {
  return thoughtStatusRank(left.status) - thoughtStatusRank(right.status)
    || thoughtKindRank(left.kind) - thoughtKindRank(right.kind)
    || left.name.localeCompare(right.name)
    || left.id.localeCompare(right.id);
}

function thoughtStatusRank(status: ThoughtChainStatus) {
  if (status === "running") return 0;
  if (status === "queued") return 1;
  if (status === "blocked" || status === "failed") return 2;
  if (status === "idle") return 3;
  return 4;
}

function thoughtKindRank(kind: AgentRuntimeSwarmNode["kind"]) {
  if (kind === "root") return 0;
  if (kind === "group") return 1;
  if (kind === "coordinator" || kind === "splitter") return 2;
  if (kind === "worker" || kind === "specialist" || kind === "executor" || kind === "task_agent") return 3;
  if (kind === "collector" || kind === "aggregator") return 4;
  if (kind === "gate" || kind === "goal_keeper") return 5;
  return 6;
}

function isThoughtAgentNode(node: AgentRuntimeSwarmNode) {
  return node.kind !== "group" && node.kind !== "work_item" && node.kind !== "gate";
}

function commandCountForNode(session: AgentRuntimeSession, node: AgentRuntimeSwarmNode) {
  const needles = [node.id, node.name, node.role, ...node.workItemRefs].filter(Boolean).map((value) => value.toLowerCase());
  if (!needles.length) return 0;
  const records = [...session.commandRequests, ...session.commandExecutions];
  return records.filter((record) => {
    const haystack = [
      "command" in record ? String(record.command) : "",
      "reason" in record ? String(record.reason) : "",
      "message" in record ? String(record.message ?? "") : ""
    ].join(" ").toLowerCase();
    return needles.some((needle) => haystack.includes(needle));
  }).length;
}

function mapProgressStatusToThoughtStatus(status: AgentRuntimeSession["progressEvents"][number]["status"]): ThoughtChainStatus {
  if (status === "completed") return "completed";
  if (status === "blocked") return "blocked";
  if (status === "failed") return "failed";
  if (status === "queued") return "queued";
  return "running";
}

function mapActivityStatusToThoughtStatus(status: NonNullable<NonNullable<AgentRuntimeSession["swarmState"]>["activityProjection"]>["durableRows"][number]["status"]): ThoughtChainStatus {
  if (status === "completed") return "completed";
  if (status === "blocked") return "blocked";
  if (status === "failed") return "failed";
  if (status === "queued") return "queued";
  return "running";
}

function getRunActivityProjection(session: AgentRuntimeSession) {
  return session.swarmState?.activityProjection ?? session.recursiveSwarmRunState?.activityProjection;
}

function hasActiveThoughtRows(rows: ThoughtChainRow[]) {
  const stack = [...rows];
  let visited = 0;
  while (stack.length && visited < 80) {
    const row = stack.pop()!;
    visited += 1;
    if (row.status === "queued" || row.status === "running" || row.status === "idle") return true;
    stack.push(...row.children);
  }
  return false;
}

function buildCompactThoughtRowsFromNodes(session: AgentRuntimeSession, nodes: AgentRuntimeSwarmNode[]): ThoughtChainRow[] {
  const ranked = [...nodes]
    .sort(compareThoughtNodes)
    .slice(0, 12);
  const totalFiles = uniqueThoughtValues(nodes.flatMap((node) => [...node.targetFiles, ...node.changedFiles, ...node.ownedPaths]));
  return ranked.map((node, index) => ({
    id: `compact:${node.id}`,
    title: node.name,
    subtitle: `${node.name} | ${node.role} | ${humanizeSwarmNodeStatus(node.status)}`,
    summary: node.currentAction ?? node.summary ?? node.objective,
    prompt: node.taskPrompt ?? node.prompt,
    status: node.status,
    thoughtCount: index === 0 ? Math.max(1, nodes.filter(isThoughtAgentNode).length) : 1,
    fileNames: index === 0 ? totalFiles : uniqueThoughtValues([...node.targetFiles, ...node.changedFiles, ...node.ownedPaths]),
    commandCount: index === 0 ? session.commandRequests.length + session.commandExecutions.length : commandCountForNode(session, node),
    children: []
  }));
}

function humanizeSwarmNodeStatus(status: ThoughtChainStatus) {
  if (status === "completed") return "Done";
  return status.replaceAll("_", " ");
}

function truncateThoughtText(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 3).trimEnd()}...` : value;
}

function uniqueThoughtValues(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function InlineAgentOverview({
  agents,
  onOpenActivity
}: {
  agents: AgentSidePanelAgentView[];
  onOpenActivity: () => void;
}) {
  const visibleAgents = agents.slice(0, 4);
  const extraCount = Math.max(0, agents.length - visibleAgents.length);
  return (
    <section className="inline-agent-overview">
      <div className="inline-agent-overview-header">
        <strong>Working team</strong>
        <button className="activity-link" onClick={onOpenActivity}>Open side panel</button>
      </div>
      <div className="inline-agent-chip-row">
        {visibleAgents.map((agent) => (
          <div key={agent.id} className={`inline-agent-chip ${agent.status}`}>
            <div className="inline-agent-chip-top">
              <strong>{agent.name}</strong>
              <span>{humanizeAgentStatus(agent.status)}</span>
            </div>
            <small>{agent.currentAction}</small>
          </div>
        ))}
        {extraCount > 0 ? <div className="inline-agent-chip more">+{extraCount} more</div> : null}
      </div>
    </section>
  );
}

function InlineActivityFeed({ items }: { items: ActivityStreamItem[] }) {
  if (!items.length) return null;
  return (
    <section className="inline-activity-feed">
      {items.map((item) => (
        <div key={item.id} className={`inline-activity-row ${item.status}`}>
          <div className={`inline-activity-dot ${item.status}`} />
          <div>
            <strong>{item.title}</strong>
            <span>{item.summary}</span>
          </div>
        </div>
      ))}
    </section>
  );
}

export function TurnFileRows({ session, messageIndex, onOpen }: { session: AgentRuntimeSession; messageIndex: number; onOpen: (path: string) => void }) {
  const { t } = useLocale();
  const messages = session.messages;
  // Only the last assistant message of a turn lists that turn's files.
  const nextUserIndex = messages.findIndex((item, i) => i > messageIndex && item.role === "user");
  const turnEndIndex = nextUserIndex === -1 ? messages.length : nextUserIndex;
  const lastAssistantInTurn = messages.map((item, i) => (i > messageIndex - 1 && i < turnEndIndex && item.role === "assistant" ? i : -1)).filter((i) => i >= 0).at(-1);
  if (lastAssistantInTurn !== messageIndex) return null;
  let startIndex = messageIndex;
  while (startIndex > 0 && messages[startIndex].role !== "user") startIndex--;
  const turnStart = messages[startIndex].role === "user" ? messages[startIndex].createdAt : "";
  const turnEnd = nextUserIndex === -1 ? undefined : messages[nextUserIndex].createdAt;
  const files = filesForTurn(session.patchProposals, turnStart, turnEnd);
  if (!files.length) return null;
  return (
    <div className="thread-files" aria-label={t("Files from this reply")}>
      {files.map((file) => (
        <div className="thread-file-row" key={file.path}>
          <FileCode2 size={16} strokeWidth={1.8} />
          <span className="tf-name" title={file.path}>{file.path.split("/").at(-1)}</span>
          {file.added !== undefined && file.removed !== undefined ? <span className="tf-meta">+{file.added} −{file.removed}</span> : null}
          <button type="button" onClick={() => onOpen(file.path)}>{t("Open in panel")}</button>
        </div>
      ))}
    </div>
  );
}

function CompactPatchCallout({
  session,
  onOpenDiff
}: {
  session: AgentRuntimeSession;
  onOpenDiff: () => void;
}) {
  const proposal = session.patchProposals.at(-1);
  if (!proposal) return null;
  return (
    <section className="compact-review-bar">
      <div>
        <strong>{proposal.filesChanged.length} file {proposal.status === "applied" ? "changed" : "proposed"}</strong>
        <span>{formatPatchTotalsLabel(proposal.filesChanged.length)} | {humanizePatchStatus(proposal.status)}</span>
      </div>
      <button onClick={onOpenDiff}>Review changes</button>
    </section>
  );
}

function CompactCommandCallout({
  session,
  onOpenActivity
}: {
  session: AgentRuntimeSession;
  onOpenActivity: () => void;
}) {
  const latestExecution = session.commandExecutions.at(-1);
  const pendingRequest = !latestExecution ? session.commandRequests.at(-1) : null;
  if (!latestExecution && !pendingRequest) return null;

  if (latestExecution) {
    return (
      <section className={`thread-callout ${latestExecution.status === "failed" ? "failed" : "completed"}`}>
        <div className="thread-callout-header">
          <strong>{latestExecution.command}</strong>
          <span>{humanizeCommandResultStatus(latestExecution.status)}{typeof latestExecution.exitCode === "number" ? ` | exit ${latestExecution.exitCode}` : ""}</span>
        </div>
        <p>{latestExecution.diagnosis?.summary ?? latestExecution.message ?? describeCommandExecutionProvenance(latestExecution)}</p>
        {latestExecution.diagnosis?.nextStep ? <small>{latestExecution.diagnosis.nextStep}</small> : null}
      </section>
    );
  }

  return (
    <section className="thread-callout running">
      <div className="thread-callout-header">
        <strong>{pendingRequest?.command}</strong>
        <span>{humanizeCommandRequestStatus(pendingRequest?.status ?? "requested")}</span>
      </div>
      <p>{pendingRequest?.reason}</p>
      <div className="command-actions">
        <button onClick={onOpenActivity}>Show command details</button>
      </div>
    </section>
  );
}

function CompactOutcomeCallout({
  session,
  onOpenPreview,
  onOpenFileReference
}: {
  session: AgentRuntimeSession;
  onOpenPreview: () => void;
  onOpenFileReference: (reference: FileReference) => void | Promise<void>;
}) {
  // PrimaryActionCard already provides the only Open Preview action.
  if (session.nextAction?.kind === "preview_ready") return null;

  if (session.status === "completed" && session.runSummary?.summary) {
    const latestAssistantMessage = [...session.messages].reverse().find((message) => message.role === "assistant")?.content ?? "";
    if (isProbablyDuplicateOutcomeSummary(session.runSummary.summary, latestAssistantMessage)) {
      return null;
    }
    return (
      <section className="studio-outcome-inline completed">
        <div className="thread-callout-header">
          <strong>Run summary</strong>
          <span>{describeVerificationState(session)}</span>
        </div>
        <MessageMarkdown text={session.runSummary.summary} workspacePath={session.workspacePath} onOpenFileReference={onOpenFileReference} />
      </section>
    );
  }

  if ((session.status === "blocked" || session.status === "failed") && session.runSummary?.summary) {
    return (
      <section className={`studio-outcome-inline ${session.status === "failed" ? "failed" : "blocked"}`}>
        <div className="thread-callout-header">
          <strong>{session.status === "failed" ? "Needs review" : "Needs attention"}</strong>
          <span>{humanizeRuntimeStatus(session.status)}</span>
        </div>
        <p>{session.runSummary.summary}</p>
      </section>
    );
  }

  return null;
}

function isProbablyDuplicateOutcomeSummary(summary: string, latestAssistantMessage: string) {
  const left = normalizeOutcomeSummaryText(summary);
  const right = normalizeOutcomeSummaryText(latestAssistantMessage);
  if (!left || !right) return false;
  if (left === right) return true;
  const sharedPrefixLength = Math.min(180, left.length, right.length);
  if (sharedPrefixLength < 80) return false;
  const leftPrefix = left.slice(0, sharedPrefixLength);
  const rightPrefix = right.slice(0, sharedPrefixLength);
  return left.includes(rightPrefix) || right.includes(leftPrefix);
}

function normalizeOutcomeSummaryText(value: string) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_#|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function ProgressHoverRail({
  open,
  currentStep,
  items,
  session,
  onMouseEnter,
  onMouseLeave,
  onOpenPreview,
  onOpenActivity,
  onRunPendingCommands
}: {
  open: boolean;
  currentStep: ActivityStreamItem;
  items: ActivityStreamItem[];
  session: AgentRuntimeSession | null;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onOpenPreview: () => void;
  onOpenActivity: () => void;
  onRunPendingCommands: () => void;
}) {
  const title = currentStep.status === "completed" ? "Finished" : "Working now";
  const visibleItems = [...items].reverse();
  const nextStep = session ? describeNextProgressStep(session, currentStep) : currentStep.nextStepTitle;
  return (
    <div className="progress-rail-shell">
      <div className="progress-rail-hotzone" aria-hidden="true" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} />
      <aside className={`progress-rail ${open ? "open" : ""}`} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        <div className="progress-rail-header">
          <strong>{title}</strong>
          <span>{currentStep.title}</span>
        </div>
        <p className="progress-rail-summary">{currentStep.summary}</p>
        {nextStep ? <p className="progress-rail-next">{currentStep.nextLabel ?? "Next"}: {nextStep}</p> : null}
        <div className="progress-rail-list">
          {visibleItems.map((item) => (
            <div key={item.id} className={`progress-rail-item ${item.status}`}>
              <span className={`progress-rail-icon ${item.status}`} />
              <div>
                <strong>{item.title}</strong>
                <span>{item.summary}</span>
                {item.targetFiles?.length ? <small>{item.targetFiles.slice(0, 3).join(", ")}</small> : null}
              </div>
            </div>
          ))}
        </div>
        <div className="progress-rail-actions">
          {session?.nextAction?.kind === "preview_ready" ? (
            <button onClick={onOpenPreview}>Open preview</button>
          ) : session?.nextAction?.kind === "approve_commands" ? (
            <button onClick={onRunPendingCommands}>Approve</button>
          ) : null}
          <button onClick={onOpenActivity}>Show details</button>
        </div>
      </aside>
    </div>
  );
}

function LiveProgressDrawer({ session }: { session: AgentRuntimeSession }) {
  const events = session.progressEvents;
  if (!events.length) {
    return (
      <div className="timeline-list drawer-progress-list">
        <div className="timeline-item running">
          <span className="timeline-dot" />
          <div>
            <strong>Starting local run</strong>
            <span>Starting local run...</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="timeline-list drawer-progress-list">
      {events.map((event) => (
        <div key={event.id} className={`timeline-item ${event.status}`}>
          <span className="timeline-dot" />
          <div>
            <strong>{event.taskTitle ?? event.stage}</strong>
            <span>
              {event.agentName ? `${event.agentName} | ` : ""}
              {event.summary}
            </span>
            <small>
              {event.stage}
              {event.targetFiles.length ? ` | ${event.targetFiles.slice(0, 4).join(", ")}` : ""}
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}

function AgentIconRow({
  agents,
  selectedAgentId,
  panelOpen,
  onSelectAgent
}: {
  agents: AgentSidePanelAgentView[];
  selectedAgentId: string;
  panelOpen: boolean;
  onSelectAgent: (agentId: string) => void;
}) {
  return (
    <div className="agent-icon-row">
      {agents.map((agent) => (
        <button
          key={agent.id}
          className={`agent-icon-button ${panelOpen && selectedAgentId === agent.id ? "selected" : ""} ${agent.status}`}
          onClick={() => onSelectAgent(agent.id)}
          title={`${agent.name} | ${agent.role} | ${humanizeAgentStatus(agent.status)}`}
          type="button"
        >
          <span className="agent-icon-ring" style={{ "--agent-color": agent.color } as CSSProperties}>
            <Bot size={13} />
          </span>
        </button>
      ))}
    </div>
  );
}

function AgentPanelOverlay({
  agents,
  backgroundJobs,
  selectedAgentId,
  onSelectAgent,
  onOpenDiff,
  onClose,
  onBack,
  backLabel
}: {
  agents: AgentSidePanelAgentView[];
  backgroundJobs: AgentRuntimeSession["backgroundJobs"];
  selectedAgentId: string;
  onSelectAgent: (agentId: string) => void;
  onOpenDiff: () => void;
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const selectedAgent = agents.find((agent) => agent.id === selectedAgentId) ?? agents[0];
  const updates = selectedAgent ? buildAgentPanelUpdates(selectedAgent) : [];
  return (
    <aside className="agent-panel-overlay">
      <div className="agent-panel-backdrop" onClick={onClose} />
      <section className="activity-drawer agent-side-panel">
        <div className="agent-side-panel-header">
          
          <div>
            <strong>Agents</strong>
            <span>{agents.length} active worker{agents.length === 1 ? "" : "s"}</span>
          </div>
          <div className="agent-side-panel-actions">
            <button className="activity-link" onClick={onOpenDiff}>Review changes</button>
            <button className="frame-icon-button" onClick={onClose} title="Close agent panel">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="agent-side-tab-row">
          {agents.map((agent) => (
            <button
              key={agent.id}
              className={`agent-side-tab ${selectedAgent?.id === agent.id ? "selected" : ""} ${agent.status}`}
              onClick={() => onSelectAgent(agent.id)}
              type="button"
              title={`${agent.name} | ${humanizeAgentStatus(agent.status)}`}
            >
              <span className="agent-side-color" style={{ "--agent-color": agent.color } as CSSProperties} />
              <strong>{agent.name}</strong>
            </button>
          ))}
        </div>

        {selectedAgent ? (
          <div className="agent-side-thread">
            <div className="agent-side-summary">
              <strong>{selectedAgent.name}</strong>
              <span>{selectedAgent.role} | {selectedAgent.currentAction}</span>
            </div>
            <div className="agent-side-update-list">
              {updates.map((update) => (
                <div key={update.id} className={`agent-side-update ${update.status}`}>
                  <div className={`agent-side-status ${update.status}`} />
                  <div>
                    <strong>{update.title}</strong>
                    <span>{update.summary}</span>
                    {update.meta ? <small>{update.meta}</small> : null}
                  </div>
                </div>
              ))}
            </div>

            <div className="agent-side-footer">
              <span>{selectedAgent.diffLabel}</span>
              <span>{selectedAgent.commandsRun.length ? `Ran ${selectedAgent.commandsRun.length} command(s)` : "No commands yet"}</span>
            </div>

            <details className="agent-side-details">
              <summary>Show more</summary>
              <div className="agent-side-details-grid">
                <div>
                  <strong>Objective</strong>
                  <span>{selectedAgent.objective}</span>
                </div>
                <div>
                  <strong>Agent trace</strong>
                  <span>{selectedAgent.assignedPrompt ?? "Assigned prompt is not reported yet."}</span>
                </div>
                <div>
                  <strong>Tasks</strong>
                  <span>{selectedAgent.tasks.length ? selectedAgent.tasks.join(" | ") : "Not reported yet."}</span>
                </div>
                <div>
                  <strong>Target files</strong>
                  <span>{selectedAgent.targetFiles.length ? selectedAgent.targetFiles.join(", ") : "Not reported yet."}</span>
                </div>
                <div>
                  <strong>Changed files</strong>
                  <span>{selectedAgent.changedFiles.length ? selectedAgent.changedFiles.join(", ") : "Not reported yet."}</span>
                </div>
                <div>
                  <strong>Recent actions</strong>
                  <span>{selectedAgent.recentActions.length ? selectedAgent.recentActions.join(" | ") : "Not reported yet."}</span>
                </div>
              </div>
            </details>
          </div>
        ) : null}

        {backgroundJobs?.length ? (
          <section className="agent-background-jobs">
            <div className="drawer-section-title">Background jobs</div>
            {backgroundJobs.slice(-4).map((job) => (
              <div key={job.jobId} className="agent-side-update running">
                <div className="agent-side-status running" />
                <div>
                  <strong>{job.command}</strong>
                  <span>{job.status} | {job.cwd}</span>
                </div>
              </div>
            ))}
          </section>
        ) : null}
      </section>
    </aside>
  );
}

function RunHeaderCard({
  session,
  patchStats
}: {
  session: AgentRuntimeSession;
  patchStats: PatchChangeStats[];
}) {
  const totals = patchStats.reduce(
    (acc, file) => ({
      files: acc.files + 1,
      additions: acc.additions + (file.added ?? 0),
      deletions: acc.deletions + (file.removed ?? 0)
    }),
    { files: 0, additions: 0, deletions: 0 }
  );
  return (
    <section className="run-card run-header-card">
      <div className="run-card-header">
        <div>
          <strong>Run objective</strong>
          <span>{session.userPrompt}</span>
        </div>
      </div>
      <div className="header-metric-grid">
        <div><strong>Mode</strong><span>{humanizeRunMode(session.runMode)}</span></div>
        <div><strong>Lifecycle</strong><span>{humanizeLifecycleStage(session.lifecycleStage)}</span></div>
        <div><strong>Risk</strong><span>{inferSessionRisk(session)}</span></div>
        <div><strong>Changed</strong><span>{formatPatchTotalsLabel(totals.files, totals.additions, totals.deletions)}</span></div>
        <div><strong>Verification</strong><span>{describeVerificationState(session)}</span></div>
        <div><strong>Review</strong><span>{describeReviewReadiness(session)}</span></div>
      </div>
    </section>
  );
}

function ProgressChecklistCard({ session }: { session: AgentRuntimeSession }) {
  const phases = getDisplayRunPhases(session);
  return (
    <section className="run-card timeline-card">
      <div className="run-card-header">
        <div>
          <strong>Run checklist</strong>
          <span>Deep local work is shown as explicit phases instead of hidden turns.</span>
        </div>
      </div>
      <div className="timeline-list">
        {phases.map((phase) => (
          <div key={phase.id} className={`timeline-item ${phase.status === "active" ? "running" : phase.status}`}>
            <span className="timeline-dot" />
            <div>
              <strong>{humanizeRunPhase(phase.id)}</strong>
              <span>{phase.summary}</span>
              {typeof phase.evidenceCount === "number" ? <small>{phase.evidenceCount} evidence item(s)</small> : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function AgentStripCard({
  agents,
  selectedAgentId,
  onSelectAgent
}: {
  agents: AgentContractView[];
  selectedAgentId: string;
  onSelectAgent: (agentId: string) => void;
}) {
  if (!agents.length) return null;
  return (
    <section className="run-card">
      <div className="run-card-header">
        <div>
          <strong>Agent strip</strong>
          <span>Each chip reflects a real reported agent or the current local coordinator.</span>
        </div>
      </div>
      <div className="agent-strip">
        {agents.map((agent) => (
          <button
            key={agent.id}
            className={`agent-chip ${selectedAgentId === agent.id ? "selected" : ""} ${agent.status}`}
            onClick={() => onSelectAgent(agent.id)}
          >
            <strong>{agent.name}</strong>
            <span>{agent.role}</span>
            <small>{humanizeAgentStatus(agent.status)} | {agent.currentAction}</small>
            <small>{agent.diffLabel}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function AgentDetailCard({ agent }: { agent?: AgentContractView }) {
  if (!agent) return null;
  return (
    <section className="run-card">
      <div className="run-card-header">
        <div>
          <strong>{agent.name}</strong>
          <span>{agent.role}</span>
        </div>
      </div>
      <div className="agent-detail-grid">
        <div><strong>Objective</strong><span>{agent.objective}</span></div>
        <div><strong>Current action</strong><span>{agent.currentAction}</span></div>
        <div><strong>Owned paths</strong><span>{agent.ownedPaths.length ? agent.ownedPaths.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Forbidden paths</strong><span>{agent.forbiddenPaths.length ? agent.forbiddenPaths.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Allowed actions</strong><span>{agent.allowedActions.length ? agent.allowedActions.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Stop conditions</strong><span>{agent.stopConditions.length ? agent.stopConditions.join(" | ") : "Not reported yet."}</span></div>
        <div><strong>Integration notes</strong><span>{agent.integrationNotes.length ? agent.integrationNotes.join(" | ") : "Not reported yet."}</span></div>
        <div><strong>Changed files</strong><span>{agent.changedFiles.length ? agent.changedFiles.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Commands</strong><span>{agent.commandsRun.length ? agent.commandsRun.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Tests run</strong><span>{agent.testsRun.length ? agent.testsRun.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Decision refs</strong><span>{agent.decisionsMade.length ? agent.decisionsMade.join(", ") : "Not reported yet."}</span></div>
        <div><strong>Evidence refs</strong><span>{agent.evidenceRefs.length ? describeEvidenceRefs(agent.evidenceRefs) : "Not reported yet."}</span></div>
        <div><strong>Risk refs</strong><span>{agent.riskRefs.length ? describeRiskRefs(agent.riskRefs) : "Not reported yet."}</span></div>
        <div><strong>Risk</strong><span>{agent.riskLevel}</span></div>
        <div><strong>Blockers</strong><span>{agent.blockers.length ? agent.blockers.join(", ") : "None reported."}</span></div>
      </div>
      <div className="timeline-list compact-list">
        {agent.workJournal.length ? agent.workJournal.slice(-8).map((entry) => (
          <div className={`timeline-item ${mapJournalStatus(entry.status)}`} key={entry.id}>
            <span className="timeline-dot" />
            <div>
              <strong>{entry.title}</strong>
              <span>{entry.summary}</span>
              <small>{humanizeJournalKind(entry.kind)}{entry.filePath ? ` | ${entry.filePath}` : entry.command ? ` | ${entry.command}` : ""}</small>
            </div>
          </div>
        )) : (
          <div className="timeline-item running">
            <span className="timeline-dot" />
            <div><span>Not reported yet.</span></div>
          </div>
        )}
      </div>
    </section>
  );
}

function EvidenceLedgerCard({ records }: { records: DecisionRecord[] }) {
  if (!records.length) return null;
  return (
    <section className="run-card timeline-card">
      <div className="run-card-header">
        <div>
          <strong>Evidence ledger</strong>
          <span>Findings, decisions, and uncertainty are visible without exposing hidden chain-of-thought.</span>
        </div>
      </div>
      <div className="timeline-list">
        {records.slice(-8).map((record) => (
          <div className="timeline-item completed" key={record.id}>
            <span className="timeline-dot" />
            <div>
              <strong>{humanizeDecisionCategory(record.category)} | {record.createdByAgent}</strong>
              <span>{record.finding}</span>
              <small>Decision: {record.decision}</small>
              {record.createdByAgentId || record.linkedAgentIds?.length ? <small>Agent links: {[record.createdByAgentId, ...(record.linkedAgentIds ?? [])].filter(Boolean).join(", ")}</small> : null}
              <small>Evidence: {describeEvidenceRefs(record.evidenceRefs)} | Files: {record.linkedFiles.length ? record.linkedFiles.join(", ") : "none"}</small>
              {record.uncertainty ? <small>Uncertainty: {record.uncertainty}</small> : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ReviewGateCard({ session }: { session: AgentRuntimeSession }) {
  const gate = session.reviewGate;
  if (!gate) return null;
  return (
    <section className="run-card summary-card">
      <div className="run-card-header">
        <div>
          <strong>Review gate</strong>
          <span>{gate.summary}</span>
        </div>
      </div>
      <div className="summary-list">
        <div className="summary-line compact">Total diff: {formatPatchTotalsLabel(gate.totalFilesChanged, gate.totalAdditions, gate.totalDeletions)}</div>
        <div className="summary-line compact">Diff source: {humanizeDiffSource(gate.globalDiff?.source)}</div>
        <div className="summary-line compact">Reconciliation: {describeReconciliation(gate.reconciliation)}</div>
        <div className="summary-line compact">Recommendation: {humanizeReviewRecommendation(gate.recommendation)}</div>
        <div className="summary-line compact">Risky areas: {gate.riskyAreas.length ? gate.riskyAreas.join(", ") : "None reported."}</div>
        <div className="summary-line compact">Unresolved blockers: {gate.unresolvedBlockers.length ? gate.unresolvedBlockers.join(" | ") : "None."}</div>
        {gate.changesByAgent.length ? gate.changesByAgent.map((entry) => (
          <div className="summary-line compact" key={entry.agentName}>
            {entry.agentName}: {formatPatchTotalsLabel(entry.fileCount, entry.additions, entry.deletions)} | confidence: {humanizeAttributionConfidence(entry.confidence)}
          </div>
        )) : (
          <div className="summary-line compact">Agent attribution: Not reported yet.</div>
        )}
        {gate.sharedFiles?.length ? <div className="summary-line compact">Shared files: {gate.sharedFiles.map((file) => file.path).join(", ")}</div> : null}
        {gate.unattributedFiles?.length ? <div className="summary-line compact">Unattributed files: {gate.unattributedFiles.map((file) => file.path).join(", ")}</div> : null}
        {gate.reconciliation?.missingFiles.length ? <div className="summary-line compact">Missing after apply: {gate.reconciliation.missingFiles.join(", ")}</div> : null}
        {gate.reconciliation?.extraFiles.length ? <div className="summary-line compact">Extra after apply: {gate.reconciliation.extraFiles.join(", ")}</div> : null}
        {gate.reconciliation?.changedFilesWithDifferentStats.length ? <div className="summary-line compact">Different stats: {gate.reconciliation.changedFilesWithDifferentStats.map((file) => file.path).join(", ")}</div> : null}
        {gate.remainingUnknowns?.length ? <div className="summary-line compact">Unknowns: {gate.remainingUnknowns.join(" | ")}</div> : null}
        {gate.verificationChecks.length ? gate.verificationChecks.map((check) => (
          <div className="summary-line compact" key={`verification-${check.name}`}>
            {check.label ?? check.name}: {humanizeVerificationCheckStatus(check.status)}{check.command ? ` | ${check.command}` : ""}
          </div>
        )) : null}
        {gate.risksByAgent?.length ? gate.risksByAgent.map((entry) => (
          <div className="summary-line compact" key={`risk-${entry.agentName}`}>
            Risks for {entry.agentName}: {entry.count} item(s)
          </div>
        )) : null}
        {gate.decisionsByAgent?.length ? gate.decisionsByAgent.map((entry) => (
          <div className="summary-line compact" key={`decision-${entry.agentName}`}>
            Decisions for {entry.agentName}: {entry.count} linked record(s)
          </div>
        )) : null}
      </div>
    </section>
  );
}

function ProgressTimeline({ session }: { session: AgentRuntimeSession }) {
  const events = session.progressEvents;
  if (!events.length && session.status !== "running") return null;
  return (
    <section className="run-card timeline-card">
      <div className="run-card-header">
        <div>
          <strong>Current work</strong>
          <span>{events.at(-1)?.summary ?? "Starting the run and preparing the plan."}</span>
        </div>
      </div>
      <div className="timeline-list">
        {(events.length ? events : []).map((event) => (
          <div key={event.id} className={`timeline-item ${event.status}`}>
            <span className="timeline-dot" />
            <div>
              <strong>{event.taskTitle ?? event.stage}</strong>
              <span>
                {event.agentName ? `${event.agentName} | ` : ""}
                {event.summary}
              </span>
              {event.targetFiles.length ? <small>{event.targetFiles.slice(0, 4).join(", ")}</small> : null}
            </div>
          </div>
        ))}
        {!events.length ? (
          <div className="timeline-item running">
            <span className="timeline-dot" />
            <div>
              <strong>Preparing</strong>
              <span>The agent is starting your request.</span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ReasoningSummaryCard({ session }: { session: AgentRuntimeSession }) {
  const summaries = [
    session.plan?.summary ? `Plan: ${session.plan.summary}` : "",
    ...(session.reasoningSummaries ?? []),
    session.verificationResult?.summary ? `Verification: ${session.verificationResult.summary}` : ""
  ].filter(Boolean).slice(-5);
  if (!summaries.length) return null;
  return (
    <section className="run-card timeline-card reasoning-card">
      <div className="run-card-header">
        <div>
          <strong>Reasoning summary</strong>
          <span>Visible rationale, decisions, and verification notes without hidden chain-of-thought.</span>
        </div>
      </div>
      <div className="timeline-list">
        {summaries.map((summary, index) => (
          <div className="timeline-item completed" key={`${index}-${summary}`}>
            <span className="timeline-dot" />
            <div>
              <strong>Step {index + 1}</strong>
              <span>{summary}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ToolIntentCard({ session }: { session: AgentRuntimeSession }) {
  const intents = (session.toolIntents ?? []).slice(-8);
  if (!intents.length) return null;
  return (
    <section className="run-card timeline-card">
      <div className="run-card-header">
        <div>
          <strong>Tool intents</strong>
          <span>Reviewable actions before Rust changes anything.</span>
        </div>
      </div>
      <div className="timeline-list">
        {intents.map((intent) => (
          <div className={`timeline-item ${intent.status}`} key={intent.id}>
            <span className="timeline-dot" />
            <div>
              <strong>{intent.title}</strong>
              <span>{intent.summary}</span>
              <small>{intent.type} | {intent.status}</small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function OperatorStateCard({
  session,
  connectionState,
  canReconnect
}: {
  session: AgentRuntimeSession;
  connectionState: "connected" | "disconnected";
  canReconnect: boolean;
}) {
  return (
    <section className="run-card summary-card">
      <div className="run-card-header">
        <div>
          <strong>Operator state</strong>
          <span>{describeOperatorHeadline(session, connectionState)}</span>
        </div>
      </div>
      <div className="summary-list">
        <div className="summary-line compact">Connection: {connectionState === "connected" ? "Live updates connected." : "Live updates disconnected; visible state may lag until refresh."}</div>
        <div className="summary-line compact">Restore: {describeRestoreTruth(session, canReconnect)}</div>
        <div className="summary-line compact">Write state: {describePatchState(session)}</div>
        <div className="summary-line compact">Command state: {describeCommandState(session)}</div>
        <div className="summary-line compact">Verification: {describeVerificationState(session)}</div>
        <div className="summary-line compact">Provider: {describeProviderTruth(session)}</div>
        <div className="summary-line compact">Evidence: {describeEvidenceTruth(session)}</div>
        <div className="summary-line compact">Audit trail: {describeAuditTrail(session)}</div>
      </div>
    </section>
  );
}

function ArtifactCard({
  session,
  onOpenDiff,
  onOpenPreview
}: {
  session: AgentRuntimeSession;
  onOpenDiff: () => void;
  onOpenPreview: () => void;
}) {
  const artifacts = (session.artifacts ?? []).slice(-6);
  if (!artifacts.length) return null;
  return (
    <section className="run-card">
      <div className="run-card-header">
        <div>
          <strong>Artifacts</strong>
          <span>Audit trail of plans, diffs, command results, previews, and verification records.</span>
        </div>
      </div>
      <div className="artifact-grid">
        {artifacts.map((artifact) => (
          <div className="artifact-tile" key={artifact.id}>
            <div className="artifact-title">
              <FileText size={15} />
              <strong>{artifact.title}</strong>
              <span>{artifact.type}</span>
            </div>
            <p>{artifact.summary}</p>
            {artifact.type === "diff" ? <button onClick={onOpenDiff}>Review diff record</button> : null}
            {artifact.type === "preview" ? <button onClick={() => onOpenPreview()}>Open preview target</button> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function ProjectKnowledgeTreePanel({ session }: { session: AgentRuntimeSession }) {
  const tree = session.projectKnowledgeTree;
  if (!tree) return null;
  const route = session.latestKnowledgeRoute?.route;
  const plan = session.latestKnowledgeRoute?.plan;
  const nodeById = new Map(tree.nodes.map((node) => [node.nodeId, node]));
  const primaryNode = route ? nodeById.get(route.primaryNode) : undefined;
  const affectedNodes = route?.affectedNodeIds.map((nodeId) => nodeById.get(nodeId)?.scope ?? nodeId).slice(0, 8) ?? [];
  const reviewerNodes = route?.reviewerNodes.map((nodeId) => nodeById.get(nodeId)?.scope ?? nodeId).slice(0, 8) ?? [];
  const rootNode = tree.nodes.find((node) => node.nodeId === tree.rootNodeId);
  const rootChildren = (rootNode?.children ?? []).map((nodeId) => nodeById.get(nodeId)?.scope ?? nodeId).slice(0, 8);
  const targetOwnership = (route?.likelyFiles ?? [])
    .map((file) => tree.ownershipMap?.[file] ?? tree.fileOwnership.find((owner) => owner.path === file))
    .filter((owner): owner is NonNullable<typeof owner> => Boolean(owner))
    .slice(0, 6);
  const reviewChain = session.latestKnowledgeRoute?.reviewChain ?? plan?.requiredReviewChain;
  const branchTargets = session.latestKnowledgeBranchTargets ?? session.latestKnowledgeRoute?.knowledgeBranchTargets ?? plan?.knowledgeBranchTargets ?? [];
  return (
    <div className="proposal-card">
      <strong>{rootNode?.scope ?? "Project Knowledge Tree"}</strong>
      <span>{tree.nodes.length} node(s) | {tree.fileOwnership.length} owned file(s) | memory {tree.memoryFreshness.status}</span>
      <p>{rootNode?.summary}</p>
      <div className="summary-list">
        <div className="summary-line compact">Root children: {rootChildren.join(", ") || "none"}</div>
        <div className="summary-line compact">Tree readiness: {tree.completeness?.status ?? "unknown"}</div>
        <div className="summary-line compact">Orphaned files: {tree.orphanedFiles?.length ? tree.orphanedFiles.slice(0, 4).map((file) => file.path).join(", ") : "none reported"}</div>
      </div>
      {route ? (
        <>
          <div className="summary-list">
            <div className="summary-line compact">Selected node: {primaryNode?.scope ?? route.primaryNode}</div>
            <div className="summary-line compact">Affected nodes: {affectedNodes.join(", ") || "none"}</div>
            <div className="summary-line compact">Reviewer nodes: {reviewerNodes.join(", ") || "root"}</div>
            <div className="summary-line compact">Target files: {route.likelyFiles.slice(0, 8).join(", ") || "none selected"}</div>
            <div className="summary-line compact">Files not to touch: {plan?.filesNotToTouch.slice(0, 8).join(", ") || "none selected"}</div>
            <div className="summary-line compact">Confidence: {Math.round(route.confidence * 100)}% ({route.confidenceLevel ?? "unknown"})</div>
            <div className="summary-line compact">Evidence used: {(session.latestKnowledgeRoute?.evidenceUsed ?? route.evidenceUsed ?? []).slice(0, 4).join("; ") || "none reported"}</div>
            <div className="summary-line compact">State: {plan?.executionState ?? "Execution has not started."}</div>
          </div>
          {reviewChain ? (
            <div className="summary-list">
              <div className="summary-line compact">Leaf review: {reviewChain.leafReview.join(", ") || "none"}</div>
              <div className="summary-line compact">Parent scope review: {reviewChain.parentScopeReview.join(", ") || "root"}</div>
              <div className="summary-line compact">Sibling affected-node review: {reviewChain.siblingAffectedNodeReview.join(", ") || "none"}</div>
              <div className="summary-line compact">Root integration review: {reviewChain.rootIntegrationReview.join(", ") || tree.rootNodeId}</div>
            </div>
          ) : null}
          {route.risks.length ? <p className="muted">Risks: {route.risks.slice(0, 4).join("; ")}</p> : null}
          {branchTargets.length ? (
            <div className="summary-list">
              <div className="summary-line compact">Generated branch targets: {branchTargets.length}</div>
              <div className="summary-line compact">Execution has not started.</div>
              {branchTargets.slice(0, 4).map((target) => (
                <div className="summary-line compact" key={target.targetId}>
                  {target.scope}: {target.status} | owner {nodeById.get(target.primaryOwnerNodeId)?.scope ?? target.primaryOwnerNodeId} | allowed {target.filesAllowed.slice(0, 3).join(", ") || "none"} | forbidden {target.filesForbidden.slice(0, 3).join(", ") || "none"} | reviewers {target.reviewerNodeIds.slice(0, 4).join(", ") || "none"} | blocked {target.blockedReasons.join(", ") || "none"} | confidence {Math.round(target.confidence * 100)}%
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <p className="muted">No edit route selected yet.</p>
      )}
      <div className="artifact-grid">
        {(targetOwnership.length ? targetOwnership : tree.fileOwnership.slice(0, 6)).map((owner) => (
          <div className="artifact-tile" key={owner.path}>
            <div className="artifact-title">
              <FileText size={15} />
              <strong>{owner.path}</strong>
              <span>{nodeById.get(owner.primaryOwnerNodeId)?.scope ?? owner.primaryOwnerNodeId}</span>
            </div>
            <p>Reviewers: {owner.reviewerNodeIds.map((nodeId) => nodeById.get(nodeId)?.scope ?? nodeId).join(", ") || "root"}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function RunResultCard({
  session,
  onOpenPreview
}: {
  session: AgentRuntimeSession;
  onOpenPreview: () => void;
}) {
  const latestExecution = session.commandExecutions.at(-1);
  if (!latestExecution && !session.previewRecommendation) return null;
  return (
    <section className="run-card summary-card">
      <div className="run-card-header">
        <div>
          <strong>Run result</strong>
          <span>
            {latestExecution
              ? `${latestExecution.command} | ${humanizeCommandResultStatus(latestExecution.status)}`
              : session.previewRecommendation?.description ?? "Preview prepared"}
          </span>
        </div>
      </div>
      <div className="summary-list">
        {latestExecution ? (
          <>
            <div className="summary-line compact">Command: {latestExecution.command}</div>
            <div className="summary-line compact">Cwd: {latestExecution.cwd}</div>
            <div className="summary-line compact">Mode: {latestExecution.provenance?.background || latestExecution.backgroundJob ? "Background" : shouldDescribeBackground(latestExecution.command) ? "Background" : "Foreground"}</div>
            <div className="summary-line compact">Status: {humanizeCommandResultStatus(latestExecution.status)}</div>
            {typeof latestExecution.exitCode === "number" ? <div className="summary-line compact">Exit code: {latestExecution.exitCode}</div> : null}
            <div className="summary-line compact">{describeCommandExecutionProvenance(latestExecution)}</div>
            {latestExecution.diagnosis ? <div className="summary-line compact">Diagnosis: {latestExecution.diagnosis.summary}</div> : null}
            {latestExecution.diagnosis?.nextStep ? <div className="summary-line compact">Next step: {latestExecution.diagnosis.nextStep}</div> : null}
            {latestExecution.backgroundJob ? <div className="summary-line compact">Background tracking limited: {latestExecution.backgroundJob.status}</div> : null}
            {latestExecution.message ? <div className="summary-line compact">{latestExecution.message}</div> : null}
          </>
        ) : null}
        {session.previewRecommendation ? (
          <>
            <div className="summary-line compact">Preview target: {session.previewRecommendation.target}</div>
            <div className="summary-line compact">Preview state: Prepared for review only. It does not open until you choose to launch it.</div>
            <div className="command-actions">
              <button onClick={() => onOpenPreview()}>
                <Globe size={14} />
                Open preview
              </button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function WorkingTeamCard({
  session,
  onOpenActivity
}: {
  session: AgentRuntimeSession;
  onOpenActivity: () => void;
}) {
  const statuses: AgentWorkStatus[] = session.agentWorkStatuses.length
    ? session.agentWorkStatuses
    : (session.orchestration?.workOrders ?? []).map((order) => ({
      agentName: order.agentName,
      role: order.dynamicRole,
      taskTitle: order.objective,
      objective: order.objective,
      status: "queued" as const,
      targetFiles: order.requiredArtifacts,
      updatedAt: new Date().toISOString()
    }));
  if (!statuses.length) return null;
  return (
    <section className="run-card">
      <div className="run-card-header">
        <div>
          <strong>Working team</strong>
          <span>{session.delegationDecision?.rationale ?? "Specialists are selected from the task requirements."}</span>
        </div>
        <button className="activity-link" onClick={onOpenActivity}>Details</button>
      </div>
      <div className="work-team-grid">
        {statuses.map((status) => (
          <div className={`work-agent ${status.status}`} key={status.agentName}>
            <div className="work-agent-title">
              <strong>{prettyAgentName(status.agentName)}</strong>
              <span>{status.status}</span>
            </div>
            <p>{status.objective || status.taskTitle}</p>
            {status.targetFiles.length ? <small>{status.targetFiles.slice(0, 3).join(", ")}</small> : null}
            {status.selfCheck ? (
              <small>
                Self-check: {status.selfCheck.failedCriteria.length || status.selfCheck.missingItems.length ? "needs work" : "passed"}
              </small>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function CodeChangesCard({
  session,
  patchStats,
  onOpenActivity,
  onOpenDiff
}: {
  session: AgentRuntimeSession;
  patchStats: PatchChangeStats[];
  onOpenActivity: () => void;
  onOpenDiff: () => void;
}) {
  if (!session.patchProposals.length && !patchStats.length) return null;
  return (
    <section className="run-card code-changes-card">
      <div className="run-card-header">
        <div>
          <strong>Code changes</strong>
          <span>
            {session.patchProposals.length} proposal(s) | {patchStats.length} file(s) touched
          </span>
        </div>
        <div className="command-actions">
          <button onClick={onOpenDiff}>Review changes</button>
          <button onClick={onOpenActivity}>Open file list</button>
        </div>
      </div>
      <div className="changed-file-list">
        {patchStats.map((file) => (
          <div className="changed-file-row" key={file.path}>
            <span>{file.path}</span>
            <strong>
              +{file.added} -{file.removed}
            </strong>
          </div>
        ))}
      </div>
      <div className="patch-status-line">
        {session.patchProposals.map((proposal) => (
          <span key={proposal.id}>
            {proposal.title}: {humanizePatchStatus(proposal.status)}
          </span>
        ))}
      </div>
    </section>
  );
}

function RunSummaryCard({ session }: { session: AgentRuntimeSession }) {
  if (!session.runSummary) return null;
  return (
    <section className="run-card summary-card">
      <div className="run-card-header">
        <div>
          <strong>Result</strong>
          <span>{session.runSummary.summary}</span>
        </div>
      </div>
      <div className="summary-list">
        {session.runSummary.gates.map((gate) => (
          <div className="summary-line compact" key={gate.name}>
            {gate.name}: {gate.status}
          </div>
        ))}
        {session.runSummary.nextAction ? <div className="summary-line compact">{session.runSummary.nextAction}</div> : null}
      </div>
    </section>
  );
}

function CompactNote({
  title,
  action,
  children
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="compact-note">
      <div className="compact-note-header">
        <strong>{title}</strong>
        {action}
      </div>
      <div className="compact-note-body">{children}</div>
    </div>
  );
}

function ActionCard({
  title,
  message,
  actions
}: {
  title: string;
  message: string;
  actions: React.ReactNode;
}) {
  return (
    <div className="action-card">
      <strong>{title}</strong>
      <div className="thread-entry-body">{message}</div>
      <div className="command-actions">{actions}</div>
    </div>
  );
}

function ActivityCard({
  title,
  subtitle,
  action,
  children
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="activity-card">
      <div className="activity-card-header">
        <div>
          <strong>{title}</strong>
          {subtitle ? <span>{subtitle}</span> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function StatusRow({ label, status, detail }: { label: string; status: string; detail?: string }) {
  const iconClass =
    status === "done" || status === "completed"
      ? "done-icon"
      : status === "blocked" || status === "failed" || status === "error"
        ? "blocked-icon"
        : "pending-icon";
  return (
    <div className="status-row">
      <Bot size={15} className={iconClass} />
      <div>
        <strong>{label}</strong>
        <span>
          {humanizeUiStatus(status)}
          {detail ? ` | ${detail}` : ""}
        </span>
      </div>
    </div>
  );
}

function formatBytesPair(used: number, total: number) {
  const toGb = (value: number) => (value / (1024 ** 3)).toFixed(1);
  return `${toGb(used)}/${toGb(total)} GB`;
}

function getSessionPatchStats(session: AgentRuntimeSession): PatchChangeStats[] {
  if (session.runSummary?.filesChanged.length) return session.runSummary.filesChanged;
  const progressStats = session.progressEvents.flatMap((event) => event.patchStats ?? []);
  if (progressStats.length) return mergePatchStats(progressStats);
  return mergePatchStats(session.patchProposals.flatMap((proposal) => computePatchStats(proposal.unifiedDiff, proposal.filesChanged)));
}

function computePatchStats(
  unifiedDiff: string,
  filesChanged: Array<{ path: string; changeType: PatchChangeStats["changeType"] }>
): PatchChangeStats[] {
  const stats = new Map<string, PatchChangeStats>();
  for (const file of filesChanged) {
    stats.set(file.path, { path: file.path, added: 0, removed: 0, changeType: file.changeType });
  }
  let currentPath = filesChanged[0]?.path;
  for (const line of unifiedDiff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const match = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      currentPath = match?.[2] ?? currentPath;
      if (currentPath && !stats.has(currentPath)) {
        stats.set(currentPath, { path: currentPath, added: 0, removed: 0, changeType: "modify" });
      }
      continue;
    }
    if (line.startsWith("+++ b/")) {
      currentPath = line.slice("+++ b/".length);
      if (!stats.has(currentPath)) {
        stats.set(currentPath, { path: currentPath, added: 0, removed: 0, changeType: "modify" });
      }
      continue;
    }
    if (!currentPath) continue;
    const target = stats.get(currentPath) ?? { path: currentPath, added: 0, removed: 0, changeType: "modify" as const };
    if (line.startsWith("+") && !line.startsWith("+++")) target.added = (target.added ?? 0) + 1;
    if (line.startsWith("-") && !line.startsWith("---")) target.removed = (target.removed ?? 0) + 1;
    stats.set(currentPath, target);
  }
  return [...stats.values()];
}

function mergePatchStats(stats: PatchChangeStats[]) {
  const merged = new Map<string, PatchChangeStats>();
  for (const stat of stats) {
    const current = merged.get(stat.path);
    merged.set(stat.path, {
      path: stat.path,
      changeType: stat.changeType,
      added: typeof stat.added === "number" || typeof current?.added === "number" ? (current?.added ?? 0) + (stat.added ?? 0) : undefined,
      removed: typeof stat.removed === "number" || typeof current?.removed === "number" ? (current?.removed ?? 0) + (stat.removed ?? 0) : undefined
    });
  }
  return [...merged.values()];
}

type AgentContractView = {
  id: string;
  name: string;
  role: string;
  status: "idle" | "running" | "completed" | "blocked" | "failed";
  objective: string;
  currentAction: string;
  ownedPaths: string[];
  forbiddenPaths: string[];
  allowedActions: string[];
  stopConditions: string[];
  integrationNotes: string[];
  recentActions: string[];
  changedFiles: string[];
  commandsRun: string[];
  testsRun: string[];
  decisionsMade: string[];
  evidenceRefs: EvidenceRef[];
  riskRefs: AgentRiskRef[];
  workJournal: AgentWorkJournalEntry[];
  riskLevel: "low" | "medium" | "high";
  blockers: string[];
  diffLabel: string;
};

type AgentSidePanelAgentView = {
  id: string;
  name: string;
  role: string;
  color: string;
  status: AgentContractView["status"];
  currentAction: string;
  diffLabel: string;
  updatedAt?: string;
  changedFiles: string[];
  commandsRun: string[];
  recentActions: string[];
  workJournal: AgentWorkJournalEntry[];
  objective: string;
  assignedPrompt?: string;
  tasks: string[];
  targetFiles: string[];
  traceEntries: Array<{
    id: string;
    title: string;
    summary: string;
    meta?: string;
    status: "running" | "completed" | "blocked" | "failed";
  }>;
};

type AgentSidePanelModel = {
  agents: AgentSidePanelAgentView[];
  backgroundJobs: AgentRuntimeSession["backgroundJobs"];
};

function getDisplayRunPhases(session: AgentRuntimeSession): RunPhase[] {
  if (session.runPhases?.length) return session.runPhases;
  const pending = (id: RunPhase["id"], summary: string): RunPhase => ({ id, status: "pending", summary });
  return [
    pending("inspect_workspace", "Workspace inspection has not been reported yet."),
    pending("build_repo_map", "Repo map has not been reported yet."),
    pending("split_agents", "Agent planning has not been reported yet."),
    pending("agents_running", "Execution has not been reported yet."),
    pending("integrate_changes", "No integrated diff has been reported yet."),
    pending("run_verification", session.verificationResult?.summary ?? "Verification has not been reported yet."),
    pending("review_final_diff", session.runSummary?.nextAction ?? "Review gate is not ready yet."),
    pending("final_report", session.runSummary?.summary ?? "Final report is not ready yet.")
  ];
}

function buildAgentSidePanel(session: AgentRuntimeSession): AgentSidePanelModel {
  const workerSpecs = session.orchestration?.assignmentPlan?.workerSpecs ?? [];
  const workOrders = session.orchestration?.workOrders ?? [];
  const artifactHandoffs = session.orchestration?.artifactHandoffs ?? [];
  const contracts = getAgentContracts(session)
    .filter((agent) => agent.status !== "idle")
    .filter((agent) => !isCoordinatorLikeAgent(agent.name, agent.role));
  const workersOnly = contracts.filter((agent) => {
    if (session.delegationDecision?.selectedAgentCount && session.delegationDecision.selectedAgentCount > 1) {
      return true;
    }
    return !isCoordinatorLikeAgent(agent.name, agent.role);
  });
  const agents = workersOnly.map((agent) => {
    const workerSpec = workerSpecs.find((spec) =>
      spec.roleTitle === agent.role
      || spec.objective === agent.objective
      || spec.id === agent.id
    );
    const workOrder = workOrders.find((order) =>
      order.agentName === agent.name
      || order.dynamicRole === agent.role
      || order.objective === agent.objective
    );
    const handoffs = artifactHandoffs.filter((handoff) =>
      handoff.roleTitle === agent.role
      || handoff.workerId === workerSpec?.id
      || handoff.summary === agent.objective
    );
    return {
      id: agent.id,
      name: prettyAgentName(agent.name),
      role: agent.role,
      color: colorForAgent(agent.id),
      status: agent.status,
      currentAction: agent.currentAction,
      diffLabel: agent.diffLabel,
      updatedAt: agent.workJournal.at(-1)?.timestamp,
      changedFiles: agent.changedFiles,
      commandsRun: agent.commandsRun,
      recentActions: agent.recentActions,
      workJournal: agent.workJournal,
      objective: workOrder?.objective ?? workerSpec?.objective ?? agent.objective,
      assignedPrompt: buildAssignedPrompt(workerSpec, workOrder),
      tasks: workerSpec?.tasks ?? (workOrder ? [workOrder.objective, ...workOrder.acceptanceCriteria] : []),
      targetFiles: workerSpec?.targetFiles ?? workOrder?.requiredArtifacts ?? agent.changedFiles,
      traceEntries: buildAgentTraceEntries(agent, handoffs)
    };
  });
  return {
    agents: agents.length > 1 ? agents : [],
    backgroundJobs: session.backgroundJobs ?? []
  };
}

function getAgentContracts(session: AgentRuntimeSession): AgentContractView[] {
  const agentRuns = session.orchestration?.agentRuns ?? [];
  if (agentRuns.length) {
    return agentRuns.map((agent) => ({
      id: agent.id,
      name: agent.displayName ?? agent.agentName,
      role: agent.roleTitle ?? agent.role,
      status: agent.status,
      objective: agent.objective ?? session.userPrompt,
      currentAction: agent.currentAction ?? agent.currentTask ?? "Not reported yet.",
      ownedPaths: agent.ownedPaths ?? [],
      forbiddenPaths: agent.forbiddenPaths ?? [],
      allowedActions: agent.allowedActions ?? [],
      stopConditions: agent.stopConditions ?? [],
      integrationNotes: agent.integrationNotes ?? [],
      recentActions: agent.recentActions ?? (agent.lastEvent ? [agent.lastEvent] : []),
      changedFiles: agent.changedFiles ?? [],
      commandsRun: agent.commandsRun ?? [],
      testsRun: agent.testsRun ?? [],
      decisionsMade: agent.decisionsMade ?? [],
      evidenceRefs: agent.evidenceRefs ?? [],
      riskRefs: agent.riskRefs ?? [],
      workJournal: agent.workJournal ?? [],
      riskLevel: agent.riskLevel ?? "medium",
      blockers: agent.blockers ?? [],
      diffLabel: formatPatchTotalsLabel(agent.diffStats?.fileCount, agent.diffStats?.additions, agent.diffStats?.deletions)
    }));
  }

  return (session.agentWorkStatuses ?? []).map((status, index) => ({
    id: `${status.agentName}-${index}`,
    name: status.agentName,
    role: status.role,
    status: mapProgressStatusToAgentStatus(status.status),
    objective: status.objective,
    currentAction: status.summary ?? status.taskTitle,
    ownedPaths: [],
    forbiddenPaths: [],
    allowedActions: [],
    stopConditions: [],
    integrationNotes: [],
    recentActions: [status.taskTitle],
    changedFiles: status.targetFiles,
    commandsRun: [],
    testsRun: [],
    decisionsMade: [],
    evidenceRefs: [],
    riskRefs: [],
    workJournal: [],
    riskLevel: "medium",
    blockers: [],
    diffLabel: formatPatchTotalsLabel(status.targetFiles.length)
  }));
}

function prettyAgentName(name: string) {
  return name.replace(/Agent$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
}

function mapProgressStatusToAgentStatus(status: AgentWorkStatus["status"]): AgentContractView["status"] {
  if (status === "failed") return "failed";
  if (status === "blocked") return "blocked";
  if (status === "completed") return "completed";
  if (status === "running") return "running";
  return "idle";
}

function humanizeRunMode(mode: RunMode | undefined) {
  switch (mode) {
    case "quick_fix":
      return "Quick fix";
    case "normal_run":
      return "Normal run";
    case "inspect_only":
      return "Explain only";
    case "deep_audit":
      return "Deep local run";
    case "soak_mode":
      return "Soak mode";
    case "paranoid_mode":
      return "Paranoid mode";
    default:
      return "Local run";
  }
}

function humanizeRunPhase(phase: RunPhase["id"]) {
  return phase
    .replaceAll("_", " ")
    .replace(/\b\w/g, (value) => value.toUpperCase());
}

function inferSessionRisk(session: AgentRuntimeSession) {
  if (session.reviewGate?.recommendation === "do_not_apply") return "High";
  if (session.patchProposals.some((proposal) => proposal.riskLevel === "high")) return "High";
  if (session.patchProposals.some((proposal) => proposal.riskLevel === "medium")) return "Medium";
  return "Low";
}

function describeReviewReadiness(session: AgentRuntimeSession) {
  if (session.reviewGate) return humanizeReviewRecommendation(session.reviewGate.recommendation);
  if (session.status === "needs_approval") return "Review required";
  if (session.status === "completed") return "Ready";
  return "Not ready";
}

function humanizeReviewRecommendation(recommendation: NonNullable<AgentRuntimeSession["reviewGate"]>["recommendation"]) {
  switch (recommendation) {
    case "ready":
      return "Ready for apply review";
    case "caution":
      return "Caution";
    case "do_not_apply":
      return "Do not apply";
  }
}

function humanizeDecisionCategory(category: DecisionRecord["category"]) {
  return category.replace("_", " ");
}

function humanizeAgentStatus(status: AgentContractView["status"]) {
  switch (status) {
    case "idle":
      return "Idle";
    case "running":
      return "Running";
    case "completed":
      return "Done";
    case "blocked":
      return "Needs attention";
    case "failed":
      return "Failed";
  }
}

function buildAgentPanelUpdates(agent: AgentSidePanelAgentView) {
  if (agent.traceEntries.length) {
    return agent.traceEntries.slice(-8).reverse();
  }
  if (agent.workJournal.length) {
    return agent.workJournal.slice(-6).reverse().map((entry) => ({
      id: entry.id,
      title: entry.title,
      summary: entry.summary,
      meta: entry.filePath ? entry.filePath : entry.command ? entry.command : undefined,
      status: mapJournalStatus(entry.status)
    }));
  }

  return agent.recentActions.slice(-4).reverse().map((action, index) => ({
    id: `${agent.id}-recent-${index}`,
    title: action,
    summary: agent.currentAction,
    meta: agent.updatedAt ? formatRelativeDate(agent.updatedAt) : undefined,
    status: agent.status === "failed" ? "failed" : agent.status === "blocked" ? "blocked" : agent.status === "completed" ? "completed" : "running"
  }));
}

function buildAssignedPrompt(workerSpec: WorkerSpec | undefined, workOrder: WorkOrder | undefined) {
  if (!workerSpec && !workOrder) return undefined;
  const parts = [
    workerSpec?.persona,
    workerSpec?.objective,
    ...(workerSpec?.tasks ?? []),
    ...(workOrder?.acceptanceCriteria ?? [])
  ].filter(Boolean);
  return parts.join(" | ");
}

function buildAgentTraceEntries(
  agent: AgentContractView,
  handoffs: Array<NonNullable<NonNullable<AgentRuntimeSession["orchestration"]>["artifactHandoffs"]>[number]>
) {
  const journalEntries = agent.workJournal.map((entry) => ({
    id: entry.id,
    title: entry.title,
    summary: entry.summary,
    meta: entry.filePath ? entry.filePath : entry.command ? entry.command : undefined,
    status: mapJournalStatus(entry.status) as "running" | "completed" | "blocked" | "failed"
  }));
  const handoffEntries = handoffs.flatMap((handoff) =>
    handoff.details.map((detail, index) => ({
      id: `${handoff.id}-${index}`,
      title: handoff.summary,
      summary: detail,
      meta: handoff.patchProposalIds[0] ?? handoff.commandRequestIds[0],
      status: "completed" as const
    }))
  );
  return [...journalEntries, ...handoffEntries];
}

function isCoordinatorLikeAgent(name: string, role: string) {
  return /local run|coordinator|product orchestrator|business orchestrator|engineering orchestrator/i.test(name)
    || /senior coding agent|coordinator|product orchestrator|business orchestrator|engineering orchestrator/i.test(role);
}

function colorForAgent(agentId: string) {
  const palette = ["#5ea2ff", "#ff8a4c", "#67d58c", "#b27dff", "#ff6b6b", "#ffd166", "#6dd3ce"];
  let hash = 0;
  for (const char of agentId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return palette[hash % palette.length]!;
}

function describeEvidenceRefs(evidenceRefs: EvidenceRef[]) {
  if (!evidenceRefs.length) return "None recorded";
  const hasLineOrSymbolRef = evidenceRefs.some((ref) => ref.type === "file" && (ref.lineHint || ref.lineStart || ref.lineEnd || ref.symbol || ref.componentName));
  const hasNonFileRef = evidenceRefs.some((ref) => ref.type !== "file");
  const notes = [hasLineOrSymbolRef ? "line or symbol refs included" : "line or symbol refs not reported yet"];
  if (hasNonFileRef) notes.push("command, test, or artifact refs included");
  return `${evidenceRefs.length} item(s); ${notes.join("; ")}`;
}

function describeRiskRefs(riskRefs: AgentRiskRef[]) {
  if (!riskRefs.length) return "None recorded";
  const severities = uniqueLabels(riskRefs.map((risk) => risk.severity));
  const lifecycleAreas = uniqueLabels(riskRefs.map((risk) => risk.lifecycleArea ?? ""));
  return `${riskRefs.length} item(s); severities: ${severities.join(", ")}${lifecycleAreas.length ? `; areas: ${lifecycleAreas.join(", ")}` : ""}`;
}

function humanizeAttributionConfidence(confidence: NonNullable<AgentRuntimeSession["reviewGate"]>["changesByAgent"][number]["confidence"] | undefined) {
  return confidence ? confidence.replaceAll("_", " ") : "Not reported yet.";
}

function humanizeDiffSource(source: "patch_unified_diff" | "run_summary" | "unknown" | undefined) {
  if (!source) return "Not reported yet.";
  if (source === "patch_unified_diff") return "Patch unified diff";
  if (source === "run_summary") return "Run summary";
  return "Unknown";
}

function humanizeJournalKind(kind: AgentWorkJournalEntry["kind"]) {
  return kind.replaceAll("_", " ");
}

function humanizeVerificationCheckStatus(status: AgentRuntimeSession["verificationResult"] extends infer T ? T extends { checks: Array<infer C> } ? C extends { status: infer S } ? S : never : never : never) {
  return humanizeUiStatus(String(status));
}

function describeReconciliation(report: AgentRuntimeSession["reconciliationReport"]) {
  if (!report) return "Not run yet.";
  const source =
    report.evidenceSource === "rust_git_snapshot"
      ? "rust git snapshot"
      : report.evidenceSource === "desktop_git_snapshot_bridge"
        ? "desktop git snapshot bridge"
        : report.evidenceSource === "unavailable"
          ? "git evidence unavailable"
          : "reconciliation source unknown";
  return `${report.status.replaceAll("_", " ")} | ${report.confidence} confidence | ${source}`;
}

function mapJournalStatus(status: AgentWorkJournalEntry["status"] | undefined) {
  if (status === "blocked") return "blocked";
  if (status === "failed") return "failed";
  if (status === "completed") return "completed";
  return "running";
}

function uniqueLabels(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function formatPatchTotalsLabel(fileCount?: number, additions?: number, deletions?: number) {
  const filesLabel = typeof fileCount === "number" ? `${fileCount} file(s)` : "File count not reported yet.";
  if (typeof additions === "number" && typeof deletions === "number") {
    return `${filesLabel}, +${additions} -${deletions}`;
  }
  return `${filesLabel}, line diff not reported yet.`;
}

function clampComposerScale(value: number) {
  return Math.min(MAX_COMPOSER_SCALE, Math.max(MIN_COMPOSER_SCALE, Number(value.toFixed(2))));
}

function clampSidebarWidth(value: number) {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)));
}

function isTauriDesktopRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

function getProviderCertification(provider: AgentRuntimeSession["providerTelemetry"]) {
  const fallbackModel = provider?.modelName ?? "unknown";
  const certification = provider?.modelCertification;
  const authorModel = certification?.authorModel ?? fallbackModel;
  return {
    authorModel,
    routerModel: certification?.routerModel ?? authorModel,
    verifierModel: certification?.verifierModel ?? fallbackModel,
    status: certification?.status ?? "uncertified",
    reason: certification?.reason,
    certifiedGates: certification?.certifiedGates ?? []
  };
}

function getReasoningTraceSummary(session: AgentRuntimeSession) {
  const trace = session.latestDecisionPipeline?.reasoningTrace;
  const progress = trace?.progress ?? [];
  const contextOmissions = trace?.contextOmissions ?? [];
  const verificationResults = trace?.verificationResults ?? [];
  const indexReadiness = trace?.indexReadiness
    ? `${trace.indexReadiness.before} -> ${trace.indexReadiness.after}`
    : "not checked";
  const budgetLabel = trace?.budget
    ? `${trace.budget.profile}: ${trace.providerCalls}/${trace.budget.maxProviderCalls} calls`
    : "none";
  return {
    toolRounds: trace?.toolRounds ?? 0,
    evidenceCount: trace?.evidenceRefs?.length ?? 0,
    informationGain: progress.reduce((total, entry) => total + (entry.informationGain ?? 0), 0),
    stagnantRounds: progress.filter((entry) => entry.stagnant).length,
    contextOmissions: contextOmissions.reduce((total, entry) => total + (entry.omittedEvidenceIds?.length ?? 0), 0),
    verifierVerdict: verificationResults.at(-1)?.verdict ?? "none",
    indexReadiness,
    budgetLabel
  };
}

function accessProfileLabel(profile: AccessProfile) {
  if (profile === "full_access") return "Full Access";
  if (profile === "bounded_autonomy" || profile === "auto_review") return "Bounded";
  return "Default";
}

function isAccessOptionSelected(profile: AccessProfile, option: AccessProfile) {
  if (option === "bounded_autonomy") return profile === "bounded_autonomy" || profile === "auto_review";
  if (option === "full_access") return profile === "full_access";
  return profile === "default_permissions" || profile === "custom_config";
}

export function mergeRuntimeSessionState(
  _current: AgentRuntimeSession | null,
  canonical: AgentRuntimeSession
): AgentRuntimeSession {
  return {
    ...canonical,
    messages: dedupeRuntimeRecords(canonical.messages ?? []),
    tasks: dedupeRuntimeRecords(canonical.tasks ?? []),
    toolCalls: dedupeRuntimeRecords(canonical.toolCalls ?? []),
    toolIntents: dedupeRuntimeRecords(canonical.toolIntents ?? []),
    artifacts: dedupeRuntimeRecords(canonical.artifacts ?? []),
    patchProposals: dedupeRuntimeRecords(canonical.patchProposals ?? []),
    commandRequests: dedupeRuntimeRecords(canonical.commandRequests ?? []),
    commandExecutions: dedupeRuntimeRecords(canonical.commandExecutions ?? []),
    backgroundJobs: dedupeRuntimeRecordsBy(canonical.backgroundJobs ?? [], (record) => record.jobId),
    progressEvents: dedupeRuntimeRecords(canonical.progressEvents ?? []),
    agentWorkStatuses: dedupeRuntimeRecordsBy(
      canonical.agentWorkStatuses ?? [],
      (record) => `${record.agentName}:${record.role}:${record.taskTitle}:${record.updatedAt}`
    )
  };
}

export function isTerminalOrOperatorHeldSession(session: Pick<AgentRuntimeSession, "status" | "lifecycleStage">) {
  return session.status === "completed"
    || session.status === "failed"
    || session.status === "failed_provider"
    || session.status === "blocked"
    || session.status === "needs_approval"
    || session.status === "expired"
    || session.lifecycleStage === "BLOCKED"
    || session.lifecycleStage === "FAILED"
    || session.lifecycleStage === "DONE";
}

function dedupeRuntimeRecords<T extends { id: string }>(records: T[]): T[] {
  return dedupeRuntimeRecordsBy(records, (record) => record.id);
}

function dedupeRuntimeRecordsBy<T>(records: T[], getKey: (record: T) => string): T[] {
  const seen = new Set<string>();
  const deduped: T[] = [];
  for (const record of records) {
    const key = getKey(record);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(record);
  }
  return deduped;
}

function humanSessionStatus(
  session: AgentRuntimeSession | null,
  agentBusy = false,
  connectionState: "connected" | "disconnected" = "connected"
) {
  if (!session) return "Open a workspace to begin";
  if (connectionState === "disconnected" && session.status === "running") return "Live updates disconnected";
  if (agentBusy && !isTerminalOrOperatorHeldSession(session)) return "Working on your request";

  switch (session.nextAction?.kind) {
    case "clarify_plan":
      return "Plan clarification needed";
    case "confirm_plan":
      return "Plan review required";
    case "confirm_preview":
      return "Preview launch pending";
    case "preview_ready":
      return "Preview available";
    case "approve_commands":
      return "Waiting on command approval";
    case "await_baseline_command":
      return "Waiting on baseline command";
    default:
      break;
  }

  const restoreDisposition = session.taskState?.restoreState?.disposition;
  if (restoreDisposition === "corrupt") return "Restore history is corrupt";
  if (restoreDisposition === "non_restorable") return "Restore unavailable";
  if (restoreDisposition === "reconciliation_required") return "Manual inspection required";
  if (restoreDisposition === "expired") return "Expired";
  if (session.status === "expired") return "Expired";
  if (session.status === "blocked" || session.lifecycleStage === "BLOCKED") {
    return "Needs attention";
  }
  if (session.status === "needs_approval") return "Waiting for operator review";
  if (session.status === "completed") return "Done";
  if (session.status === "running") return "Working on your request";
  if (session.status === "failed_provider") return "Provider failed";
  if (session.status === "failed") return "Run failed";
  return "Session active";
}

function describeOperatorHeadline(session: AgentRuntimeSession, connectionState: "connected" | "disconnected") {
  if (connectionState === "disconnected" && session.status === "running") {
    return "The run may still be active, but the live event stream is disconnected.";
  }
  if (session.nextAction?.kind === "clarify_plan") {
    return "Plan mode needs one clarification before it locks the plan.";
  }
  if (session.nextAction?.kind === "approve_commands") {
    return "Runtime commands are queued and waiting for operator execution.";
  }
  if (session.nextAction?.kind === "await_baseline_command") {
    return "A baseline test command must run to ground planning evidence.";
  }
  if (session.status === "blocked" || session.lifecycleStage === "BLOCKED") {
    return session.runToGreen?.blockerReason ?? "The run needs attention before it can continue.";
  }
  if (session.status === "failed_provider") {
    return "The real provider failed or was unavailable, and no mock response was used.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "approved")) {
    return "A reviewed patch is waiting for explicit apply.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "apply_started")) {
    return "Rust patch apply has started; no applied claim is available yet.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "proposed")) {
    return "Code changes are proposed but not written yet.";
  }
  if (session.verificationResult?.status === "pending" || session.verificationResult?.status === "running") {
    return "Writes may be complete, but verification is still pending.";
  }
  if (session.reconciliationReport?.status === "diverged") {
    return "The patch was applied, but post-apply reconciliation diverged from the reviewed patch.";
  }
  if (session.reconciliationReport?.status === "unavailable") {
    return "The patch was applied, but reconciliation evidence is unavailable and needs manual inspection.";
  }
  return "This card summarizes what has happened, what is still pending, and what the UI can safely promise.";
}

function describeRestoreTruth(session: AgentRuntimeSession, canReconnect: boolean) {
  const restoreState = session.taskState?.restoreState;
  if (restoreState?.source === "event_replayed") {
    if (restoreState.disposition === "reconciliation_required") {
      return "Restored from durable events, but manual inspection is still required before trusting the run.";
    }
    if (restoreState.disposition === "corrupt" || restoreState.disposition === "non_restorable") {
      return "Durable event replay found this session, but it is not safely restorable as an active run.";
    }
    return "Restored from durable runtime events.";
  }
  if (restoreState?.source === "snapshot_restored") {
    return "Restored from sessions.json snapshot fallback; not event-replay authoritative yet.";
  }
  return canReconnect
    ? "This app session can still try a live reconnect while the runtime token remains valid."
    : "Saved sessions are history only after restart; no guaranteed live restore path.";
}

function describePatchState(session: AgentRuntimeSession) {
  if (session.patchProposals.some((proposal) => proposal.status === "proposed")) {
    return "Patch review required before any write occurs.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "approved")) {
    return "Patch approved, but Rust apply has not happened yet.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "apply_started")) {
    return "Rust patch apply is in progress; files are not reported as applied yet.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "apply_failed")) {
    return "A patch apply attempt failed; inspect the summary artifacts before retrying.";
  }
  if (session.patchProposals.some((proposal) => proposal.status === "applied")) {
    return "At least one patch was applied through Rust.";
  }
  return "No patch write is pending.";
}

function describeCommandState(session: AgentRuntimeSession) {
  if (session.runToGreen?.status === "blocked" && !session.commandExecutions.length) {
    return session.previewRecommendation
      ? "No grounded command was selected, but a preview is available."
      : "No grounded command was selected, so there is nothing safe to run automatically yet.";
  }
  if (session.commandRequests.some((request) => request.status === "requested" || request.status === "approved" || request.status === "executing" || request.status === "running")) {
    return "One or more runtime commands are waiting for approval or execution.";
  }
  const latestExecution = session.commandExecutions.at(-1);
  if (latestExecution) {
    return `Latest runtime command is recorded as ${humanizeCommandResultStatus(latestExecution.status)}.`;
  }
  return "No runtime command is pending.";
}

function describeVerificationState(session: AgentRuntimeSession) {
  if (!session.verificationResult) return "No verification record yet.";
  if (session.verificationResult.truthStatus && session.verificationResult.truthStatus !== "verified_passed") {
    const labels = {
      verified_failed: "Verification failed after an executed command.",
      unverified: "Unverified: no completed validation command proves success.",
      not_run_blocked_by_policy: "Unverified: validation was blocked by command policy.",
      not_run_needs_approval: "Unverified: validation needs approval and did not run.",
      not_run_runtime_error: "Unverified: validation did not run because of a runtime error.",
      not_run_missing_command: "Unverified: no validation command was selected."
    } as const;
    return labels[session.verificationResult.truthStatus];
  }
  if (session.verificationResult.truthStatus === "verified_passed") return "Verification passed after an executed validation command.";
  if (session.runToGreen?.status === "blocked" && (session.verificationResult.status === "unavailable" || session.verificationResult.status === "skipped")) {
    return session.runToGreen.blockerReason
      ? `Verification was not started yet: ${session.runToGreen.blockerReason}`
      : "Verification was not started because the run could not continue automatically.";
  }
  if (session.verificationResult.status === "pending" || session.verificationResult.status === "running") return "Verification is still pending.";
  if (session.verificationResult.status === "failed") return "Verification failed; inspect the checks before trusting the output.";
  if (session.verificationResult.status === "unavailable") return "Verification evidence is unavailable; manual inspection is still required.";
  if (session.verificationResult.status === "skipped") return "Verification was skipped; review the reconciliation and diff before trusting the output.";
  return "Verification passed for the recorded checks.";
}

function describeProviderTruth(session: AgentRuntimeSession) {
  const truth = session.providerTelemetry;
  if (!truth) return "No provider telemetry recorded yet.";
  return `provider | ${truth.providerName}${truth.modelName ? `/${truth.modelName}` : ""} | calls ${truth.providerRequestCount}/${truth.providerResponseCount}/${truth.providerFailureCount}/${truth.providerTimeoutCount} req/res/err/timeout | reasoning ${truth.reasoningAttempts} | repairs ${truth.repairAttempts} | final ${truth.finalResponseSource} | prompt ${formatCount(truth.totalProviderPromptChars ?? 0)} chars | response ${formatCount(truth.totalProviderResponseChars ?? 0)} chars`;
}

function describePlanningProviderRequest(session: AgentRuntimeSession) {
  const gate = session.runSummary?.gates.find((item) => item.name === "Planning provider request");
  if (gate) {
    const note = gate.notes[0] ? `: ${gate.notes[0]}` : "";
    if (/operator-supplied implementation plan/i.test(gate.notes.join(" "))) return `skipped, operator-supplied plan used${note}`;
    if (gate.status === "blocked") return `not attempted${note}`;
    if (gate.status === "failed") return `attempted, ${gate.status}${note}`;
    return `${gate.status}${note}`;
  }
  const requestCount = session.providerTelemetry?.providerRequestCount;
  if (requestCount === undefined) return "not recorded yet";
  return requestCount > 0 ? `attempted (${requestCount})` : "not attempted";
}

function describeSseState(state: RuntimeEventSubscriptionState, canReconnect: boolean) {
  if (state.tokenExpired) return "token_expired";
  if (state.unauthorized) return "unauthorized";
  if (state.connected) return `connected${state.lastEventAt ? `, last event ${formatOptionalTimestamp(state.lastEventAt)}` : ""}`;
  if (state.reconnecting) return canReconnect ? `reconnecting${state.nextRetryAt ? `, next ${formatOptionalTimestamp(state.nextRetryAt)}` : ""}` : "disconnected, no reconnect token";
  if (state.status === "connecting") return "connecting";
  return canReconnect ? "disconnected" : "disconnected, no reconnect token";
}

function formatOptionalTimestamp(value: string | undefined) {
  if (!value) return "never";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatCount(value: number) {
  return new Intl.NumberFormat().format(value);
}

function sessionStatusTruth(session: AgentRuntimeSession): { label: string; kind: "running" | "completed" | "blocked" | "failed" } {
  if (session.status === "completed") return { label: "Session completed", kind: "completed" };
  if (session.status === "failed_provider") return { label: "Provider failed", kind: "failed" };
  if (session.status === "failed") return { label: "Session failed", kind: "failed" };
  if (session.status === "expired") return { label: "Session expired", kind: "failed" };
  if (session.status === "blocked") return { label: "Session blocked", kind: "blocked" };
  if (session.status === "needs_approval") return { label: "Review required", kind: "blocked" };
  if (session.status === "running") return { label: "Session running", kind: "running" };
  return { label: `Session ${humanizeRuntimeStatus(session.status)}`, kind: "running" };
}

function describeEvidenceTruth(session: AgentRuntimeSession) {
  const report = session.evidenceReport;
  if (!report) return "No inspect evidence report recorded yet.";
  const used = report.finalEvidenceFilesActuallyUsed.slice(0, 3).join(", ");
  return `${report.finalEvidenceFilesActuallyUsed.length} file(s) used${used ? `: ${used}` : ""}; ${report.generatedEvidenceExcludedCount} generated/runtime candidate(s) excluded.`;
}

function describeAuditTrail(session: AgentRuntimeSession) {
  const previewArtifacts = session.artifacts.filter((artifact) => artifact.type === "preview").length;
  const verificationArtifacts = session.artifacts.filter((artifact) => artifact.type === "verification").length;
  const commandArtifacts = session.artifacts.filter((artifact) => artifact.type === "command_result").length;
  return `${session.artifacts.length} artifact record(s), ${commandArtifacts} command result(s), ${verificationArtifacts} verification record(s), ${previewArtifacts} preview record(s).`;
}

function humanizeRuntimeStatus(status: string) {
  switch (status) {
    case "blocked":
      return "needs attention";
    case "failed_provider":
      return "provider failed";
    case "needs_approval":
      return "waiting for review";
    case "completed":
      return "completed";
    case "running":
      return "running";
    case "failed":
      return "failed";
    case "expired":
      return "expired";
    case "token_expired":
      return "token expired";
    case "unauthorized":
      return "unauthorized";
    case "reconnecting":
      return "reconnecting";
    case "disconnected":
      return "disconnected";
    case "connected":
      return "connected";
    case "created":
      return "created";
    default:
      return humanizeUiStatus(status);
  }
}

function humanizeLifecycleStage(stage: string) {
  return stage.toLowerCase().replaceAll("_", " ");
}

function humanizePatchStatus(status: string) {
  return status.replaceAll("_", " ");
}

function humanizeCommandRequestStatus(status: string) {
  if (status === "requested") return "requested, not executed";
  if (status === "executing") return "running";
  return humanizeUiStatus(status);
}

function humanizeCommandResultStatus(status: string) {
  return status === "approval_required" ? "approval required" : humanizeUiStatus(status);
}

function humanizeUiStatus(status: string) {
  if (status === "blocked") return "needs attention";
  return status.replaceAll("_", " ");
}

function describeCommandRequestProvenance(session: AgentRuntimeSession, request: CommandRequest) {
  const latestExecution = session.commandExecutions.find((candidate) => candidate.requestId === request.id);
  const approval = latestExecution?.provenance?.approvalSource ?? request.provenance?.approvalSource ?? "unknown";
  const policy = latestExecution?.provenance?.policyDecision ?? request.provenance?.policyDecision ?? "unknown";
  const background = latestExecution?.provenance?.background ?? request.provenance?.background;
  return `approval: ${approval.replaceAll("_", " ")} | policy: ${policy.replaceAll("_", " ")}${background ? " | background tracking limited" : ""}`;
}

function describeCommandExecutionProvenance(execution: AgentRuntimeSession["commandExecutions"][number]) {
  const approval = execution.provenance?.approvalSource ?? "unknown";
  const policy = execution.provenance?.policyDecision ?? "unknown";
  const detection = execution.provenance?.detectionSource ?? "unknown";
  return `approval: ${approval.replaceAll("_", " ")} | policy: ${policy.replaceAll("_", " ")} | detection: ${detection.replaceAll("_", " ")} | cwd: ${execution.cwd}`;
}

function summarizeLatestQueueEntry(entry: QueuedPrompt | undefined) {
  if (!entry) return "";
  const compact = entry.text.replace(/\s+/g, " ").trim();
  return compact.length > 58 ? `${compact.slice(0, 58)}...` : compact;
}

function formatTerminalResult(result: CommandResult) {
  return [
    `$ ${result.command}`,
    `cwd: ${result.cwd}`,
    `risk: ${result.risk} status: ${result.status}${typeof result.exitCode === "number" ? ` exit=${result.exitCode}` : ""}`,
    result.provenance
      ? `approval: ${(result.provenance.approvalSource ?? "unknown").replaceAll("_", " ")} | policy: ${(result.provenance.policyDecision ?? "unknown").replaceAll("_", " ")} | detection: ${(result.provenance.detectionSource ?? "unknown").replaceAll("_", " ")}`
      : "",
    result.diagnosis ? `diagnosis: ${result.diagnosis.category} | ${result.diagnosis.summary}` : "",
    result.diagnosis?.nextStep ? `next: ${result.diagnosis.nextStep}` : "",
    result.backgroundJob ? `background job: ${result.backgroundJob.status}${result.backgroundJob.processId ? ` pid=${result.backgroundJob.processId}` : ""}` : "",
    normalizeTerminalText(result.message ?? ""),
    normalizeTerminalText(result.stdout),
    normalizeTerminalText(result.stderr)
  ]
    .filter(Boolean)
    .join("\n");
}

function commandSafetySettings(settings: SafetySettings) {
  return {
    blockDangerousCommands: settings.blockDangerousCommands,
    redactSecrets: settings.redactSecrets,
    allowNetworkCommands: settings.allowNetworkCommands,
    autoRunMediumCommands: settings.autoRunMediumCommands,
    autoRunBackgroundCommands: settings.autoRunBackgroundCommands,
    autoRunNetworkCommands: settings.autoRunNetworkCommands
  };
}

async function applyRuntimePatchWithRetry(sessionId: string, patchId: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await applyRuntimePatch(sessionId, patchId);
    } catch (error) {
      lastError = error;
      if (!/proposal_not_found|Patch proposal not found/i.test(String(error))) break;
      await new Promise((resolve) => window.setTimeout(resolve, 150));
    }
  }
  throw lastError;
}

async function persistPatchApprovalForRust(sessionId: string, proposal: AgentRuntimeSession["patchProposals"][number]) {
  try {
    await appendSessionEvent(sessionId, "runtime.patch.proposed", {
      type: "runtime.patch.proposed",
      sessionId,
      proposal: { ...proposal, status: "proposed" }
    });
  } catch {
    // Session might not be mirrored to Rust yet; non-critical projection will retry.
  }
  try {
    await appendSessionEvent(sessionId, "runtime.patch.approved", {
      type: "runtime.patch.approved",
      sessionId,
      proposal: { ...proposal, status: "approved" }
    });
  } catch {
    // Session might not be mirrored to Rust yet; non-critical projection will retry.
  }
}

function normalizeTerminalText(text: string) {
  if (!text) return "";
  return text.replace(
    /Serving HTTP on :: port (\d+) \(http:\/\/\[\:\:\]:(\d+)\/\) \.\.\./g,
    (_match, shownPort, urlPort) =>
      `Serving HTTP on port ${shownPort}.\nLocal preview: http://127.0.0.1:${urlPort}/\nOriginal server output: http://[::]:${urlPort}/`
  );
}

function shouldDescribeBackground(command: string) {
  return /\b(dev|serve|http\.server|vite|next dev|react-scripts start)\b/i.test(command);
}

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function legacyStorageKey(key: string) {
  return key.replace(/^hivo\./, "orchcode.");
}

function migrateLegacyStorageKeys() {
  for (const key of MIGRATED_STORAGE_KEYS) {
    if (localStorage.getItem(key) !== null) continue;
    const legacyValue = localStorage.getItem(legacyStorageKey(key));
    if (legacyValue !== null) {
      localStorage.setItem(key, legacyValue);
    }
  }
}

function pruneExpiredSessionTokens(tokens: Record<string, StoredSessionToken>) {
  const now = Date.now();
  return Object.fromEntries(
    Object.entries(tokens).filter(([, value]) => {
      const expiresAt = Date.parse(value.expiresAt);
      return Number.isFinite(expiresAt) && expiresAt > now;
    })
  );
}

function getPersistedSessionToken(tokens: Record<string, StoredSessionToken>, sessionId: string) {
  const record = tokens[sessionId];
  if (!record) return undefined;
  const expiresAt = Date.parse(record.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return undefined;
  return record;
}

function HivoMascot({ visible, raised }: { visible: boolean; raised: boolean }) {
  if (!visible) return null;
  return (
    <div className={`hivo-mascot ${raised ? "raised" : ""}`} aria-hidden="true">
      <img src="/hivo-icon.png" alt="" />
    </div>
  );
}

function persistRecentWorkspaces(entries: RecentWorkspaceEntry[]) {
  localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify(entries));
}

function persistRecentSessions(entries: RecentSessionEntry[]) {
  localStorage.setItem(RECENT_SESSIONS_KEY, JSON.stringify(entries));
}

function upsertRecentWorkspace(
  current: RecentWorkspaceEntry[],
  workspace: WorkspaceInfo,
  sessionId?: string
) {
  const nextEntry: RecentWorkspaceEntry = {
    path: workspace.path,
    name: workspace.name,
    lastOpenedAt: new Date().toISOString(),
    lastSessionId: sessionId
  };
  return [nextEntry, ...current.filter((entry) => entry.path !== workspace.path)].slice(0, MAX_RECENT_WORKSPACES);
}

function upsertRecentSession(
  current: RecentSessionEntry[],
  session: AgentRuntimeSession,
  workspace: WorkspaceInfo,
  protectedSessionIds: string[]
) {
  const existingEntry = current.find((entry) => entry.id === session.id);
  const derivedTitle = deriveDisplaySessionTitle(session, existingEntry?.title);
  if (!derivedTitle) {
    return retainRecentSessions(current.filter((entry) => entry.id !== session.id), MAX_RECENT_SESSIONS, protectedSessionIds);
  }
  const existing = current.find((entry) => entry.id === session.id);
  const nextEntry: RecentSessionEntry = {
    id: session.id,
    workspacePath: workspace.path,
    workspaceName: workspace.name,
    // Once a useful title exists it never changes due to new replies or errors.
    title: existing && isUsableChatTitle(existing.title) ? existing.title : derivedTitle,
    status: humanSessionStatus(session, false),
    updatedAt: session.updatedAt,
    lastViewedAt: existing?.lastViewedAt
  };
  return retainRecentSessions([nextEntry, ...current.filter((entry) => entry.id !== session.id)], MAX_RECENT_SESSIONS, protectedSessionIds);
}

function deriveSessionTitle(session: AgentRuntimeSession, fallbackTitle?: string) {
  return chooseSessionTitle(session.messages, fallbackTitle ?? "");
}

function deriveDisplaySessionTitle(session: AgentRuntimeSession, fallbackTitle?: string) {
  return chooseSessionTitle(session.messages, fallbackTitle ?? "");
}

function isLowSignalSessionTitleCandidate(value: string) {
  if (!value) return true;
  return [
    /^use a deterministic\b/i,
    /^working on your request\b/i,
    /^completed\b/i,
    /^reload\b/i,
    /^reloaded\b/i,
    /^hot reload\b/i,
    /^verification passed\b/i,
    /^preview available\b/i,
    /^explain\b/i,
    /^analyze\b/i,
    /^fix\b/i,
    /^edit\b/i,
    /^update\b/i,
    /^اشرح\b/i,
    /^حلل\b/i,
    /^صلح\b/i,
    /^عدل\b/i,
    /^i (inspected|selected|prepared|could not)\b/i,
    /^select a workspace\b/i,
    /^workspace open\b/i,
    /^full access\b/i,
    /\bappears to be a\b.*\bworkspace\b/i,
    /\bworkspace with \d+ scanned file\(s\)\b/i,
    /\bmain areas:\b/i
  ].some((pattern) => pattern.test(value));
}

function shouldBackfillSessionTitle(value: string) {
  return !isUsableChatTitle(value) || value === "Hivo" || isLowSignalSessionTitleCandidate(value);
}

function truncateSessionLabel(value: string, max = 42) {
  const wordLimitedValue = limitSessionTitleWords(value);
  return wordLimitedValue.length > max ? `${wordLimitedValue.slice(0, max - 3).trimEnd()}...` : wordLimitedValue;
}

function limitSessionTitleWords(value: string, maxWords = MAX_SESSION_TITLE_WORDS) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length > maxWords ? words.slice(0, maxWords).join(" ") : value.trim();
}

function truncateLabel(value: string, max = 42) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function pathBasename(targetPath: string) {
  const compact = normalizeWorkspacePath(targetPath).replaceAll("\\", "/").replace(/\/$/, "");
  return compact.split("/").pop() || compact;
}

function buildFileExplorerTree(files: FileEntry[], filter: string) {
  const normalizedFilter = filter.trim().toLowerCase();
  const root: FileTreeNode = {
    key: ".",
    name: ".",
    path: ".",
    isDir: true,
    children: []
  };
  const nodeMap = new Map<string, FileTreeNode>([[".", root]]);

  const relevantFiles = files
    .filter((entry) => (normalizedFilter ? entry.path.toLowerCase().includes(normalizedFilter) : true))
    .sort((left, right) => left.path.localeCompare(right.path));

  for (const entry of relevantFiles) {
    const parts = entry.path.split("/").filter(Boolean);
    if (!parts.length) continue;
    let currentPath = ".";
    let parent = root;
    for (let index = 0; index < parts.length; index += 1) {
      const name = parts[index]!;
      const nextPath = currentPath === "." ? name : `${currentPath}/${name}`;
      const isLeaf = index === parts.length - 1;
      let node = nodeMap.get(nextPath);
      if (!node) {
        node = {
          key: nextPath,
          name,
          path: nextPath,
          isDir: isLeaf ? entry.isDir : true,
          children: []
        };
        nodeMap.set(nextPath, node);
        parent.children.push(node);
      }
      if (!isLeaf) node.isDir = true;
      parent = node;
      currentPath = nextPath;
    }
  }

  const sortChildren = (nodes: FileTreeNode[]) => {
    nodes.sort((left, right) => {
      if (left.isDir && !right.isDir) return -1;
      if (!left.isDir && right.isDir) return 1;
      return left.name.localeCompare(right.name);
    });
    for (const node of nodes) {
      if (node.children.length) sortChildren(node.children);
    }
  };

  sortChildren(root.children);
  return root.children;
}

function defaultExpandedExplorerDirs(files: FileEntry[]) {
  const expanded = new Set<string>();
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    if (parts.length > 1) {
      expanded.add(parts[0]!);
    }
    if (parts.length > 2) {
      expanded.add(`${parts[0]!}/${parts[1]!}`);
    }
  }
  return [...expanded];
}

function containsArabic(value: string) {
  return /[\u0600-\u06FF]/.test(value);
}

function shouldSuggestPlanMode(prompt: string, planModeEnabled: boolean) {
  if (planModeEnabled) return false;
  const compact = prompt.trim();
  if (!compact) return false;
  if (compact.length >= 160) return true;
  return /\b(plan|review|analyze|understand|architecture|approach)\b/i.test(compact)
    || /(خطة|حلل|راجع|افهم|معمارية|اقترح)/.test(compact);
}

function buildSidebarProjects(input: {
  workspace: WorkspaceInfo | null;
  runtimeSession: AgentRuntimeSession | null;
  recentWorkspaces: RecentWorkspaceEntry[];
  recentSessions: RecentSessionEntry[];
  pinnedSessionIds: string[];
  agentBusy: boolean;
  runtimeConnectionState: "connected" | "disconnected";
}) {
  const pinnedSessionIdSet = new Set(input.pinnedSessionIds);
  const grouped = new Map<string, {
    path: string;
    name: string;
    lastOpenedAt: string;
    isActive: boolean;
    sessions: RecentSessionEntry[];
  }>();

  for (const workspaceEntry of input.recentWorkspaces) {
    grouped.set(workspaceEntry.path, {
      path: workspaceEntry.path,
      name: workspaceEntry.name,
      lastOpenedAt: workspaceEntry.lastOpenedAt,
      isActive: workspaceEntry.path === input.workspace?.path,
      sessions: []
    });
  }

  if (input.workspace) {
    grouped.set(input.workspace.path, {
      path: input.workspace.path,
      name: input.workspace.name,
      lastOpenedAt: new Date().toISOString(),
      isActive: true,
      sessions: grouped.get(input.workspace.path)?.sessions ?? []
    });
  }

  for (const sessionEntry of input.recentSessions) {
    const sidebarSessionEntry = {
      ...sessionEntry,
      title: truncateSessionLabel(sessionEntry.title)
    };
    const existing = grouped.get(sessionEntry.workspacePath);
    if (existing) {
      existing.sessions.push(sidebarSessionEntry);
      existing.lastOpenedAt = existing.lastOpenedAt > sessionEntry.updatedAt ? existing.lastOpenedAt : sessionEntry.updatedAt;
    } else {
      grouped.set(sessionEntry.workspacePath, {
        path: sessionEntry.workspacePath,
        name: sessionEntry.workspaceName,
        lastOpenedAt: sessionEntry.updatedAt,
        isActive: sessionEntry.workspacePath === input.workspace?.path,
        sessions: [sidebarSessionEntry]
      });
    }
  }

  if (input.runtimeSession && input.workspace) {
    const existingActiveEntry = grouped.get(input.workspace.path)?.sessions.find((entry) => entry.id === input.runtimeSession?.id);
    const savedTitle = input.recentSessions.find((entry) => entry.id === input.runtimeSession?.id)?.title;
    const activeTitle = titleForActiveSession(deriveDisplaySessionTitle(input.runtimeSession), savedTitle ?? existingActiveEntry?.title);
    const activeEntry: RecentSessionEntry = {
      id: input.runtimeSession.id,
      workspacePath: input.workspace.path,
      workspaceName: input.workspace.name,
      title: activeTitle || "Hivo",
      status: humanSessionStatus(input.runtimeSession, input.agentBusy, input.runtimeConnectionState),
      updatedAt: input.runtimeSession.updatedAt
    };
    const project = grouped.get(input.workspace.path);
    if (project && activeTitle) {
      project.sessions = [activeEntry, ...project.sessions.filter((entry) => entry.id !== activeEntry.id)];
      project.isActive = true;
      project.lastOpenedAt = activeEntry.updatedAt;
    }
  }

  return [...grouped.values()]
    .map((project) => ({
      ...project,
      sessions: project.sessions
        .filter((entry, index, array) => array.findIndex((candidate) => candidate.id === entry.id) === index)
        .sort((left, right) => {
          const leftPinned = pinnedSessionIdSet.has(left.id);
          const rightPinned = pinnedSessionIdSet.has(right.id);
          if (leftPinned && !rightPinned) return -1;
          if (!leftPinned && rightPinned) return 1;
          return right.updatedAt.localeCompare(left.updatedAt);
        })
    }))
    .sort((left, right) => {
      if (left.isActive && !right.isActive) return -1;
      if (!left.isActive && right.isActive) return 1;
      return right.lastOpenedAt.localeCompare(left.lastOpenedAt);
    });
}

function formatRelativeDate(value: string) {
  const delta = Date.now() - Date.parse(value);
  if (!Number.isFinite(delta)) return "";
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function formatMessageTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function shortenPath(targetPath: string) {
  const compact = targetPath.replaceAll("\\", "/");
  return compact.length > 28 ? `...${compact.slice(-28)}` : compact;
}

function normalizeWorkspacePath(targetPath: string) {
  return targetPath.startsWith("\\\\?\\") ? targetPath.slice(4) : targetPath;
}

function isSafeRelativeFilePath(targetPath: string) {
  const normalized = targetPath.replaceAll("\\", "/");
  return Boolean(normalized)
    && !normalized.startsWith("/")
    && !/^[A-Za-z]:/.test(normalized)
    && !normalized.split("/").some((part) => part === ".." || part === "");
}

function SettingsDialog({
  currentConfig,
  hivoPetVisible,
  onHivoPetVisibleChange,
  onClose,
  onBack,
  onSaved,
  onCleared
}: {
  currentConfig: ModelProviderConfig | null;
  hivoPetVisible: boolean;
  onHivoPetVisibleChange: (visible: boolean) => void;
  onClose: () => void;
  onBack?: () => void;
  onSaved: (config: ModelProviderConfig) => void;
  onCleared: () => void;
}) {
  const { t, language } = useLocale();
  useDismiss(true, ".settings-modal", onClose);
  const [form, setForm] = useState<ModelProviderConfigInput>(() =>
    currentConfig
      ? {
        id: currentConfig.id,
        providerType: currentConfig.providerType,
        providerName: currentConfig.providerName,
        baseUrl: currentConfig.baseUrl,
        selectedModel: currentConfig.selectedModel,
        routerModel: currentConfig.routerModel ?? "",
        verifierModel: currentConfig.verifierModel ?? "",
        embeddingModel: currentConfig.embeddingModel ?? "",
        apiKey: ""
      }
      : defaultProviderForm
  );
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [status, setStatus] = useState<ModelProviderConfig | null>(currentConfig);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function applyPreset(preset: ProviderPreset) {
    setForm((current) => ({
      ...current,
      providerType: preset.providerType,
      providerName: preset.providerName,
      baseUrl: preset.baseUrl,
      selectedModel: preset.providerType === "ollama" ? "" : current.selectedModel
    }));
    setModels([]);
    setError("");
  }

  async function refreshModels() {
    setBusy(true);
    setError("");
    try {
      const nextModels = await listAvailableModels(form);
      setModels(nextModels);
      if (nextModels.length === 0) {
        setError("No models were returned by the provider.");
      } else if (!form.selectedModel) {
        setForm((current) => ({ ...current, selectedModel: nextModels[0]?.name ?? "" }));
      }
    } catch (refreshError) {
      setError(String(refreshError));
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    setBusy(true);
    setError("");
    try {
      const result = await validateModelProvider(form);
      setStatus(result);
      if (!result.isValid) {
        setError(result.lastValidationError ?? "Provider is invalid.");
      }
    } catch (validationError) {
      setError(String(validationError));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const result = await saveModelProviderConfig(form);
      setStatus(result);
      onSaved(result);
      if (!result.isValid) {
        setError(result.lastValidationError ?? "Provider saved but is invalid.");
      }
    } catch (saveError) {
      setError(String(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    try {
      await clearModelProviderConfig();
      setStatus(null);
      setForm(defaultProviderForm);
      setModels([]);
      onCleared();
    } catch (clearError) {
      setError(String(clearError));
    } finally {
      setBusy(false);
    }
  }

  const isOllama = form.providerType === "ollama";

  return (
    <div className="modal-backdrop">
      <div className="settings-modal">
        <div className="modal-title">
          
          <div>
            <h2>{t("Model Provider Settings")}</h2>
            <p>{t("Use local Ollama for real coding runs. Recommended models: qwen2.5-coder:7b, llama3:8b, or your saved custom Ollama model.")}</p>
          </div>
          <button className="frame-icon-button" title={t("Close dialog")} aria-label={t("Close dialog")} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <StudioPreferences />

        <section className="settings-preferences">
          <h3>Hivo</h3>
          <label className="toggle-setting">
            <span>{t("Show interactive Hivo character")}</span>
            <StudioSpringCheck checked={hivoPetVisible} ariaLabel={t("Show interactive Hivo character")} onChange={onHivoPetVisibleChange} />
          </label>
        </section>

        <div className="preset-grid">
          {providerPresets.map((preset) => (
            <button key={preset.label} onClick={() => applyPreset(preset)}>
              {preset.label}
            </button>
          ))}
        </div>

        <div className="settings-grid">
          <label>
            {t("Provider type")}
            <StudioGlideSelect ariaLabel={t("Provider type")} width={260} value={form.providerType} options={[{ value: "ollama", label: t("Ollama local provider") }, { value: "openai_compatible", label: t("OpenAI-compatible cloud/private provider") }]} onChange={(v) => setForm((current) => ({ ...current, providerType: v as ModelProviderType }))} />
          </label>

          <label>
            {t("Provider name")}
            <input
              value={form.providerName}
              onChange={(event) => setForm((current) => ({ ...current, providerName: event.target.value }))}
            />
          </label>

          <label>
            {t("Base URL")}
            <input
              value={form.baseUrl}
              onChange={(event) => setForm((current) => ({ ...current, baseUrl: event.target.value }))}
            />
          </label>

          {!isOllama ? (
            <label>
              {t("API key")}
              <input
                type="password"
                value={form.apiKey ?? ""}
                onChange={(event) => setForm((current) => ({ ...current, apiKey: event.target.value }))}
                placeholder={t("Stored securely in a future module")}
              />
            </label>
          ) : null}

          <label>
            {t("Selected model")}
            {models.length > 0 ? (
              <StudioGlideSelect ariaLabel={t("Selected model")} width={260} value={form.selectedModel} options={models.map((model) => ({ value: model.name, label: model.name }))} onChange={(v) => setForm((current) => ({ ...current, selectedModel: v }))} />
            ) : (
              <input
                value={form.selectedModel}
                onChange={(event) => setForm((current) => ({ ...current, selectedModel: event.target.value }))}
                placeholder={t(isOllama ? "qwen2.5-coder:7b or llama3:8b" : "OpenAI-compatible execution is not available yet")}
              />
            )}
          </label>

          <label>
            {t("Router model")}
            <input
              value={form.routerModel ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, routerModel: event.target.value }))}
              placeholder={t("Defaults to selected model")}
            />
            <small>{t("Optional fast model for turn understanding and route decisions.")}</small>
          </label>

          <label>
            {t("Verifier model")}
            <input
              value={form.verifierModel ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, verifierModel: event.target.value }))}
              placeholder={t("Defaults to selected model")}
            />
            <small>{t("Optional independent model for claim and evidence verification.")}</small>
          </label>

          <label>
            {t("Embedding model")}
            <input
              value={form.embeddingModel ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, embeddingModel: event.target.value }))}
              placeholder={isOllama ? "nomic-embed-text" : "text-embedding-3-small"}
            />
            <small>{t("Required only for deep project-understanding questions.")}</small>
          </label>
        </div>

        <div className="settings-actions">
          <button onClick={refreshModels} disabled={busy}>
            <RefreshCw size={15} />
            {t(isOllama ? "Refresh Ollama Models" : "Refresh Models")}
          </button>
          <button onClick={validate} disabled={busy}>
            {t("Validate")}
          </button>
          <button className="primary-button" onClick={save} disabled={busy}>
            {t("Save")}
          </button>
          <button className="danger-button" onClick={clear} disabled={busy}>
            <Trash2 size={15} />
            {t("Clear")}
          </button>
        </div>

        <div className={status?.isValid ? "connection-status valid" : "connection-status invalid"}>
          {t(status?.isValid ? "Valid" : status ? "Invalid" : form.selectedModel ? "Not saved yet. Press Save to connect." : "Not configured")}
          {status?.lastValidatedAt ? <span>{t("Last checked")}: <bdi>{formatCheckedAt(status.lastValidatedAt, language)}</bdi></span> : null}
        </div>
        {error ? <div className="settings-error">{error}</div> : null}
      </div>
    </div>
  );
}
