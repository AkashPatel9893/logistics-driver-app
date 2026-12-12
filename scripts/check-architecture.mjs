import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

/**
 * Design-system & architecture guardrails for `logistics-driver-app` (mirroring `logistics-app`).
 * Keeps all core visual & structural invariants locked at 0 regressions.
 */
const BASELINES = {
  bgCardUndefined: 0,
  hexInFeatures: 0,
  rnAlertImports: 0,
  rawRnTextOrView: 0,
  featureToApp: 0,
  unguardedConsole: 0,
  offScaleFontSize: 0,
  rawPaletteColor: 0,
};

const HEX_COLOR_RE =
  /['"`](#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))['"`]|\[#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\]/g;
const BG_CARD_RE = /\b(?:bg|border|text)-card\b/g;
const RN_NAMED_IMPORT_RE = /import\s+(?!type\s)\{([^}]+)\}\s+from\s+['"]react-native['"]/gm;
const FORBIDDEN_RN_PRIMS = new Set([
  'View',
  'Text',
  'Pressable',
  'TouchableOpacity',
  'ScrollView',
  'FlatList',
  'Image',
  'TextInput',
  'ActivityIndicator',
]);
// Font sizes and line heights come from the type scale (global.css: text-heading-sm, text-label-md...).
const OFF_SCALE_FONT_RE =
  /(?<![\w-])(?:text-\[\d+(?:\.\d+)?(?:px|rem)?\]|text-(?:xs|sm|base|lg|xl|[2-9]xl)|leading-[\w[\].-]+)(?![\w-])/g;
// Colours come from theme tokens (text-danger, bg-warning-soft...), not Tailwind's palette.
const PALETTE_COLOR_RE =
  /(?<![\w-])(?:text|bg|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?![\w-])/g;
const CONSOLE_RE = /\bconsole\.(log|debug|info|warn|error)\s*\(/;
const FEATURE_TO_APP_RE = /from\s+['"]@\/app\//g;

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      out.push(path.relative(SRC_DIR, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

const findings = {
  bgCardUndefined: [],
  hexInFeatures: [],
  rnAlertImports: [],
  rawRnTextOrView: [],
  featureToApp: [],
  unguardedConsole: [],
  offScaleFontSize: [],
  rawPaletteColor: [],
};

for (const rel of walkFiles(SRC_DIR)) {
  const full = path.join(SRC_DIR, rel);
  const text = fs.readFileSync(full, 'utf8');
  const lines = text.split('\n');
  const top = rel.split('/')[0];

  for (const m of text.matchAll(BG_CARD_RE)) {
    findings.bgCardUndefined.push(`${rel}: ${m[0]}`);
  }

  if (top === 'features') {
    for (const m of text.matchAll(HEX_COLOR_RE)) {
      findings.hexInFeatures.push(`${rel}: ${m[0]}`);
    }
    if (FEATURE_TO_APP_RE.test(text)) {
      findings.featureToApp.push(rel);
    }
  }

  if (top === 'features' || top === 'app') {
    for (const m of text.matchAll(RN_NAMED_IMPORT_RE)) {
      const names = m[1].split(',').map((s) =>
        s
          .trim()
          .split(/\s+as\s+/)[0]
          .trim(),
      );
      for (const name of names) {
        if (name === 'Alert') findings.rnAlertImports.push(rel);
        if (FORBIDDEN_RN_PRIMS.has(name)) findings.rawRnTextOrView.push(`${rel}: ${name}`);
      }
    }
  }

  for (const m of text.matchAll(OFF_SCALE_FONT_RE)) {
    findings.offScaleFontSize.push(`${rel}: ${m[0]}`);
  }
  for (const m of text.matchAll(PALETTE_COLOR_RE)) {
    findings.rawPaletteColor.push(`${rel}: ${m[0]}`);
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith('//')) continue;
    if (CONSOLE_RE.test(line)) {
      const ctx = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
      if (!ctx.includes('__DEV__')) {
        findings.unguardedConsole.push(`${rel}:${i + 1}`);
      }
    }
  }
}

let failed = false;
console.log(`\nDriver App Architecture & Design System Check\n${'='.repeat(48)}`);
for (const [key, list] of Object.entries(findings)) {
  const limit = BASELINES[key];
  const ok = list.length <= limit;
  if (!ok) failed = true;
  console.log(
    `  [${ok ? 'PASS' : 'FAIL'}] ${key.padEnd(20)} ${String(list.length).padStart(4)} / ${limit}`,
  );
  if (!ok) {
    for (const item of list.slice(0, 10)) console.log(`         - ${item}`);
  }
}
console.log(`${'='.repeat(48)}\n`);

if (failed) process.exit(1);
