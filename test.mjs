// node test.mjs <pdf> <signature image> <name> <output dir>
import { chromium } from 'playwright-core';
import { join } from 'node:path';
const [pdf, sig, name, out] = process.argv.slice(2);
if (!out) { console.error('Usage: node test.mjs <pdf> <signature image> <name> <output dir>'); process.exit(1); }
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on('pageerror', e => problems.push(e.message));
page.on('console', m => m.type() === 'error' && problems.push(m.text()));
page.on('request', r => /^(https?|wss?):/.test(r.url()) && problems.push('network: ' + r.url()));
await page.goto(new URL('index.html', import.meta.url).href);
await page.setInputFiles('#pdf', pdf);
await page.locator('#names button', { hasText: name }).click();
await page.setInputFiles('#sig', sig);
await page.waitForSelector('#save:not([disabled])');
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, 'ui.png') });
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
await dl.saveAs(join(out, 'out.pdf'));
console.log(dl.suggestedFilename(), '| problems:', problems);
await browser.close();
process.exit(problems.length ? 1 : 0);
