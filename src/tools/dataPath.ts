import { realpath } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import { KitError } from '../errors.js';

/** True when `target` lies strictly below `root`. Both must be absolute and normalized. */
function isInside(root: string, target: string): boolean {
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target.startsWith(prefix);
}

function hasCode(err: unknown, ...codes: string[]): boolean {
  return err instanceof Error && 'code' in err && codes.includes(String(err.code));
}

/**
 * Resolves a caller-supplied file name to the real path of a file inside `dataDir`, the
 * jail every file tool shares.
 *
 * The containment check runs twice: on the lexical path, so a `../` name is refused
 * before the file system is touched (no probing for files elsewhere), and on the
 * `realpath` of both sides, which is what stops a symlink inside the directory from
 * pointing outside it. Errors name the file as the caller wrote it, never the absolute
 * path.
 *
 * With `allowMissing`, a file that does not exist yet resolves to its would-be path in
 * the real parent directory, which must itself be inside the jail. That path may be a
 * dangling symlink: create the file by renaming a temp file onto it (rename replaces a
 * link instead of following it), never by opening it for writing.
 *
 * @param extension Required extension including the dot, e.g. `.csv`; compared case-insensitively.
 */
export async function resolveDataFile(
  dataDir: string,
  file: string,
  extension: string,
  options: { allowMissing?: boolean } = {},
): Promise<string> {
  if (file.includes('\0')) throw new KitError('invalid_input', 'File name must not contain NUL bytes');
  if (isAbsolute(file)) {
    throw new KitError('forbidden', 'File must be a path relative to the data directory');
  }
  if (extname(file).toLowerCase() !== extension) {
    throw new KitError('invalid_input', `Only ${extension} files are allowed`);
  }

  const outside = new KitError('forbidden', `File "${file}" is outside the data directory`);
  const root = resolve(dataDir);
  if (!isInside(root, resolve(root, file))) throw outside;

  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch (err) {
    throw new KitError('not_configured', 'The data directory does not exist; check DATA_DIR', { cause: err });
  }

  const notFound = (cause: unknown) =>
    new KitError('invalid_input', `File "${file}" was not found in the data directory`, { cause });
  const target = resolve(realRoot, file);
  let realTarget: string;
  try {
    realTarget = await realpath(target);
  } catch (err) {
    if (!hasCode(err, 'ENOENT', 'ENOTDIR')) throw err;
    if (options.allowMissing !== true) throw notFound(err);

    let realParent: string;
    try {
      realParent = await realpath(dirname(target));
    } catch (parentErr) {
      if (hasCode(parentErr, 'ENOENT', 'ENOTDIR')) throw notFound(parentErr);
      throw parentErr;
    }
    if (realParent !== realRoot && !isInside(realRoot, realParent)) throw outside;
    return join(realParent, basename(target));
  }
  if (!isInside(realRoot, realTarget)) throw outside;
  return realTarget;
}
