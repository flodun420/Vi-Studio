import {test} from 'node:test';
import {expect} from '@playwright/test';
import fs from 'node:fs';

// The style sheets hold nothing of the look before Aurora: no selector for a class that is gone,
// and no literal color outside the ones kept on purpose. Read from the files: no page is needed.
const FILES=['app','shell','music','planner','dashboard','vi-dice','timer'];
const read=name=>fs.readFileSync('web/'+name,'utf8');
const css=name=>read(name+'.css').replace(/\/\*[\s\S]*?\*\//g,'');
const scripts=fs.readdirSync('web').filter(n=>/\.(js|html)$/.test(n)).map(read).join('\n');
const text=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// Known when written whole, or put together from a start such as 'pl-'+view.
function known(name){
 // The copies of Vi's portrait rename its ids.
 name=name.replace(/^(pocketVX|focusVX)/,'vx');
 const parts=name.split('-');
 return new RegExp('(?<![\\w-])'+text(name)+'(?![\\w-])').test(scripts)||
  parts.slice(1).some((_,i)=>new RegExp('(?<![\\w-])'+text(parts.slice(0,i+1).join('-'))+'-(?:[\'"`]|\\$\\{)').test(scripts));
}
const selectors=name=>[...css(name).matchAll(/([^{}]+)\{/g)].map(m=>m[1].trim()).filter(s=>!s.startsWith('@')&&!/^(from|to|[\d.]+%)/.test(s));

for(const name of FILES)test(name+'.css names nothing that no page draws',()=>{
 const gone=new Set();
 for(const selector of selectors(name))
  for(const [,part] of selector.replace(/\[[^\]]*\]/g,'').matchAll(/[.#](-?[A-Za-z_][\w-]*)/g))if(!known(part))gone.add(part);
 expect([...gone]).toEqual([]);
});

// Literal colors kept on purpose. Everything else is a shared value of design-system.css.
const KEPT=[
 [/^box-shadow/,/#0{3,6}[0-9a-f]?[0-9a-f]?\b|#0[0-9a-f]{7}\b|rgba\(0,0,0/,'shadow: black, or nearly'],
 [/^(-webkit-)?mask-image/,/./,'mask, not a color'],
 [/#vx-|#entry-face|\.mini-vi|\.vi-hologram|\.vi-mark|\.vi-wave|\.vi-badge|\.orb-indicator|orb-listen|\[data-mode=listening\] svg|#71b8ff/,/./,'Vi: portrait, logo and states'],
 [/\.wt-legend|\.wt-track/,/./,'scale of the system monitor, from low to high'],
 [/diagnostic-dot\.orange|#vi-engine-menu\.attention|\.draft:after|data-pressure=medium|#ws\[data-state=pending\]/,/./,'warning: neither an error nor a success'],
 [/\.startup-error/,/./,'shown when the page could not start: needs no other file'],
 [/\.gm-position/,/./,'pin over a map, whatever its colors'],
 [/\.gm-picture/,/./,'gradient of each game, in the place of a picture'],
 [/\.lou-bars/,/./,'bars of a chart'],
 [/^-webkit-box-reflect/,/./,'reflection of the greeting'],
 [/\.dw-ring/,/./,'empty part of a ring'],
 [/^--widget-color|^--dw-soft|data-sky|data-kind=weather|data-kind=game/,/./,'own color of a tile, tint of the sky'],
 [/#new-project|data-history-tab="projects"/,/#8dbbff/,'Projects in the Assistant: the blue Flo chose'],
 [/^:root|^\[data-space=/,/./,'the shared values themselves']
];
for(const name of [...FILES,'design-system','voice-focus'])test(name+'.css has no color outside the shared values and the ones kept on purpose',()=>{
 const left=[];
 for(const [,selector,body] of css(name).matchAll(/([^{}]+)\{([^{}]*)\}/g))
  for(const line of body.split(';').map(d=>d.trim())){
   if(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|var\(--(bg|rail|panel2?|line|text|muted|cyan|violet|danger)\b/i.test(line))continue;
   if(!KEPT.some(([where,what])=>(where.test(line)||where.test(selector.trim()))&&what.test(line)))left.push(selector.trim()+' {'+line+'}');
  }
 expect(left).toEqual([]);
});
