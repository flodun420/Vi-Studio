// Colors a person gives to conversations, projects, notes and folders. They only change how a name looks.
const itemColors=[['Pink','#ff9aa5'],['Orange','#ffb27a'],['Yellow','#f4d06f'],['Green','#8fe3a5'],
 ['Cyan','#71dcd7'],['Blue','#8dbbff'],['Violet','#b9a7ff'],['Magenta','#f2a3e4']];
const isItemColor=color=>/^#[0-9a-f]{6}$/.test(color||'');
// Attributes for markup built as text; design-system.css and the lists read --item-color.
function colorAttributes(color){return isItemColor(color)?' data-color style="--item-color:'+color+'"':''}
function paintColor(element,color){
 element.toggleAttribute('data-color',isItemColor(color));
 if(isItemColor(color))element.style.setProperty('--item-color',color);else element.style.removeProperty('--item-color');
}
function colorSwatches(label,current,pick){
 const group=document.createElement('div');group.className='color-swatches';
 group.setAttribute('role','group');group.setAttribute('aria-label',label);
 for(const [name,color] of [['No color',''],...itemColors]){
  const swatch=document.createElement('button');swatch.type='button';swatch.className='color-swatch';
  swatch.title=name;swatch.setAttribute('aria-label',name);swatch.setAttribute('aria-pressed',String(color===(current||'')));
  paintColor(swatch,color);
  swatch.onclick=()=>{
   for(const other of group.children)other.setAttribute('aria-pressed',String(other===swatch));
   pick(color);
  };
  group.append(swatch);
 }
 return group;
}
// Keeps a popover that was just shown inside the window, under the button that opened it.
function placeDrawer(drawer,button){
 const from=button.getBoundingClientRect(),{offsetWidth:width,offsetHeight:height}=drawer;
 drawer.style.top=Math.max(6,Math.min(innerHeight-height-6,from.bottom+2))+'px';
 drawer.style.left=Math.max(6,Math.min(innerWidth-width-6,from.right-width))+'px';
}
function openColorDrawer(button,current,pick){
 const drawer=document.createElement('div');drawer.className='color-drawer';drawer.popover='auto';
 drawer.append(colorSwatches('Color',current,color=>{drawer.hidePopover();pick(color)}));
 drawer.addEventListener('toggle',e=>{if(e.newState==='closed')drawer.remove()});
 document.body.append(drawer);drawer.showPopover();placeDrawer(drawer,button);
 drawer.querySelector('[aria-pressed=true]')?.focus();
}
