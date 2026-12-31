// What the sync code needs from the online copy. server.ts implements it with auth-js and
// postgrest-js; tests use fakeServer.ts and fakeOnline.ts. Nothing here loads a library.

export type Table = 'days' | 'workouts' | 'exercises' | 'plates'

/** The last row of the previous page: the next page starts after it. */
export interface PullAfter {
  syncedAt: string
  key: string
}

export interface SyncServer {
  /**
   * Inserts or updates rows by their key. Throws Offline when it can be tried again later,
   * BadRows when the server refused what was sent, and SessionEnded when the sign-in is over.
   */
  upsert(table: Table, rows: readonly object[]): Promise<void>
  /**
   * Rows with synced_at later than `since` (all rows when null), ordered by synced_at and
   * then key, starting after `after`, at most `limit`.
   */
  pull(table: Table, since: string | null, after: PullAfter | null, limit: number): Promise<Record<string, unknown>[]>
}

/** No connection, or the server can't answer right now: try again later. */
export class Offline extends Error {
  constructor(message = 'Offline') {
    super(message)
    this.name = 'Offline'
  }
}

/** The sign-in is no longer valid (expired for good, or signed out elsewhere). */
export class SessionEnded extends Error {
  constructor(message = 'Session ended') {
    super(message)
    this.name = 'SessionEnded'
  }
}

/** The account itself no longer exists: it was deleted, probably on another phone. */
export class AccountGone extends SessionEnded {
  constructor() {
    super('Account deleted')
    this.name = 'AccountGone'
  }
}

/** The server refused the rows themselves (a broken value, or too big). Sending them again won't help. */
export class BadRows extends Error {
  constructor(message = 'Rows refused') {
    super(message)
    this.name = 'BadRows'
  }
}

/** The primary key column used for paging, per table. */
export const KEY_COLUMN: Record<Table, string> = { days: 'date', workouts: 'date', exercises: 'id', plates: 'user_id' }

export interface AccountUser {
  id: string
  email: string
  /** The name saved with the account, checked like the profile's. */
  name: string | undefined
}

export type CodeSent = 'sent' | 'offline' | 'too-many' | 'refused'

/** The account and the online copy, as the rest of Rok sees them. */
export interface Online {
  server: SyncServer
  /** Emails a 6-digit sign-in code. */
  sendCode(email: string): Promise<CodeSent>
  /** Checks the code. When it's right, auth-js has already saved the new session. */
  verifyCode(email: string, code: string): Promise<AccountUser | 'wrong' | 'offline'>
  /** The signed-in user, asked of the server. Throws Offline, SessionEnded or AccountGone. */
  user(): Promise<AccountUser>
  /** Saves the name with the account. Throws Offline or SessionEnded. */
  saveName(name: string): Promise<void>
  /** Signs out on this phone only. Never throws; resolves once the session is gone from storage. */
  signOut(): Promise<void>
  /** Deletes the account and every row it owns. Throws if that didn't happen. */
  deleteAccount(): Promise<void>
  /**
   * Sends `owner`'s rows with a request that outlives the page, without waiting or checking
   * the answer. Only with `owner`'s own sign-in: with any other, nothing is sent.
   */
  sendHidden(owner: string, table: Table, rows: readonly object[]): boolean
}
