// Copies the owner's rule files and skills from ~/.claude on their computer into this repository's
// .claude folder. A cloud session has only the repository, so it reads the copies (see "The owner's
// rules" in CLAUDE.md).
//
//   node scripts/copy-rules-from-home.mjs           bring every copy up to date
//   node scripts/copy-rules-from-home.mjs --check   list the copies that differ; exit code 1 if any does
//
// Runs on Node 14. Where ~/.claude holds no rule files (a cloud session), it changes nothing.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const HOME_CLAUDE_FOLDER = path.join(os.homedir(), '.claude');
const REPOSITORY_CLAUDE_FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.claude');

// Files and folders to copy, as paths below ~/.claude. Left out on purpose: the Godot module and skill
// (this is not a Godot project), skills/synced (skills of the owner's claude.ai account, which reach a
// cloud session by themselves), and the PowerShell hooks and scripts (they run on Windows only).
const COPIED_HOME_PATHS = [
  'CLAUDE.md',
  'CLAUDE_DESIGN.md',
  'CLAUDE_GIT.md',
  'CLAUDE_INTENT.md',
  'CLAUDE_NAMING.md',
  'CLAUDE_PLANS.md',
  'CLAUDE_TESTS.md',
  'skills/work-plan-group',
  'skills/setup-design-and-plan',
  'hooks/check_short_names.py',
];

function filePathsBelow(searchRootFolder, pathBelowFolder) {
  const absoluteStartPath = path.join(searchRootFolder, pathBelowFolder);
  if (!fs.existsSync(absoluteStartPath)) return [];
  if (!fs.statSync(absoluteStartPath).isDirectory()) return [pathBelowFolder];
  return fs.readdirSync(absoluteStartPath).sort().flatMap(
    (oneEntryName) => filePathsBelow(searchRootFolder, path.posix.join(pathBelowFolder, oneEntryName)));
}

function textWithUnixLineEndings(absoluteFilePath) {
  return fs.readFileSync(absoluteFilePath, 'utf8').replace(/\r\n/g, '\n');
}

if (!fs.existsSync(path.join(HOME_CLAUDE_FOLDER, 'CLAUDE_GIT.md'))) {
  console.log('No rule files in ~/.claude here (a cloud session?). Nothing copied or compared.');
  process.exit(0);
}

const isCheckOnly = process.argv.includes('--check');
const differingCopyPaths = [];
const missingHomePaths = [];

for (const oneHomePath of COPIED_HOME_PATHS) {
  const homeFilePaths = filePathsBelow(HOME_CLAUDE_FOLDER, oneHomePath);
  const repositoryFilePaths = filePathsBelow(REPOSITORY_CLAUDE_FOLDER, oneHomePath);
  if (homeFilePaths.length === 0) {
    missingHomePaths.push(oneHomePath);
    continue;
  }
  for (const oneFilePath of new Set([...homeFilePaths, ...repositoryFilePaths])) {
    const homeOriginalPath = path.join(HOME_CLAUDE_FOLDER, oneFilePath);
    const repositoryCopyPath = path.join(REPOSITORY_CLAUDE_FOLDER, oneFilePath);
    const homeFileExists = homeFilePaths.includes(oneFilePath);
    const copyIsCurrent = homeFileExists && repositoryFilePaths.includes(oneFilePath)
      && textWithUnixLineEndings(homeOriginalPath) === textWithUnixLineEndings(repositoryCopyPath);
    if (copyIsCurrent) continue;
    differingCopyPaths.push(oneFilePath);
    if (isCheckOnly) continue;
    if (homeFileExists) {
      fs.mkdirSync(path.dirname(repositoryCopyPath), { recursive: true });
      fs.writeFileSync(repositoryCopyPath, textWithUnixLineEndings(homeOriginalPath));
    } else {
      fs.unlinkSync(repositoryCopyPath);
    }
  }
}

if (missingHomePaths.length > 0) {
  console.log(`Listed in this script but missing from ~/.claude:\n  ${missingHomePaths.join('\n  ')}`);
}
if (differingCopyPaths.length === 0) {
  console.log('Every copy in .claude matches ~/.claude.');
} else {
  const resultListHeading = isCheckOnly ? 'These copies differ from ~/.claude' : 'Brought up to date';
  console.log(`${resultListHeading}:\n  ${differingCopyPaths.join('\n  ')}`);
}
process.exit(missingHomePaths.length > 0 || (isCheckOnly && differingCopyPaths.length > 0) ? 1 : 0);
