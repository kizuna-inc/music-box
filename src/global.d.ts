// Static asset imports: loaded as raw text at build time so the compiled
// binary embeds them. (The *.html case is typed by bun-types as HTMLBundle;
// the runtime value is a string, so it's cast at the use site.)
declare module '*.css' {
  const content: string
  export default content
}

declare module '*.js' {
  const content: string
  export default content
}
declare module 'bun:sqlite' {
  export class Database {
    constructor(path: string, options?: { create?: boolean; readonly?: boolean });
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): Statement;
    query(sql: string): Query;
    transaction<T>(callback: () => T): Transaction<T>;
  }
  export interface Statement {
    run(...params: unknown[]): { changes: number; lastInsertRowid: number };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    iterate(...params: unknown[]): IterableIterator<unknown>;
  }
  export interface Query {
    run(...params: unknown[]): { changes: number; lastInsertRowid: number };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }
  export interface Transaction<T> {
    (callback: () => T): T;
  }
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
  export function dirname(path: string): string;
}

declare module 'node:fs' {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function chmodSync(path: string, mode: number): void;
}

declare module 'node:os' {
  export function homedir(): string;
}
