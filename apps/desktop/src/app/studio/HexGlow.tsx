import { useEffect, useRef } from "react";

type Props = { size?: number; className?: string; paused?: boolean };
export function cellLift(distance: number, radius: number) {
  const t = Math.max(0, 1 - distance / radius);
  return t * t * (3 - 2 * t);
}
/** Fixed honeycomb coordinates. Pointer changes height only, never position or angle. */
export function HexGlow({ size = 30, className = "", paused = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = ref.current, parent = element?.parentElement;
    const context = element?.getContext("2d");
    if (!element || !parent || !context) return;
    const canvas = element, host = parent, ctx = context;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, raf = 0, previous = 0, visible = true;
    let pointer: { x: number; y: number } | null = null;
    let cells: {x:number;y:number;lift:number}[] = [];
    const pitchX = Math.sqrt(3) * size, pitchY = 1.5 * size;
    const shell = host.closest(".studio-shell");
    const colors = () => {
      const theme = shell?.getAttribute("data-theme");
      return theme === "light" ? ["156,112,49", .16, .48] as const : ["238,183,76", .13, .47] as const;
    };
    const path = (x:number,y:number,r:number) => {
      ctx.beginPath();
      for(let i=0;i<6;i++){const a = Math.PI/6+i*Math.PI/3; const px=x+r*Math.cos(a),py=y+r*Math.sin(a);if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
      ctx.closePath();
    };
    function draw(now: number) {
      raf = 0;
      if (document.hidden || !visible) return;
      const dt = previous ? Math.min(50, now - previous) : 16; previous = now;
      const [rgb, base, accent] = colors();
      ctx.clearRect(0,0,width,height); ctx.lineWidth = 1;
      let moving = false;
      for (const c of cells) {
        const target = pointer && !paused && !media.matches ? cellLift(Math.hypot(c.x-pointer.x,c.y-pointer.y),size*3.6) : 0;
        c.lift += (target-c.lift)*(1-Math.exp(-dt/75));
        if(Math.abs(target-c.lift) > .002) moving = true; else c.lift = target;
        const rise = c.lift * 13, r = size - 2.3;
        if(rise > .15){path(c.x,c.y,r);ctx.strokeStyle=`rgba(${rgb},${base*.7})`;ctx.stroke();
          // short vertical side edges emphasize elevation; x coordinates remain fixed
          for(const a of [Math.PI/6,Math.PI/2,5*Math.PI/6]){const x=c.x+r*Math.cos(a),y=c.y+r*Math.sin(a);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y-rise);ctx.strokeStyle=`rgba(${rgb},${base+c.lift*.17})`;ctx.stroke();}}
        path(c.x,c.y-rise,r);ctx.fillStyle=`rgba(${rgb},${c.lift*.075})`;ctx.fill();ctx.strokeStyle=`rgba(${rgb},${base+c.lift*accent})`;ctx.stroke();
      }
      if(moving) wake(); else previous=0;
    }
    function wake(){if(!raf && visible && !document.hidden)raf=requestAnimationFrame(draw);}
    function resize(){const rect=host.getBoundingClientRect();width=host.clientWidth;height=host.clientHeight;const dpr=Math.min(window.devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.round(width*dpr));canvas.height=Math.max(1,Math.round(height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);cells=[];for(let row=-1;row<=height/pitchY+1;row++)for(let col=-1;col<=width/pitchX+1;col++)cells.push({x:col*pitchX+(row%2?pitchX/2:0),y:row*pitchY,lift:0});if(rect.width===0)pointer=null;wake();}
    const move=(e:PointerEvent)=>{const r=host.getBoundingClientRect();if(r.width&&r.height){pointer={x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height};wake();}};
    const leave=()=>{pointer=null;wake();};
    const visibility=()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;previous=0;pointer=null;}else wake();};
    const ro=new ResizeObserver(resize);ro.observe(host);
    const io=new IntersectionObserver(([e])=>{visible=!!e?.isIntersecting;if(visible)wake();else{cancelAnimationFrame(raf);raf=0;previous=0;pointer=null;}});io.observe(canvas);
    const mo=new MutationObserver(wake);if(shell)mo.observe(shell,{attributes:true,attributeFilter:["data-theme","data-tone"]});
    host.addEventListener("pointermove",move);host.addEventListener("pointerleave",leave);document.addEventListener("visibilitychange",visibility);media.addEventListener("change",wake);resize();
    return()=>{cancelAnimationFrame(raf);ro.disconnect();io.disconnect();mo.disconnect();host.removeEventListener("pointermove",move);host.removeEventListener("pointerleave",leave);document.removeEventListener("visibilitychange",visibility);media.removeEventListener("change",wake);};
  },[size,paused]);
  return <canvas ref={ref} className={`hex-glow ${className}`} aria-hidden="true" style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none"}}/>;
}
