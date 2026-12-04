import fs from 'node:fs';
import path from 'node:path';
import {
  COMMENT_BODY_MAX,
  DISPLAY_NAME_MAX,
  INVITE_CLIENT_MAX_DAYS,
  INVITE_MAX_USES_MAX,
  INVITE_MAX_USES_MIN,
  INVITE_RULES_MAX_DAYS,
  INVITE_TOKEN_MAX,
  INVITE_TOKEN_MIN,
  MEMBER_TITLE_MAX,
  PERMISSION_ROLES,
  PHOTO_URL_MAX,
  PROJECT_DESC_MAX,
  PROJECT_GOAL_MAX,
  PROJECT_NAME_MAX,
  SCHEMA_VERSION,
  TASK_DESC_MAX,
  TASK_ESTIMATE_MAX,
  TASK_ESTIMATE_MIN,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX,
} from '../src/domain/constants';

interface ParityRuleCheck {
  constantName: string;
  expectedText: string;
  pattern: RegExp;
}

function escapeRegExp(val: string | number): string {
  return String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function main(): void {
  const rulesPath = path.join(process.cwd(), 'firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');
  const failures: string[] = [];

  const checks: ParityRuleCheck[] = [
    {
      constantName: 'PROJECT_NAME_MAX',
      expectedText: `name, 1, ${PROJECT_NAME_MAX}`,
      pattern: new RegExp(`\\bname,\\s*1,\\s*${escapeRegExp(PROJECT_NAME_MAX)}\\b`),
    },
    {
      constantName: 'PROJECT_DESC_MAX',
      expectedText: `description, 0, ${PROJECT_DESC_MAX}`,
      pattern: new RegExp(`\\bdescription,\\s*0,\\s*${escapeRegExp(PROJECT_DESC_MAX)}\\b`),
    },
    {
      constantName: 'PROJECT_GOAL_MAX',
      expectedText: `goal, 0, ${PROJECT_GOAL_MAX}`,
      pattern: new RegExp(`\\bgoal,\\s*0,\\s*${escapeRegExp(PROJECT_GOAL_MAX)}\\b`),
    },
    {
      constantName: 'MEMBER_TITLE_MAX',
      expectedText: `title, 0, ${MEMBER_TITLE_MAX}`,
      pattern: new RegExp(`\\btitle,\\s*0,\\s*${escapeRegExp(MEMBER_TITLE_MAX)}\\b`),
    },
    {
      constantName: 'DISPLAY_NAME_MAX',
      expectedText: `displayName, 1, ${DISPLAY_NAME_MAX}`,
      pattern: new RegExp(`\\bdisplayName,\\s*1,\\s*${escapeRegExp(DISPLAY_NAME_MAX)}\\b`),
    },
    {
      constantName: 'PHOTO_URL_MAX',
      expectedText: `photoURL, ${PHOTO_URL_MAX}`,
      pattern: new RegExp(`\\bphotoURL,\\s*${escapeRegExp(PHOTO_URL_MAX)}\\b`),
    },
    {
      constantName: 'TASK_TITLE_MAX',
      expectedText: `d.title, 1, ${TASK_TITLE_MAX}`,
      pattern: new RegExp(`\\bd\\.title,\\s*1,\\s*${escapeRegExp(TASK_TITLE_MAX)}\\b`),
    },
    {
      constantName: 'TASK_DESC_MAX',
      expectedText: `d.description, 0, ${TASK_DESC_MAX}`,
      pattern: new RegExp(`\\bd\\.description,\\s*0,\\s*${escapeRegExp(TASK_DESC_MAX)}\\b`),
    },
    {
      constantName: 'COMMENT_BODY_MAX',
      expectedText: `body, 1, ${COMMENT_BODY_MAX}`,
      pattern: new RegExp(`\\bbody,\\s*1,\\s*${escapeRegExp(COMMENT_BODY_MAX)}\\b`),
    },
    {
      constantName: 'INVITE_TOKEN_MIN',
      expectedText: `token.size() >= ${INVITE_TOKEN_MIN}`,
      pattern: new RegExp(`\\btoken\\.size\\(\\)\\s*>=\\s*${escapeRegExp(INVITE_TOKEN_MIN)}\\b`),
    },
    {
      constantName: 'INVITE_TOKEN_MAX',
      expectedText: `token.size() <= ${INVITE_TOKEN_MAX}`,
      pattern: new RegExp(`\\btoken\\.size\\(\\)\\s*<=\\s*${escapeRegExp(INVITE_TOKEN_MAX)}\\b`),
    },
    {
      constantName: 'INVITE_MAX_USES_MIN',
      expectedText: `maxUses >= ${INVITE_MAX_USES_MIN}`,
      pattern: new RegExp(`\\bmaxUses\\s*>=\\s*${escapeRegExp(INVITE_MAX_USES_MIN)}\\b`),
    },
    {
      constantName: 'INVITE_MAX_USES_MAX',
      expectedText: `maxUses <= ${INVITE_MAX_USES_MAX}`,
      pattern: new RegExp(`\\bmaxUses\\s*<=\\s*${escapeRegExp(INVITE_MAX_USES_MAX)}\\b`),
    },
    {
      constantName: 'INVITE_RULES_MAX_DAYS',
      expectedText: `duration.value(${INVITE_RULES_MAX_DAYS}, 'd')`,
      pattern: new RegExp(
        `\\bduration\\.value\\(\\s*${escapeRegExp(INVITE_RULES_MAX_DAYS)}\\s*,\\s*'d'\\s*\\)`
      ),
    },
    {
      constantName: 'TASK_ESTIMATE_MIN',
      expectedText: `val >= ${TASK_ESTIMATE_MIN}`,
      pattern: new RegExp(`\\bval\\s*>=\\s*${escapeRegExp(TASK_ESTIMATE_MIN)}\\b`),
    },
    {
      constantName: 'TASK_ESTIMATE_MAX',
      expectedText: `val <= ${TASK_ESTIMATE_MAX}`,
      pattern: new RegExp(`\\bval\\s*<=\\s*${escapeRegExp(TASK_ESTIMATE_MAX)}\\b`),
    },
    {
      constantName: 'SCHEMA_VERSION',
      expectedText: `schemaVersion == ${SCHEMA_VERSION}`,
      pattern: new RegExp(`\\bschemaVersion\\s*==\\s*${escapeRegExp(SCHEMA_VERSION)}\\b`),
    },
  ];

  for (const check of checks) {
    if (!check.pattern.test(rulesContent)) {
      failures.push(
        `${check.constantName}: expected pattern "${check.expectedText}" in firestore.rules`
      );
    }
  }

  if (!(INVITE_CLIENT_MAX_DAYS < INVITE_RULES_MAX_DAYS)) {
    failures.push(
      `INVITE_CLIENT_MAX_DAYS (${INVITE_CLIENT_MAX_DAYS}) must be strictly less than INVITE_RULES_MAX_DAYS (${INVITE_RULES_MAX_DAYS})`
    );
  }

  const enumGroups: Array<{ name: string; values: readonly string[] }> = [
    { name: 'TASK_STATUSES', values: TASK_STATUSES },
    { name: 'TASK_PRIORITIES', values: TASK_PRIORITIES },
    { name: 'PERMISSION_ROLES', values: PERMISSION_ROLES },
  ];

  for (const group of enumGroups) {
    for (const val of group.values) {
      const quoted = `'${val}'`;
      if (!rulesContent.includes(quoted)) {
        failures.push(
          `${group.name}: expected quoted value ${quoted} in firestore.rules`
        );
      }
    }
  }

  if (failures.length > 0) {
    console.error('verify:rules-parity FAILED with the following mismatches:');
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log(
    `verify:rules-parity PASSED (${checks.length} constant patterns, invite days invariant, and 3 enum lists verified against firestore.rules).`
  );
  process.exit(0);
}

main();
