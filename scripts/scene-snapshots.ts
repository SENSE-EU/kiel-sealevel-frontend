/**
 * Captures a scene at every viewpoint and hotspot with a frozen clock, and compares two captures pixel by
 * pixel. It is the check before merging any change to the underwater runtime.
 *
 *   npm run snapshots -- --scene munitions --out snapshots/main
 *   npm run snapshots -- --scene munitions --out snapshots/a2 --compare snapshots/main
 *   npm run snapshots -- --scene seagrass-meadow --out snapshots/s2 --reference http://localhost:8000/
 *
 * A comparison also writes `index.html` to --out, with the pairs that changed side by side. With `--changes-ok`
 * it only reports them. GitHub runs it for every scene on a pull request (see .github/workflows/pictures.yml).
 *
 * Needs the dev server (`npm run dev`, or `npm run dev:mock` for the local packages only) on --base.
 */
import {
  appendFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from '@playwright/test';

const { values } = parseArgs({
  options: {
    scene: { type: 'string' },
    out: { type: 'string' },
    compare: { type: 'string' },
    'changes-ok': { type: 'boolean', default: false },
    /** How much of a picture may differ (%). Two captures on one machine are the same. */
    limit: { type: 'string', default: '0.5' },
    reference: { type: 'string' },
    base: { type: 'string', default: 'http://localhost:5173' },
    clock: { type: 'string', default: '12.5' },
    only: { type: 'string' },
    locale: { type: 'string', default: 'en' },
  },
});
if (!values.scene || !values.out) {
  console.error(
    'Usage: npm run snapshots -- --scene <slug> --out <dir> [--compare <dir> [--changes-ok] [--limit <percent>]] [--reference <url>] [--only a,b]',
  );
  process.exit(2);
}
const { scene, out, compare, reference, base, clock, only, locale } = values;
const VIEWPORT = { width: 1280, height: 800 };
const MAX_DIFFERING_SHARE = Number(values.limit) / 100;
const CHANNEL_TOLERANCE = 8;

const ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];

async function launch() {
  const browser = await chromium.launch({ args: ARGS });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  return { browser, page: await context.newPage() };
}

/** Anchors that are views of other anchors, not places the visitor goes. */
const isPartner = (name: string) => /^vp_.*_target$|^hs_.*_view$/.test(name);

/** Repeats the screenshot until two in a row agree, so late texture and detail uploads are in. */
async function stableShot(page: Page, selector: string) {
  const canvas = page.locator(selector).first();
  let previous: Buffer | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
        ),
    );
    const shot = await canvas.screenshot({
      animations: 'disabled',
      timeout: 300_000,
    });
    if (previous?.equals(shot)) return shot;
    previous = shot;
    await page.waitForTimeout(250);
  }
  console.warn('  not stable after 40 captures, keeping the last');
  return previous!;
}

async function captureApp(browser: Browser, page: Page) {
  await page.goto(`${base}/${locale}/scenes/${scene}?clock=${clock}`);
  await page.waitForFunction(() => window.__sceneAnchors !== undefined, null, {
    timeout: 900_000,
  });
  await page.waitForLoadState('networkidle');
  const anchors = await page.evaluate(() => window.__sceneAnchors!);
  const wanted = only?.split(',');
  const viewpoints = anchors.filter(
    (name) => name.startsWith('vp_') && !isPartner(name),
  );
  const hotspots = anchors.filter(
    (name) =>
      name.startsWith('hs_') &&
      !isPartner(name) &&
      anchors.includes(`${name}_view`),
  );
  const jobs: [anchor: string, viewpoint: string, hotspot: string | null][] = [
    ...viewpoints.map((vp) => [vp, vp, null] as [string, string, null]),
    ...hotspots.map((hs) => [hs, '', hs] as [string, string, string]),
  ];
  await mkdir(out!, { recursive: true });
  const written: string[] = [];
  for (const [anchor, viewpoint, hotspot] of jobs) {
    if (wanted && !wanted.includes(anchor)) continue;
    await page.evaluate(
      ([vp, hs, seconds]) => {
        const engine = window.__sceneEngine!;
        const from =
          vp ||
          engine.nearestViewpoint(
            hs!,
            window.__sceneAnchors!.filter(
              (n) => /^vp_/.test(n) && !/_target$/.test(n),
            ),
          );
        engine.setView(from!, hs || null, false);
        // Frozen frames carry no time, so eased effects (plume, survey) are brought to rest by hand.
        const look = (
          engine as unknown as {
            look: { update(seconds: number, delta: number): void };
          }
        ).look;
        for (let i = 0; i < 3; i++) look.update(Number(seconds), 10);
      },
      [viewpoint, hotspot ?? '', clock!] as const,
    );
    await page.waitForLoadState('networkidle');
    const shot = await stableShot(page, 'canvas');
    await writeFile(join(out!, `${anchor}.png`), shot);
    written.push(anchor);
    console.log(`captured ${anchor}`);
  }
  await browser.close();
  return written;
}

async function captureReference(browser: Browser, page: Page) {
  await page.goto(`${reference}?tier=desktop`);
  await page.waitForFunction(
    () => {
      const viewer = (window as unknown as { __viewer?: ReferenceViewer })
        .__viewer;
      return Boolean(
        viewer?.scene.getObjectByName('vp_' + 'meadow') ||
        viewer?.scene.getObjectByName('vp_pile'),
      );
    },
    null,
    { timeout: 900_000 },
  );
  await page.waitForLoadState('networkidle');
  // Stop the viewer's own loop so the frame we draw is the one that gets captured.
  await page.evaluate(() =>
    (
      window as unknown as { __viewer: ReferenceViewer }
    ).__viewer.renderer.setAnimationLoop(null),
  );
  const names = await page.evaluate(() => {
    const names: string[] = [];
    (
      window as unknown as { __viewer: ReferenceViewer }
    ).__viewer.scene.traverse((o) => o.name && names.push(o.name));
    return names;
  });
  const wanted = only?.split(',');
  const anchors = names.filter(
    (name) =>
      (name.startsWith('vp_') && names.includes(`${name}_target`)) ||
      (name.startsWith('hs_') && names.includes(`${name}_view`)),
  );
  await mkdir(out!, { recursive: true });
  for (const anchor of anchors) {
    if (wanted && !wanted.includes(anchor)) continue;
    await page.evaluate(
      ([name, seconds]) => {
        const viewer = (window as unknown as { __viewer: ReferenceViewer })
          .__viewer;
        const find = (n: string) => viewer.scene.getObjectByName(n)!;
        const at = (n: string) => {
          const out = viewer.camera.position.clone().set(0, 0, 0);
          return find(n).getWorldPosition(out);
        };
        const isViewpoint = name!.startsWith('vp_');
        const eye = at(isViewpoint ? name! : `${name}_view`);
        const target = at(isViewpoint ? `${name}_target` : name!);
        viewer.camera.position.copy(eye);
        viewer.controls.target.copy(target);
        viewer.controls.update();
        viewer.camera.lookAt(target);
        viewer.camera.updateMatrixWorld();
        viewer.frame(Number(seconds));
      },
      [anchor, clock!] as const,
    );
    await page.waitForTimeout(500);
    const shot = await page.locator('canvas').first().screenshot({
      timeout: 300_000,
    });
    await writeFile(join(out!, `${anchor}.reference.png`), shot);
    console.log(`reference ${anchor}`);
  }
  await browser.close();
}

interface ReferenceViewer {
  scene: import('three').Scene;
  camera: import('three').PerspectiveCamera;
  controls: { target: import('three').Vector3; update(): void };
  renderer: import('three').WebGLRenderer;
  frame(seconds: number): void;
}

/** Decodes both PNGs in a page, because the script has no image library. */
async function diff(page: Page, aFile: string, bFile: string) {
  const [a, b] = await Promise.all([readFile(aFile), readFile(bFile)]);
  return page.evaluate(
    async ([first, second, tolerance]) => {
      const load = (data: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = `data:image/png;base64,${data}`;
        });
      const [one, two] = await Promise.all([load(first!), load(second!)]);
      if (one.width !== two.width || one.height !== two.height)
        return {
          error: `size ${one.width}x${one.height} vs ${two.width}x${two.height}`,
        };
      const read = (image: HTMLImageElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const x = read(one);
      const y = read(two);
      const out = new ImageData(x.width, x.height);
      let differing = 0;
      let max = 0;
      for (let i = 0; i < x.data.length; i += 4) {
        let worst = 0;
        for (let c = 0; c < 3; c++)
          worst = Math.max(worst, Math.abs(x.data[i + c]! - y.data[i + c]!));
        max = Math.max(max, worst);
        const bad = worst > Number(tolerance);
        if (bad) differing++;
        out.data[i] = bad ? 255 : x.data[i]! >> 2;
        out.data[i + 1] = bad ? 0 : x.data[i + 1]! >> 2;
        out.data[i + 2] = bad ? 0 : x.data[i + 2]! >> 2;
        out.data[i + 3] = 255;
      }
      const canvas = document.createElement('canvas');
      canvas.width = x.width;
      canvas.height = x.height;
      canvas.getContext('2d')!.putImageData(out, 0, 0);
      return {
        share: differing / (x.width * x.height),
        max,
        png: canvas.toDataURL('image/png').split(',')[1]!,
      };
    },
    [a.toString('base64'), b.toString('base64'), CHANNEL_TOLERANCE] as const,
  );
}

async function compareDirs(written: string[]) {
  const browser = await chromium.launch({ args: ARGS });
  const page = await browser.newPage();
  await page.goto('about:blank');
  const rows: {
    anchor: string;
    share?: number;
    max?: number;
    pass: boolean;
    error?: string;
  }[] = [];
  const have = new Set(await readdir(compare!));
  for (const anchor of written) {
    if (!have.has(`${anchor}.png`)) {
      rows.push({ anchor, pass: false, error: 'missing in baseline' });
      continue;
    }
    const result = await diff(
      page,
      join(out!, `${anchor}.png`),
      join(compare!, `${anchor}.png`),
    );
    if ('error' in result) {
      rows.push({ anchor, pass: false, error: result.error! });
      continue;
    }
    const pass = result.share <= MAX_DIFFERING_SHARE;
    if (!pass)
      await writeFile(
        join(out!, `${anchor}.diff.png`),
        Buffer.from(result.png, 'base64'),
      );
    rows.push({ anchor, share: result.share, max: result.max, pass });
  }
  await browser.close();
  if (!only)
    for (const file of have) {
      const anchor = file.replace(/\.png$/, '');
      if (anchor !== file && !/\./.test(anchor) && !written.includes(anchor))
        rows.push({ anchor, pass: false, error: 'no longer in the scene' });
    }
  for (const row of rows)
    console.log(
      `${row.pass ? 'PASS' : 'FAIL'} ${row.anchor} ` +
        (row.error ??
          `${(row.share! * 100).toFixed(3)}% differ, max channel diff ${row.max}`),
    );
  await writeFile(join(out!, 'compare.json'), JSON.stringify(rows, null, 2));
  const failed = rows.filter((row) => !row.pass);
  await writeFile(join(out!, 'index.html'), pageOf(failed));
  const result = `${rows.length - failed.length}/${rows.length} captures match`;
  console.log(`${result} ${compare}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `### ${scene}: ${result}`,
        ...failed.map(
          ({ anchor, share, error }) =>
            `- \`${anchor}\`: ${error ?? `${(share! * 100).toFixed(2)}% of the picture changed`}`,
        ),
        '',
      ].join('\n'),
    );
  if (failed.length && !values['changes-ok']) process.exitCode = 1;
}

/** Before on the left, after on the right, and what differs in red. */
function pageOf(changed: { anchor: string; error?: string }[]) {
  const before = relative(out!, compare!);
  const picture = (title: string, file: string) =>
    `<figure><figcaption>${title}</figcaption><a href="${file}"><img src="${file}" alt=""></a></figure>`;
  return `<!doctype html><meta charset="utf-8"><title>${scene}</title>
<style>body{font:16px system-ui;margin:24px;background:#111;color:#eee}div{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}figure{margin:0}img{width:100%}</style>
<h1>${scene}</h1>
${changed.length ? '' : '<p>Nothing changed.</p>'}
${changed
  .map(
    ({ anchor, error }) =>
      `<h2>${anchor}${error ? `: ${error}` : ''}</h2><div>` +
      picture('Before', `${before}/${anchor}.png`) +
      picture('After', `${anchor}.png`) +
      (error ? '' : picture('Difference', `${anchor}.diff.png`)) +
      '</div>',
  )
  .join('\n')}
`;
}

const { browser, page } = await launch();
const written = await captureApp(browser, page);
if (compare) await compareDirs(written);
if (reference) {
  const second = await launch();
  await captureReference(second.browser, second.page);
}
