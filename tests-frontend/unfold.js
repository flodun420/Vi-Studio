// Settings cards are closed by default: tests that use their content open them first.
export async function unfold(page){
 await page.locator('.settings-fold').first().waitFor({state:'attached'});
 await page.evaluate(()=>document.querySelectorAll('.settings-fold').forEach(card=>{card.open=true}));
}
