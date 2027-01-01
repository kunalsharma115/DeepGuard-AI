/**
 * Lightweight structured logger.
 * Intentionally avoids logging uploaded file payloads, credentials, or internal file paths.
 */
export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'info',
      timestamp: new Date().toISOString(),
      message,
      ...(meta ?? {}),
    };
    console.log(JSON.stringify(entry));
  },

  warn(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'warn',
      timestamp: new Date().toISOString(),
      message,
      ...(meta ?? {}),
    };
    console.warn(JSON.stringify(entry));
  },

  error(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'error',
      timestamp: new Date().toISOString(),
      message,
      ...(meta ?? {}),
    };
    console.error(JSON.stringify(entry));
  },
};
