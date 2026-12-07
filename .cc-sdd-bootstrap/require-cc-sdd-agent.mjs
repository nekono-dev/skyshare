#!/usr/bin/env node
// 子の起動で、cc-sdd-bootstrap の役割別の定義以外を拒否する（Claude Code・Codex 共通）。PreToolUse のフックから呼ばれる。
//   Claude Code: Agent / Task ツール。子の種類は tool_input.subagent_type。許可は cc-sdd-<役割>
//   Codex:       ツール名に spawn_agent を含むもの。子の種類は tool_input.agent_type。許可は cc_sdd_<役割>
// 入力は標準入力の JSON。終了コード 2 でその呼び出しを止める。理由は標準エラー出力に書き、指揮役に返る。
// 例外は .cc-sdd-bootstrap/settings.json の hooks.allowAgents（名前の一覧）。読めない入力は通す（不具合で作業を止めない）。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROLES = 'implement|investigate|review|debug|author';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}
const name = String(input.tool_name ?? '');
const ti = input.tool_input ?? {};
let type;
let allowed;
if (/^(Agent|Task)$/.test(name)) {
  type = ti.subagent_type ?? '';
  allowed = new RegExp(`^cc-sdd-(${ROLES})$`);
} else if (/spawn_agent/.test(name)) {
  type = ti.agent_type ?? '';
  allowed = new RegExp(`^cc_sdd_(${ROLES})$`);
} else {
  process.exit(0); // 子の起動以外（待ち受け・子の中のツールなど）は対象外
}

let extra = [];
try {
  const settings = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'settings.json'), 'utf8'));
  if (Array.isArray(settings.hooks?.allowAgents)) extra = settings.hooks.allowAgents;
} catch {
  // 設定が読めなければ、例外なし
}
if (allowed.test(type) || extra.includes(type)) process.exit(0);

process.stderr.write(
  `Blocked: start children only with the cc-sdd-bootstrap role definitions (${allowed.source.replace(/^\^|\$$/g, '').replace('(' + ROLES + ')', '<role>')}; roles: ${ROLES.replaceAll('|', ' / ')}). Requested type: ${JSON.stringify(type)}. Retry with a role definition, or report the block and stop.\n`,
);
process.exit(2);
