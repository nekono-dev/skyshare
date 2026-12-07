#!/usr/bin/env node
// cc-sdd-bootstrap のインストーラ。導入先にコミットされる。セッション開始のフックから呼ばれる。
//   node .cc-sdd-bootstrap/install.mjs session-start --tool claude|codex
// 導入物（スキル・子の定義など）は git に載らないため、clone 直後や設定の更新後は、これが導入し直す。
// 設定（.cc-sdd-bootstrap/settings.json）の bootstrap.source / bootstrap.ref で、取得する本ツールの場所と版を決める。
// 導入済みで設定が変わっていなければ、何もしない（通信もしない）。どんな失敗でも終了コードは 0（セッションを止めない）。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, '.cc-sdd-bootstrap');
const SETTINGS = path.join(dir, 'settings.json');
const MARKER = path.join(dir, 'installed.json');
const LOCK = path.join(dir, 'install.lock');
const SENTINEL = { claude: '.claude/skills/kiro-impl/SKILL.md', codex: '.agents/skills/kiro-impl/SKILL.md' };
const TIMEOUT_MS = Number(process.env.CC_SDD_BOOTSTRAP_INSTALL_TIMEOUT_MS) || 10 * 60 * 1000;

const tool = process.argv.includes('--tool') ? process.argv[process.argv.indexOf('--tool') + 1] : 'claude';

// セッションの先頭へ出す知らせ。Claude Code・Codex ともに、この JSON を解釈する。
function say(message) {
  process.stdout.write(
    `${JSON.stringify({ systemMessage: message, hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: message } })}\n`,
  );
}

function main() {
  if (!existsSync(SETTINGS)) return; // 導入先ではない
  const text = readFileSync(SETTINGS, 'utf8');
  const settings = JSON.parse(text);
  const digest = createHash('sha256').update(text).digest('hex');
  const agents = Array.isArray(settings.agents) ? settings.agents : [];

  let marker = null;
  try {
    marker = JSON.parse(readFileSync(MARKER, 'utf8'));
  } catch {
    // 未導入
  }
  const missing = agents.some((a) => SENTINEL[a] && !existsSync(path.join(root, SENTINEL[a])));
  if (marker?.digest === digest && !missing) return; // 導入済み

  const { source, ref } = settings.bootstrap ?? {};
  if (!source || !ref) {
    say('cc-sdd-bootstrap: installation is needed, but bootstrap.source / bootstrap.ref are missing from .cc-sdd-bootstrap/settings.json. Ask the user to run the cc-sdd-bootstrap installer (npx) manually.');
    return;
  }

  // 複数のセッション（Claude と Codex など）が同時に始まっても、導入は 1 回にする
  mkdirSync(dir, { recursive: true });
  try {
    if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs > TIMEOUT_MS + 60_000) rmSync(LOCK, { recursive: true, force: true });
    mkdirSync(LOCK); // 既にあれば失敗（= 別のセッションが導入中）
  } catch {
    say('cc-sdd-bootstrap: another session is installing right now. Ask the user to restart the session after it finishes.');
    return;
  }
  try {
    // npm 10 は、40 桁のコミットを直接指定すると失敗する（"GitFetcher requires an Arborist constructor"）。12 桁なら通る。
    const spec = `${source}#${/^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 12) : ref}`;
    const r = spawnSync('npx', ['--yes', spec], { cwd: root, encoding: 'utf8', timeout: TIMEOUT_MS, env: { ...process.env, CC_SDD_BOOTSTRAP_INSTALLER: '1' } });
    if (r.status === 0) {
      say(
        `cc-sdd-bootstrap: installed cc-sdd from ${spec}. The skills and child agent definitions load only in a new session. ` +
          `Tell the user to quit and reopen ${tool === 'codex' ? 'Codex' : 'Claude Code'} (the /kiro-* skills are not available in this session).`,
      );
    } else {
      const tail = `${r.stderr ?? ''}${r.stdout ?? ''}`.trim().split('\n').slice(-8).join('\n');
      say(`cc-sdd-bootstrap: installation failed (${r.error ? r.error.message : `exit code ${r.status}`}). Ask the user to run \`npx ${spec}\` manually and check the output.\n${tail}`);
    }
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}

try {
  main();
} catch (e) {
  say(`cc-sdd-bootstrap: the installer failed: ${e.message}`);
}
process.exit(0);
