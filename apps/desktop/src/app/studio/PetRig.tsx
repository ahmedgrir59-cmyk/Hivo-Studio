import { useId } from "react";

/** Original Hivo artwork, with independently pivoted wings and clipped moving pupils. */
export function PetRig({ hero, sprite, gazeX, gazeY, trackEyes }: {hero:boolean;sprite:string;gazeX:number;gazeY:number;trackEyes:boolean}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const eyePositions = [{x:171,y:235},{x:328,y:235}];
  return <svg viewBox="0 0 500 500" className={`studio-bee studio-bee--${hero ? "hero" : "avatar"} hivo-pet-rig`} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}wing`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff4ce" stopOpacity=".88"/><stop offset=".6" stopColor="#e6c78c" stopOpacity=".56"/><stop offset="1" stopColor="#927a55" stopOpacity=".32"/></linearGradient>
      {eyePositions.map((p,i)=><clipPath key={i} id={`${id}eye${i}`}><ellipse cx={p.x} cy={p.y} rx="43" ry="49"/></clipPath>)}
    </defs>
    <g className="hivo-rig-body">
    <g className="hivo-rig-left" >
      <path d="M132 239 C83 228 13 169 13 116 C13 81 46 75 73 102 C110 140 127 193 132 239Z" fill={`url(#${id}wing)`} stroke="#dfc48e" strokeWidth="2.5"/>
      <path d="M130 237 Q74 155 33 109 M101 194 Q55 187 32 156 M78 162 L65 112" fill="none" stroke="#ffefc8" strokeOpacity=".65" strokeWidth="2"/>
    </g>
    <g className="hivo-rig-right"><g transform="translate(500 0) scale(-1 1)">
      <path d="M132 239 C83 228 13 169 13 116 C13 81 46 75 73 102 C110 140 127 193 132 239Z" fill={`url(#${id}wing)`} stroke="#dfc48e" strokeWidth="2.5"/>
      <path d="M130 237 Q74 155 33 109 M101 194 Q55 187 32 156 M78 162 L65 112" fill="none" stroke="#ffefc8" strokeOpacity=".65" strokeWidth="2"/>
    </g></g>
    <image href={`/hivo-pet/${sprite}.webp`} width="500" height="500"/>
    {trackEyes && eyePositions.map((p,i)=><g key={i} clipPath={`url(#${id}eye${i})`}>
      <ellipse cx={p.x} cy={p.y} rx="44" ry="50" fill="#211912"/>
      <g className="hivo-rig-pupil" style={{transform:`translate(${gazeX}px, ${gazeY}px)`}}>
        <ellipse cx={p.x} cy={p.y} rx="33" ry="39" fill="#070605" stroke="#54381e" strokeWidth="3"/>
        <ellipse cx={p.x-12} cy={p.y-19} rx="13" ry="10" transform={`rotate(-30 ${p.x-12} ${p.y-19})`} fill="#fff"/>
        <circle cx={p.x-24} cy={p.y-5} r="5.5" fill="#fff7e2"/><circle cx={p.x+16} cy={p.y-24} r="3" fill="#fff"/>
        <ellipse cx={p.x+14} cy={p.y+29} rx="7" ry="3" fill="#c7a477" opacity=".8"/>
      </g>
    </g>)}
    {sprite === "error" && <g stroke="#35241a" strokeWidth="8" strokeLinecap="round" opacity=".85"><path d="M143 188 L193 203"/><path d="M307 203 L357 188"/></g>}
    </g>
  </svg>;
}
