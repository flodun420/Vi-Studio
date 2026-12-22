import {test, expect} from '@playwright/test';

test('Numbered and bulleted Assistant text never orbits', async ({page}) => {
  await page.goto('/');
  await page.locator('.nav-item[data-route=assistant]').click();
  const result = await page.evaluate(() => {
    const body = document.createElement('div');
    body.className = 'message-content';
    document.querySelector('#chat-messages').append(body);
    window.formatted27(body, '1. First option\n2. Second option\n- Another option');
    return [...body.children].map(node => {
      const css = getComputedStyle(node);
      return {text:node.textContent, animation:css.animationName, transform:css.transform};
    });
  });
  expect(result).toHaveLength(3);
  for (const row of result) {
    expect(row.animation).toBe('none');
    expect(row.transform).toBe('none');
  }
  await page.locator('.nav-item[data-route=dashboard]').click();
  await expect(page.locator('.vi-orbit-point').first()).toHaveCSS('animation-name','vi-orbit');
});
