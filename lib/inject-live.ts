/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Same-document reinjection must keep the live MAIN channel and key. */
export function shouldRotateCaptureChannel(opts: {
  mode: 'all' | 'new';
  mainAlive: boolean;
  bridgeAlive: boolean;
}): boolean {
  if (opts.mode !== 'all') return false;
  return !(opts.mainAlive && opts.bridgeAlive);
}

/** A page that defined the boot hook before QuietReplay must not receive the key. */
export function bootHookStolen(opts: {
  bootExists: boolean;
  mainAlive: boolean;
}): boolean {
  return opts.bootExists && !opts.mainAlive;
}

export function bootHookOwned(opts: {
  bootOk: boolean;
  mainAlive: boolean;
  configurable: boolean | undefined;
  isFunction: boolean;
}): boolean {
  return (
    opts.bootOk &&
    opts.mainAlive &&
    opts.configurable === false &&
    opts.isFunction
  );
}
