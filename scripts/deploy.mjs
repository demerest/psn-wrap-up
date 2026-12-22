/**
 * Stage everything (gitignored files like .env stay out), commit if there are
 * changes, and push to main — GitHub Actions then rebuilds and redeploys Pages.
 *
 * Usage: npm run deploy [-- "commit message"]
 */
import { execFileSync } from 'node:child_process';

const PAGES_URL = 'https://demerest.github.io/psn-wrap-up/';

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, { stdio: 'inherit' });
  } catch (err) {
    if (allowFail) return null;
    console.error(`git ${args.join(' ')} failed`);
    process.exit(err.status ?? 1);
  }
}

const message =
  process.argv.slice(2).filter((a) => a !== '--').join(' ').trim() || 'chore: update PSN wrap-up site/data';

git(['add', '-A']);
const hasStaged = git(['diff', '--cached', '--quiet'], { allowFail: true }) === null;

if (hasStaged) {
  git(['commit', '-m', message]);
  git(['push', 'origin', 'main']);
  console.log(`\nPushed to main — Actions will redeploy ${PAGES_URL} shortly.`);
} else {
  git(['push', 'origin', 'main']);
  console.log('\nNothing new to commit; pushed any pending commits.');
  console.log(`Pages: ${PAGES_URL}`);
}