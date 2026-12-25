// 自動で反映してよい plan かを判定する。だめなら終了コード 1 で終わる
// 使い方: tofu show -json <plan ファイル> | node scripts/check-plan.js
// 公開ログに出るので、変更の対象と操作だけを表示し、値は表示しない
import { readFileSync } from 'node:fs';

const ALLOWED_ACTIONS = ['no-op', 'read', 'create', 'update'];
const UNCHANGED_ACTIONS = ['no-op', 'read'];

function isAllowed({ type, change: { actions, importing } }) {
  if (type.startsWith('cloudflare_d1_')) {
    // 既存の D1 の取り込みは、actions が no-op でも state を変える
    return !importing && actions.every((action) => UNCHANGED_ACTIONS.includes(action));
  }
  return actions.every((action) => ALLOWED_ACTIONS.includes(action));
}

function readChanges() {
  try {
    const { resource_changes: changes } = JSON.parse(readFileSync(0, 'utf8'));
    return Array.isArray(changes) ? changes : null;
  } catch {
    return null;
  }
}

const changes = readChanges();
if (!changes) {
  console.error('plan を読み取れないため、反映しません。');
  process.exit(1);
}

for (const { address, change } of changes) {
  console.log(`${address}: ${change.actions.join(', ')}`);
}

const rejected = changes.filter((change) => !isAllowed(change));
if (rejected.length > 0) {
  console.error('D1 の変更か、削除・作り直しが含まれるため、反映しません。人が確認してください。');
  for (const { address, change } of rejected) {
    console.error(`- ${address}: ${change.actions.join(', ')}`);
  }
  process.exit(1);
}
