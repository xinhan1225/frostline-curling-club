// Frostline Curling Club — make.fun entry builder (Node 22, standard library only).
//
// The game is the static page in game/ (game/index.html, fully offline). This
// program validates the entry before handing it in: it checks the screenshots
// are real PNG/JPEG images of sane dimensions, confirms the page loads nothing
// from the network, inventories and hashes every game file, then copies game/
// and screenshots/ to the output directory and writes dossier.json with the
// vendored make.fun library.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader's container the output directory is /output.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, htmlFacts, readGameTree, type DossierCaps } from './vendor/makefun-game.ts';

const ENTRY = {
  title: 'Frostline Curling Club',
  genre: 'curling / physics sports',
  summary:
    'Top-down curling against a CPU opponent: aim, set power and curl, sweep to ' +
    'extend the slide, knock stones out of the house, and play ends with the hammer.',
  features: [
    'friction, curl that grows as the stone slows, and elastic stone collisions',
    'sweeping that reduces friction and curl along the stone path',
    'hog-line fouls, standard house scoring, hammer rotation between ends',
    'CPU that draws, guards and takes out; persistent score and end display',
    'WebAudio sound effects, no network requests, single static page',
  ],
} as const;

// The scorer's caps for this bounty (reference/gate.json in the kit).
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const startedAt = Date.now();
const log: string[] = [];
const problems: string[] = [];

function note(line: string): void {
  log.push(line);
  console.log(`[frostline] ${line}`);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function kib(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

// ---------------------------------------------------------------- screenshots

interface ScreenshotInfo {
  name: string;
  bytes: number;
  format: 'png' | 'jpeg';
  width: number | null;
  height: number | null;
  digest: string;
}

/** PNG dimensions live in the IHDR chunk: width and height are big-endian u32 at offsets 16 and 20. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Walk JPEG segments until a start-of-frame marker carries the frame size. */
function jpegSize(bytes: Buffer): { width: number; height: number } | null {
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    const length = bytes.readUInt16BE(at + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + length;
  }
  return null;
}

function inspectScreenshots(dir: string): ScreenshotInfo[] {
  if (!existsSync(dir)) {
    problems.push('screenshots/ is missing');
    return [];
  }
  const names = readdirSync(dir)
    .filter((name) => !name.startsWith('.') && statSync(join(dir, name)).isFile())
    .sort();
  if (names.length < 3 || names.length > CAPS.screenshots!.max) {
    problems.push(`screenshots/ holds ${names.length} images, want 3 or ${CAPS.screenshots!.max}`);
  }
  const infos: ScreenshotInfo[] = [];
  for (const name of names) {
    const bytes = readFileSync(join(dir, name));
    const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!isPng && !isJpeg) {
      problems.push(`screenshots/${name} is neither PNG nor JPEG`);
      continue;
    }
    if (bytes.length > CAPS.screenshots!.max_bytes) {
      problems.push(`screenshots/${name} is ${kib(bytes.length)}, over the ${kib(CAPS.screenshots!.max_bytes)} cap`);
    }
    const size = isPng ? pngSize(bytes) : jpegSize(bytes);
    if (size === null || size.width < 320 || size.height < 240) {
      problems.push(`screenshots/${name} has unreadable or tiny dimensions (${size?.width ?? '?'}x${size?.height ?? '?'})`);
    }
    infos.push({
      name,
      bytes: bytes.length,
      format: isPng ? 'png' : 'jpeg',
      width: size?.width ?? null,
      height: size?.height ?? null,
      digest: sha256(bytes).slice(0, 12),
    });
  }
  const digests = new Set(infos.map((info) => info.digest));
  if (digests.size !== infos.length) problems.push('two screenshots are byte-identical; each shot should show a different moment');
  return infos;
}

// ------------------------------------------------------------------- the game

interface GameInventory {
  fileCount: number;
  totalBytes: number;
  pageTitle: string;
  inlineScripts: number;
  externalRefs: string[];
  manifest: { path: string; bytes: number; digest: string }[];
}

function inspectGame(dir: string): GameInventory | null {
  let tree;
  try {
    tree = readGameTree(dir, CAPS);
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
    return null;
  }
  const index = tree.files.find((file) => file.path === 'index.html');
  if (index === undefined) {
    problems.push('game/index.html is missing');
    return null;
  }
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const facts = htmlFacts(html);
  const refs = [
    ...facts.scripts.map((script) => script.src).filter((src): src is string => src !== null),
    ...facts.links.map((link) => link.href),
    ...facts.resources.map((resource) => resource.src),
  ];
  const externalRefs = refs.filter((ref) => /^(?:https?:)?\/\//i.test(ref));
  if (externalRefs.length > 0) {
    problems.push(`game/index.html loads from the network: ${externalRefs.join(', ')}`);
  }
  const titleMatch = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  const manifest = tree.files.map((file) => ({
    path: file.path,
    bytes: file.bytes,
    digest: sha256(readFileSync(join(dir, file.path))).slice(0, 12),
  }));
  return {
    fileCount: tree.count,
    totalBytes: tree.totalBytes,
    pageTitle: titleMatch?.[1]?.trim() ?? '(no title)',
    inlineScripts: facts.scripts.filter((script) => script.src === null).length,
    externalRefs,
    manifest,
  };
}

// ---------------------------------------------------------------------- build

note(`${ENTRY.title} — ${ENTRY.genre}`);
note(ENTRY.summary);
for (const feature of ENTRY.features) note(`  feature: ${feature}`);

const screenshots = inspectScreenshots(join(here, 'screenshots'));
for (const shot of screenshots) {
  note(`screenshot ${shot.name}: ${shot.format} ${shot.width}x${shot.height}, ${kib(shot.bytes)}, sha256:${shot.digest}`);
}

const game = inspectGame(join(here, 'game'));
if (game !== null) {
  note(`game page title: ${game.pageTitle}`);
  note(`game files: ${game.fileCount} entries, ${kib(game.totalBytes)} total, ${game.inlineScripts} inline script(s), ${game.externalRefs.length} external reference(s)`);
  for (const file of game.manifest) note(`  game/${file.path} (${kib(file.bytes)}, sha256:${file.digest})`);
}

if (problems.length > 0) {
  console.error(`[frostline] entry is not ready (${problems.length} problem(s)):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
note(`copied game/ and screenshots/ to ${out}`);

try {
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  note(`dossier.json written: ${kib(dossier.length)}, sha256:${sha256(dossier).slice(0, 12)}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`[frostline] buildDossier refused this entry: ${err.message}`);
  process.exit(1);
}

note(`build finished in ${Date.now() - startedAt} ms with ${log.length} log lines`);
