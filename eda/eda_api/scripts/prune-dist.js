'use strict';

/**
 * Removes stale build output from `dist`.
 *
 * `tsc` never deletes the output of sources that no longer exist, so switching
 * to a branch without a given plugin leaves its compiled folder behind and the
 * plugin auto-discovery (lib/plugins/index.ts) still tries to load it.
 *
 * Only compiled files (.js / .js.map) without a matching source in `lib` are
 * deleted, plus the folders left empty. Anything else (assets, uploads...) is
 * kept. Use `--dry-run` to list the files without deleting them.
 */
const fs = require('fs');
const path = require('path');

const API_ROOT = path.join(__dirname, '..');
const LIB_DIR = path.join(API_ROOT, 'lib');
const DIST_DIR = path.join(API_ROOT, 'dist');
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js'];

const dryRun = process.argv.includes('--dry-run');
const removed = [];

function isStale(file) {
    const match = /^(.*)\.js(\.map)?$/.exec(path.relative(DIST_DIR, file));
    if (!match) return false;
    return !SOURCE_EXTENSIONS.some((ext) => fs.existsSync(path.join(LIB_DIR, match[1] + ext)));
}

function pruneDir(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            pruneDir(fullPath);
            // An empty plugin folder would also be picked up by the auto-discovery
            if (!dryRun && fs.readdirSync(fullPath).length === 0) fs.rmdirSync(fullPath);
        } else if (entry.isFile() && isStale(fullPath)) {
            if (!dryRun) fs.unlinkSync(fullPath);
            removed.push(path.relative(API_ROOT, fullPath));
        }
    }
}

// Without sources every compiled file would look stale, so do nothing
if (fs.existsSync(LIB_DIR) && fs.existsSync(DIST_DIR)) {
    pruneDir(DIST_DIR);
}

if (dryRun) removed.forEach((file) => console.log(file));
if (removed.length > 0) {
    console.log(`[prune-dist] ${removed.length} stale file(s) ${dryRun ? 'found' : 'removed'}`);
}
