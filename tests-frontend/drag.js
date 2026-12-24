// dragTo() scrolls to a target that is off screen before the pointer has moved, and Chromium then
// never starts the drag. A person starts dragging first and the list scrolls afterwards.
export async function drag(page,source,target,targetPosition){
 await source.hover();
 const start=await source.boundingBox(),x=start.x+start.width/2,y=start.y+start.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+6,y+6,{steps:3});
 await target.scrollIntoViewIfNeeded();
 const box=await target.boundingBox(),at=targetPosition||{x:box.width/2,y:box.height/2};
 await page.mouse.move(box.x+at.x,box.y+at.y,{steps:5});
 await page.mouse.up();
}
