#!/usr/bin/env node
import { chromium } from 'playwright';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const ROOT = process.cwd();
const DATA_DIR = join(ROOT, 'data');
const QUEUE_FILE = join(DATA_DIR, 'visibility-queue.json');
const DB_PATH = join(DATA_DIR, 'strava.db');

const CDP_PORT = process.env.CDP_PORT ?? '9222';
const CDP_URL = `http://localhost:${CDP_PORT}`;

const VISIBILITY_LABELS = {
  everyone: 'Everyone',
  followers_only: 'Followers',
  only_me: 'Only You',
};

function readQueue() {
  if (!existsSync(QUEUE_FILE)) return null;
  const data = JSON.parse(readFileSync(QUEUE_FILE, 'utf-8'));
  if (!data.visibility || !Array.isArray(data.ids) || data.ids.length === 0) return null;
  return data;
}

function clearQueue() {
  if (existsSync(QUEUE_FILE)) unlinkSync(QUEUE_FILE);
}

function writeRemainingQueue(visibility, ids) {
  if (ids.length === 0) {
    clearQueue();
    return;
  }
  writeFileSync(
    QUEUE_FILE,
    JSON.stringify({ visibility, ids, queued_at: Date.now() }, null, 2),
  );
}

function openDb() {
  if (!existsSync(DB_PATH)) return null;
  return new Database(DB_PATH);
}

async function updateOneActivity(page, id, target) {
  const url = `https://www.strava.com/activities/${id}/edit`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  const visibilityRoot = page.locator('div[data-react-class="VisibilitySetting"]');
  await visibilityRoot.waitFor({ state: 'attached', timeout: 10_000 });

  const currentInput = visibilityRoot.locator('input[name="activity[visibility]"][checked]').first();
  const currentValue = (await currentInput.count()) ? await currentInput.getAttribute('value') : null;
  if (currentValue === target) return;

  const trigger = visibilityRoot.locator('[data-testid="expandable-option-list"]').first();
  if ((await trigger.getAttribute('aria-expanded')) === 'false') {
    await trigger.click();
    await page.waitForTimeout(150);
  }

  const targetLabel = visibilityRoot.locator(`label:has(input[value="${target}"])`).first();
  await targetLabel.click({ timeout: 5_000 });

  const submitted = await page.evaluate(() => {
    const candidates = Array.from(
      document.querySelectorAll('input[type="submit"][name="commit"], button[type="submit"]'),
    );
    const visible = candidates.find((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    const target = visible ?? candidates[0];
    if (!target) return false;
    target.click();
    return true;
  });
  if (!submitted) throw new Error('Could not find a Save button to click');

  await page.waitForURL((u) => !u.toString().includes('/edit'), { timeout: 20_000 }).catch(() => {});
}

function printLaunchHint() {
  console.error(`Could not connect to ${CDP_URL}.`);
  console.error('Quit Arc completely (Cmd+Q), then relaunch with remote debugging enabled:');
  console.error('');
  console.error('  open -a Arc --args --remote-debugging-port=9222');
  console.error('');
  console.error('Then re-run this command.');
}

async function apply() {
  const queue = readQueue();
  if (!queue) {
    console.log('No visibility queue to process.');
    return;
  }

  const target = queue.visibility;
  if (!VISIBILITY_LABELS[target]) {
    console.error(`Invalid visibility: ${target}`);
    process.exit(1);
  }

  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP_URL);
  } catch {
    printLaunchHint();
    process.exit(1);
  }

  const context = browser.contexts()[0];
  if (!context) {
    console.error('No browser context found over CDP.');
    process.exit(1);
  }

  console.log(`Connected to Arc via CDP. Applying visibility=${target} to ${queue.ids.length} activities...`);
  const db = openDb();
  const updateStmt = db
    ? db.prepare('UPDATE activities SET visibility = ?, updated_at = ? WHERE id = ?')
    : null;

  const page = await context.newPage();

  let interrupted = false;
  const onSignal = () => {
    if (!interrupted) {
      interrupted = true;
      console.log('\nInterrupt received — finishing current activity, then stopping.');
    }
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  let remaining = [...queue.ids];
  let succeeded = 0;
  let failed = 0;
  const failedIds = [];

  for (const id of queue.ids) {
    if (interrupted) break;
    const index = succeeded + failed + 1;

    let lastErr;
    let ok = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await updateOneActivity(page, id, target);
        ok = true;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          console.warn(`  [${index}/${queue.ids.length}] ${id} attempt ${attempt} failed (${err.message.slice(0, 80)}), retrying...`);
          await page.waitForTimeout(1500);
        }
      }
    }

    if (ok) {
      if (updateStmt) updateStmt.run(target, Date.now(), id);
      succeeded++;
      remaining = remaining.filter((x) => x !== id);
      writeRemainingQueue(target, remaining);
      console.log(`  [${index}/${queue.ids.length}] ${id} → ${target}`);
    } else {
      failed++;
      failedIds.push(id);
      console.error(`  [${index}/${queue.ids.length}] ${id} FAILED: ${lastErr?.message ?? 'unknown'}`);
    }

    await page.waitForTimeout(500);
  }

  process.off('SIGINT', onSignal);
  process.off('SIGTERM', onSignal);

  await page.close().catch(() => {});
  await browser.close().catch(() => {});
  if (db) db.close();

  if (interrupted) {
    console.log(`Stopped. ${succeeded} done, ${remaining.length} left in queue. Rerun: npm run visibility`);
  } else if (failedIds.length === 0) {
    console.log(`Done. ${succeeded} succeeded.`);
  } else {
    console.log(`Done. ${succeeded} succeeded, ${failed} failed. Failed IDs left in queue: ${failedIds.join(', ')}`);
    console.log('Rerun `npm run visibility` to retry, or clear the queue from the UI.');
  }
}

async function inspect() {
  const id = process.argv[3];
  if (!id) {
    console.error('Usage: node scripts/visibility-tool.mjs inspect <activityId>');
    process.exit(1);
  }
  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP_URL);
  } catch {
    printLaunchHint();
    process.exit(1);
  }
  const context = browser.contexts()[0];
  const page = await context.newPage();
  const url = `https://www.strava.com/activities/${id}/edit`;
  console.log(`Navigating to ${url}`);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  const dump = await page.evaluate(() => {
    const result = { selects: [], visibilityCandidates: [], radios: [], inputsByName: [] };
    document.querySelectorAll('select').forEach((s) => {
      result.selects.push({
        name: s.name,
        id: s.id,
        options: Array.from(s.options).map((o) => ({ value: o.value, text: o.textContent?.trim() })),
      });
    });
    document.querySelectorAll('input[type="radio"]').forEach((r) => {
      result.radios.push({ name: r.name, value: r.value, id: r.id });
    });
    document.querySelectorAll('input').forEach((i) => {
      if (i.name) result.inputsByName.push({ name: i.name, type: i.type, value: i.value });
    });
    const all = document.querySelectorAll('*');
    for (const el of all) {
      const text = el.textContent ?? '';
      if (/Visibility|Who can see/i.test(text) && text.length < 200) {
        result.visibilityCandidates.push({
          tag: el.tagName,
          text: text.trim().slice(0, 120),
          html: el.outerHTML.slice(0, 400),
        });
        if (result.visibilityCandidates.length > 8) break;
      }
    }
    return result;
  });

  console.log('\n=== <select> elements ===');
  console.log(JSON.stringify(dump.selects, null, 2));
  console.log('\n=== radios ===');
  console.log(JSON.stringify(dump.radios.slice(0, 30), null, 2));
  console.log('\n=== inputs with name ===');
  console.log(JSON.stringify(dump.inputsByName.slice(0, 30), null, 2));
  console.log('\n=== elements mentioning "Visibility" / "Who can see" ===');
  for (const c of dump.visibilityCandidates) {
    console.log(`<${c.tag}> "${c.text}"`);
    console.log(`  ${c.html.replace(/\s+/g, ' ')}`);
  }
  await browser.close();
}

const mode = process.argv[2] ?? 'apply';

try {
  if (mode === 'apply') await apply();
  else if (mode === 'inspect') await inspect();
  else if (mode === 'login') {
    console.log('Login no longer needed — this tool now connects to your running Arc via CDP.');
    console.log('Quit Arc, then relaunch with: open -a Arc --args --remote-debugging-port=9222');
  } else {
    console.error(`Unknown mode: ${mode}. Use 'apply' or 'inspect <activityId>'.`);
    process.exit(1);
  }
} catch (err) {
  console.error(err);
  process.exit(1);
}
