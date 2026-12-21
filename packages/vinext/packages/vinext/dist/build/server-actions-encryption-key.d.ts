//#region src/build/server-actions-encryption-key.d.ts
type LoadEncryptionKeyOptions = {
  root: string;
  isBuild: boolean;
  /** Defaults to `process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`. */
  providedKey?: string;
  now?: number;
  /** Defaults to Docker detection; Docker filesystems are likely ephemeral. */
  hasPersistentStorage?: boolean;
};
/**
 * Return NEXT_SERVER_ACTIONS_ENCRYPTION_KEY when set, otherwise a generated
 * key that is cached in `.vinext/cache` for 14 days.
 */
export declare function loadOrGenerateServerActionsEncryptionKey(options: LoadEncryptionKeyOptions): string;
/**
 * The cached key lives inside the project root, which the dev server serves.
 * Return the `server.fs.deny` entries that keep it private, preserving Vite's
 * defaults and any configured entries. Like `.env` files, it is only exposed
 * when `server.fs.strict` is false, which turns off Vite's file restrictions.
 */
export declare function getServerActionsKeyCacheFsDeny(configuredDeny: string[] | undefined): string[];
//#endregion