/** Where logo files live: a folder outside the repository (UPLOAD_DIR). */
export abstract class LogoStorage {
  /** Stores the bytes under a new random name and returns it. */
  abstract save(bytes: Buffer): Promise<string>;

  /** Ignores a file that is already gone. */
  abstract remove(fileName: string): Promise<void>;

  /** Absolute path of a stored logo, or null when it does not exist. */
  abstract pathOf(fileName: string): Promise<string | null>;
}
