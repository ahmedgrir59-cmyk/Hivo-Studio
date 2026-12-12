import { useEffect, useRef, useState, useCallback } from "react";
import { Check, CircleAlert, Clock, Code2, Sparkles } from "lucide-react";
import { PetRig } from "./PetRig";
import { useLocale } from "./locale";
import { petMood, heroPetMood, HERO_PET_TIMING, type HeroPetMood } from "./pet-mood";

const states = {
  ready: ["Hivo is ready", Sparkles], thinking: ["Hivo is thinking", Sparkles], working: ["Hivo is working", Code2],
  success: ["Hivo completed the task", Check], error: ["Hivo encountered a problem", CircleAlert], waiting: ["Hivo is waiting for approval", Clock]
} as const;
export function HivoPet({ hero = false, status, stage, busy = false, draft = "" }: { hero?: boolean; status?: string; stage?: string; busy?: boolean; draft?: string }) {
  const { t } = useLocale();
  const runtimeMood = petMood(status, busy, stage);
  const ref = useRef<HTMLSpanElement>(null);
  const [hidden, setHidden] = useState(() => document.hidden);
  const [offscreen, setOffscreen] = useState(false);
  const [celebrating, setCelebrating] = useState(runtimeMood === "success");
  useEffect(() => {
    setCelebrating(runtimeMood === "success");
    if (runtimeMood !== "success") return;
    const timer = window.setTimeout(() => setCelebrating(false), 1000);
    return () => window.clearTimeout(timer);
  }, [runtimeMood]);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry?.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [heroMood, setHeroMood] = useState<HeroPetMood>("ready");
  const [interaction, setInteraction] = useState<"typing" | "hover" | "none">("none");
  const [activity, setActivity] = useState(0);
  const [waking, setWaking] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const [fluttering, setFluttering] = useState(false);
  const [gaze, setGaze] = useState({x:0,y:13});
  const previousDraft = useRef(draft);
  const typingUntil = useRef(0);
  const lastPointerRender = useRef(0);
  const lastActivity = useRef(Date.now());
  const inactive = hidden || offscreen;
  const touch = useCallback((kind: "typing" | "hover" | "none") => {
    lastActivity.current = Date.now();
    setInteraction(kind);
    setActivity(n => n + 1);
  }, []);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (hero && previousDraft.current !== draft) {
      const composer = document.querySelector<HTMLTextAreaElement>(".composer-input-frame textarea");
      const pet = ref.current?.getBoundingClientRect();
      const box = composer?.getBoundingClientRect();
      if (pet && box) {
        const fraction = Math.min(1, (composer!.selectionStart ?? draft.length) / Math.max(12, Math.floor(box.width / 8)));
        const rtl = getComputedStyle(composer!).direction === "rtl";
        const x = box.left + box.width * (rtl ? 1-fraction : fraction);
        setGaze({x: Math.max(-14,Math.min(14,(x-pet.left-pet.width/2)/16)),y: 14});
        ref.current?.style.setProperty("--hivo-pet-x", "0px");
        ref.current?.style.setProperty("--hivo-pet-y", "5px");
        ref.current?.style.setProperty("--hivo-pet-turn", "0deg");
      }
      typingUntil.current = Date.now() + HERO_PET_TIMING.attention;
      touch("typing");
    }
    previousDraft.current = draft;
  }, [hero, draft, touch]);
  // Follow the pointer within the welcome pane, not just over the mascot. The
  // CSS transforms are bounded and independent of layout; no global frame loop.
  useEffect(() => {
    const node = ref.current;
    if (!hero || busy || inactive || reduced || !node) return;
    const area = node.closest(".hero-panel") ?? node.closest(".studio-shell") ?? node.parentElement;
    if (!area) return;
    const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    const onMove = (event: Event) => {
      const e = event as PointerEvent;
      if (e.pointerType === "touch" || Date.now() < typingUntil.current) return;
      const now = Date.now();
      if (now - lastPointerRender.current < 100) return;
      lastPointerRender.current = now;
      const box = node.getBoundingClientRect();
      const dx = (e.clientX - box.left - box.width / 2) / Math.max(1, box.width);
      const dy = (e.clientY - box.top - box.height / 2) / Math.max(1, box.height);
      setGaze({ x: clamp(dx * 19, 14), y: clamp(dy * 16, 14) });
      node.style.setProperty("--hivo-pet-x", `${clamp(dx * 12, 12)}px`);
      node.style.setProperty("--hivo-pet-y", `${clamp(dy * 7, 8)}px`);
      node.style.setProperty("--hivo-pet-turn", `${clamp(dx * 6, 7)}deg`);
      touch("hover");
    };
    const onLeave = () => {
      for (const key of ["--hivo-pet-x", "--hivo-pet-y", "--hivo-pet-turn"]) node.style.removeProperty(key);
    };
    area.addEventListener("pointermove", onMove, { passive: true });
    area.addEventListener("pointerleave", onLeave);
    return () => { area.removeEventListener("pointermove", onMove); area.removeEventListener("pointerleave", onLeave); onLeave(); };
  }, [hero, busy, inactive, reduced, touch]);
  useEffect(() => {
    if (!hero || busy || inactive) return;
    const elapsed = Math.max(0, Date.now() - lastActivity.current);
    const update = () => setHeroMood(heroPetMood(Math.max(0, Date.now() - lastActivity.current), interaction));
    update();
    const timers = [HERO_PET_TIMING.attention, HERO_PET_TIMING.bored, HERO_PET_TIMING.sleep]
      .filter(at => at > elapsed).map(at => window.setTimeout(update, at - elapsed));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [hero, busy, inactive, activity, interaction]);
  const previousMood = useRef<HeroPetMood>("ready");
  useEffect(() => {
    const wasSleeping = previousMood.current === "sleep" || previousMood.current === "bored";
    previousMood.current = heroMood;
    if (!hero || inactive || reduced || busy || !wasSleeping || heroMood !== "attention") { setWaking(false); return; }
    setWaking(true);
    const timer = window.setTimeout(() => setWaking(false), HERO_PET_TIMING.wake);
    return () => window.clearTimeout(timer);
  }, [hero, heroMood, inactive, reduced, busy]);
  useEffect(() => {
    setBlinking(false); setFluttering(false);
    if (!hero || inactive || reduced || busy || heroMood !== "ready") return;
    let repeat = 0, blinkTimer = 0, wingTimer = 0;
    const flutter = () => { setFluttering(true); wingTimer = window.setTimeout(() => setFluttering(false), 700); };
    const schedule = () => { repeat = window.setTimeout(() => {
      setBlinking(true); flutter();
      blinkTimer = window.setTimeout(() => { setBlinking(false); schedule(); }, HERO_PET_TIMING.blinkDuration);
    }, HERO_PET_TIMING.blink); };
    flutter(); schedule();
    return () => { window.clearTimeout(repeat); window.clearTimeout(blinkTimer); window.clearTimeout(wingTimer); };
  }, [hero, inactive, reduced, busy, heroMood]);
  const mood = hero && !busy ? heroMood : runtimeMood;
  const trackEyes = !blinking && (mood === "attention" || mood === "thinking" || mood === "working" || mood === "waiting");
  const [runtimeLabel, Icon] = states[runtimeMood];
  const label = hero && !busy ? ({ ready: "Hivo is ready", attention: "Hivo is listening", bored: "Hivo is getting sleepy", sleep: "Hivo is asleep" } as const)[heroMood] : runtimeLabel;
  const sprite = mood === "working" || mood === "waiting" ? "thinking" : mood === "success" && !celebrating ? "ready" : blinking && mood === "ready" ? "sleep" : mood;
  return <span ref={ref} className={`hivo-pet hivo-pet--${hero ? "hero" : "avatar"}`} data-mood={mood} data-waking={waking} data-blinking={blinking} data-fluttering={fluttering} data-hidden={inactive} title={t(label)} role="img" aria-label={t(label)} >
    <PetRig hero={hero} sprite={sprite} gazeX={mood === "attention" ? gaze.x : mood === "thinking" ? 10 : -7} gazeY={mood === "attention" ? gaze.y : mood === "thinking" ? -13 : 5} trackEyes={trackEyes} />
    {hero && mood === "sleep" ? <span className="hivo-pet-sleep" aria-hidden="true">Z<small>z</small></span> : hero && mood === "thinking" ? <span className="hivo-pet-sleep" aria-hidden="true">…</span> : null}
    {!hero ? <span className="hivo-pet-mark" aria-hidden="true"><Icon size={10} /></span> : null}
  </span>;
}
