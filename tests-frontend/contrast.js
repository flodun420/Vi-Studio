// Contrast of every text of the matching nodes against all the colors that can be behind it.
export function contrasts(page,selector='.daily-widget *'){
 return page.evaluate(selector=>{
  // color-mix() computes to color(srgb r g b), with channels from 0 to 1.
  const read=text=>(text.match(/(?:rgba?\(|color\(srgb )[^)]*\)/g)||[]).map(c=>{const k=c.startsWith('color')?255:1,[r,g,b,a=1]=c.match(/[\d.]+/g).map(Number);return {r:r*k,g:g*k,b:b*k,a}});
  const over=(top,under)=>({r:top.r*top.a+under.r*(1-top.a),g:top.g*top.a+under.g*(1-top.a),b:top.b*top.a+under.b*(1-top.a),a:1});
  const light=c=>{const [r,g,b]=[c.r,c.g,c.b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const ratio=(a,b)=>{const [hi,lo]=[light(a),light(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05)};
  // Every color that can be behind the node: the page, then each layer and gradient stop above it.
  function backgrounds(node){
   const chain=[];for(let n=node;n;n=n.parentElement)chain.unshift(n);
   let found=read(getComputedStyle(document.body).backgroundColor);
   for(const n of chain){
    const style=getComputedStyle(n);
    for(const color of read(style.backgroundColor))if(color.a)found=found.map(under=>over(color,under));
    const stops=read(style.backgroundImage).filter(c=>c.a);
    if(stops.length)found=[...found,...found.flatMap(under=>stops.map(c=>over(c,under)))];
   }
   return found;
  }
  return [...document.querySelectorAll(selector)].filter(n=>n.getClientRects().length&&[...n.childNodes].some(c=>c.nodeType===3&&c.textContent.trim()))
   .map(n=>({text:(n.closest('[data-widget]')?.dataset.widget||'view')+': '+n.textContent.trim().slice(0,30),
    ratio:Math.min(...backgrounds(n).map(under=>ratio(over(read(getComputedStyle(n).color)[0],under),under)))}));
 },selector);
}
