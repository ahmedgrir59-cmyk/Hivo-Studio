import { useId, type CSSProperties } from "react";
import { topicIconKey } from "./topic-icons";
import {
  Archive, ArrowUpRight, Asterisk, Atom, BarChart3, Blocks, Bot, Box, BrainCircuit, Calculator, Bug, GraduationCap, Database, ShoppingBag, Smartphone, LockKeyhole,
  Brush, Check, Code2, FileCode2, FlaskConical, Flower2, Folder, FolderOpen,
  GitBranch, HeartPulse, History, Hospital, Layers3, Leaf, Lightbulb,
  MessageCircle, Monitor, Plus, Search, Settings2, ShieldCheck,
  Sparkles, TerminalSquare, Trash2, Waves, Workflow, FileText, Gamepad2, Wallet, Image as ImageIcon, Server, Mail, type LucideIcon
} from "lucide-react";

type IconTone = "amber" | "sage" | "teal" | "peach" | "lilac" | "slate";
type IconDefinition = { icon: LucideIcon; tone: IconTone };

/** Stable, semantic identities. Unknown projects deliberately receive a folder. */
const icons: Record<string, IconDefinition> = {
  calculator: { icon: Calculator, tone: "teal" },
  debug: { icon: Bug, tone: "peach" },
  database: { icon: Database, tone: "lilac" },
  data: { icon: BarChart3, tone: "teal" },
  education: { icon: GraduationCap, tone: "sage" },
  store: { icon: ShoppingBag, tone: "amber" },
  security: { icon: LockKeyhole, tone: "slate" },
  mobile: { icon: Smartphone, tone: "teal" },
  website: { icon: Monitor, tone: "teal" },
  robot: { icon: Bot, tone: "lilac" },
  "new-chat": { icon: Plus, tone: "amber" },
  add: { icon: Plus, tone: "amber" },
  feature: { icon: Blocks, tone: "sage" },
  build: { icon: Blocks, tone: "sage" },
  "build-a-feature": { icon: Blocks, tone: "sage" },
  code: { icon: Code2, tone: "teal" },
  coding: { icon: Code2, tone: "teal" },
  "improve-ui": { icon: Brush, tone: "peach" },
  design: { icon: Brush, tone: "peach" },
  test: { icon: FlaskConical, tone: "lilac" },
  testing: { icon: FlaskConical, tone: "lilac" },
  "test-project": { icon: FlaskConical, tone: "lilac" },
  analyze: { icon: BarChart3, tone: "teal" },
  analysis: { icon: BarChart3, tone: "teal" },
  project: { icon: Folder, tone: "sage" },
  workspace: { icon: Layers3, tone: "slate" },
  "open-workspace": { icon: FolderOpen, tone: "sage" },
  folder: { icon: Folder, tone: "sage" },
  files: { icon: FileCode2, tone: "slate" },
  file: { icon: FileCode2, tone: "slate" },
  chat: { icon: MessageCircle, tone: "teal" },
  model: { icon: Box, tone: "sage" },
  approval: { icon: ShieldCheck, tone: "amber" },
  permissions: { icon: ShieldCheck, tone: "amber" },
  history: { icon: History, tone: "teal" },
  archive: { icon: Archive, tone: "peach" },
  trash: { icon: Trash2, tone: "peach" },
  skills: { icon: Layers3, tone: "lilac" },
  settings: { icon: Settings2, tone: "sage" },
  search: { icon: Search, tone: "slate" },
  preview: { icon: Monitor, tone: "teal" },
  terminal: { icon: TerminalSquare, tone: "slate" },
  plan: { icon: Lightbulb, tone: "amber" },
  planning: { icon: Lightbulb, tone: "amber" },
  review: { icon: ShieldCheck, tone: "lilac" },
  completed: { icon: Check, tone: "sage" },
  agent: { icon: Bot, tone: "teal" },
  agents: { icon: Workflow, tone: "lilac" },
  branch: { icon: GitBranch, tone: "lilac" },
  explore: { icon: ArrowUpRight, tone: "teal" },
  sparkles: { icon: Sparkles, tone: "amber" },
  hospital: { icon: Hospital, tone: "teal" },
  health: { icon: HeartPulse, tone: "peach" },
  nlp: { icon: BrainCircuit, tone: "lilac" },
  landing: { icon: Leaf, tone: "teal" },
  asterisk: { icon: Asterisk, tone: "amber" },
  bloom: { icon: Flower2, tone: "peach" },
  wave: { icon: Waves, tone: "teal" },
  orbit: { icon: Atom, tone: "lilac" },
  docs: { icon: FileText, tone: "slate" },
  game: { icon: Gamepad2, tone: "lilac" },
  finance: { icon: Wallet, tone: "sage" },
  media: { icon: ImageIcon, tone: "peach" },
  server: { icon: Server, tone: "slate" },
  mail: { icon: Mail, tone: "teal" }
};

function iconFor(name: string, kind: "project" | "chat" = "project"): IconDefinition {
  const key = name.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (icons[key]) return icons[key];
  if (/hospital|clinic|medical|patient|مستشف|عياد|مرضى|مريض/.test(key)) return icons.hospital;
  if (/health|wellness|ehtimam|صحة|رعاية|اهتمام/.test(key)) return icons.health;
  if (/\bnlp\b|language|neural|لغات|لغوية/.test(key)) return icons.nlp;
  if (/landing|website|موقع|صفحة-هبوط/.test(key)) return icons.landing;
  if (/sales|analytics|data|مبيعات|بيانات|تحليل/.test(key)) return icons.analyze;
  if (/sign-in|auth|workflow|دخول|مصادقة/.test(key)) return icons.branch;
  if (/test|verify|اختبار|تحقق/.test(key)) return icons.test;
  if (/design|front-?end|interface|\bui\b|واجهة|تصميم/.test(key)) return icons.design;
  if (/feature|build|بناء|ميزة/.test(key)) return icons.feature;
  return icons[topicIconKey(name, kind)]!;
}

export interface SemanticIconProps {
  name: string;
  size?: number;
  className?: string;
  title?: string;
  variant?: "tile" | "plain";
  kind?: "project" | "chat";
}

export function SemanticIcon({ name, size = 32, className = "", title, variant = "tile", kind = "project" }: SemanticIconProps) {
  const { icon: Icon, tone } = iconFor(name, kind);
  return (
    <span
      className={`studio-icon studio-icon--${tone} studio-icon--${variant} ${className}`.trim()}
      style={{ "--studio-icon-size": `${size}px` } as CSSProperties}
      title={title}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <Icon size={variant === "plain" ? size : Math.max(12, Math.round(size * 0.59))} strokeWidth={1.8} />
    </span>
  );
}

export interface BeeImageProps {
  className?: string;
  alt?: string;
  size?: number;
  variant?: "brand" | "hero" | "avatar";
}

/** The original Hivo character remains the identity in every surface. */
export function BeeImage({ className = "", alt = "Hivo", size, variant = "brand" }: BeeImageProps) {
  return (
    <img
      className={`studio-bee studio-bee--${variant} ${className}`.trim()}
      src="/hivo-bee.png"
      alt={alt}
      aria-hidden={alt === "" ? true : undefined}
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      onError={(event) => {
        const image = event.currentTarget;
        if (image.dataset.fallback !== "true") {
          image.dataset.fallback = "true";
          image.src = "/hivo-icon.png";
        }
      }}
    />
  );
}

export function WingBackdrop({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const wingId = `hivo-wing-${id}`;
  const fillId = `hivo-wing-fill-${id}`;
  const veinId = `hivo-wing-vein-${id}`;
  return (
    <div className={`studio-backdrop ${className}`.trim()} aria-hidden="true">
      <svg className="studio-wing studio-wing--top" viewBox="0 0 680 500" fill="none">
        <defs>
          <linearGradient id={fillId} x1="120" y1="30" x2="620" y2="390" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--wing-amber)" stopOpacity="0.1" />
            <stop offset="0.5" stopColor="var(--wing-sage)" stopOpacity="0.21" />
            <stop offset="1" stopColor="var(--wing-peach)" stopOpacity="0.31" />
          </linearGradient>
          <linearGradient id={veinId} x1="100" y1="0" x2="640" y2="400" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--wing-vein)" stopOpacity="0.75" />
            <stop offset="0.6" stopColor="var(--wing-vein)" stopOpacity="0.64" />
            <stop offset="1" stopColor="var(--wing-amber)" stopOpacity="0.6" />
          </linearGradient>
          <g id={wingId}>
            <path d="M651 416C512 298 360 271 249 196C153 131 99 65 55-23C246-27 402 13 501 92C605 174 631 288 651 416Z" fill={`url(#${fillId})`} stroke={`url(#${veinId})`} strokeWidth="1.3" />
            <path d="M651 416C483 315 338 375 240 309C148 247 102 119 55-23C193 110 241 145 323 185C462 253 520 326 651 416Z" fill={`url(#${fillId})`} stroke={`url(#${veinId})`} strokeWidth="1.2" />
            <g stroke={`url(#${veinId})`} strokeWidth="1.3" strokeLinecap="round">
              <path d="M58-19C185 110 284 167 391 228C496 289 578 356 650 415" />
              <path d="M104 24C225 85 265 4 345 24" />
              <path d="M185 95C299 151 355 105 418 95" />
              <path d="M281 164C311 104 317 60 289 12" />
              <path d="M357 208C425 226 465 191 529 194" />
              <path d="M415 244C416 173 403 126 374 61" />
              <path d="M525 327C504 255 504 211 508 151" />
              <path d="M134 141C218 186 255 244 273 326" />
              <path d="M212 199C280 222 330 247 360 346" />
              <path d="M281 164C303 213 318 252 357 280C411 318 469 278 514 312" />
              <path d="M178 224C218 236 258 234 290 226" />
              <path d="M341 341C392 331 414 318 431 296" />
              <path d="M482 349C514 335 547 343 584 367" />
            </g>
            <g stroke={`url(#${veinId})`} strokeWidth="0.65" opacity="0.45">
              <path d="M114 0C195 41 206 25 247 4M150 61C217 78 249 64 279 40M210 112C257 137 291 129 320 118M330 192C371 184 399 175 414 147M459 270C468 238 466 212 451 189M186 167C206 199 219 222 223 255M285 278C310 286 338 285 357 280M384 241C375 267 372 284 382 302M557 335C568 306 569 282 563 248" />
            </g>
          </g>
        </defs>
        <use href={`#${wingId}`} />
      </svg>
      <svg className="studio-wing studio-wing--bottom" viewBox="0 0 680 500" fill="none">
        <use href={`#${wingId}`} />
      </svg>
      <svg className="studio-honeycomb" viewBox="0 0 174 242" fill="none">
        <g stroke="currentColor" strokeWidth="1.5">
          <path d="m107 4 20 35-20 35H67L47 39 67 4Z" />
          <path d="m65 78 20 35-20 35H25L5 113l20-35Z" />
          <path d="m128 113 20 35-20 35H88l-20-35 20-35Z" opacity="0.65" />
          <path d="m86 187 15 26-15 26H56l-15-26 15-26Z" opacity="0.3" />
        </g>
      </svg>
    </div>
  );
}
