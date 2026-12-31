import { emptyStore } from '../storage/days'
import type { Repository } from '../storage/repository'
import { stamp } from '../storage/stamp'
import type { DayStore, DaySync } from '../storage/types'
import { pullEverything, syncOnce } from './engine'
import { localSide } from './local'
import { mergeDays, mergeRecords, type AccountData } from './merge'
import { dayFrom, exerciseFrom, platesFrom, workoutFrom } from './rows'
import { AccountGone, SessionEnded, type AccountUser, type CodeSent, type Online } from './types'

// The account, as the phone sees it (PRD-next Part 6, "First sign-in on a phone" and S4).
//
// DaySync says where this phone stands:
//   - no owner: never merged with an account
//   - owner, signedIn: backing up to that account
//   - owner, not signedIn: signed out; the training and anything waiting stay here
//   - signedIn but no session saved ('rok.auth' gone): the sign-in ended by itself
//
// Every sync first asks the server who is signed in, and does nothing unless that's the
// owner: two accounts' training never mixes. The first sign-in receives everything, then
// merges, then sends.

export type SignIn = 'done' | 'other-account' | 'wrong' | 'offline' | 'failed'
export type Deleted = 'done' | 'failed' | 'signed-out'

export interface Account {
  sendCode(email: string): Promise<CodeSent>
  /** Checks the code, then links this phone to the account (merging on first sign-in). */
  verifyCode(email: string, code: string): Promise<SignIn>
  /** After 'other-account', the clear yes: this phone's training is replaced by the account's. */
  replaceWithAccount(): Promise<'done' | 'failed'>
  /** After 'other-account', anything but yes: that account is signed out again. */
  keepMine(): Promise<void>
  /** One sync. Throws Offline (try later), SessionEnded or AccountGone. */
  sync(): Promise<{ sent: number; received: number }>
  /** Signs out on this phone only. The training and anything waiting stay. */
  signOut(): Promise<void>
  deleteAccount(alsoFromPhone: boolean): Promise<Deleted>
  /** Changes not yet backed up: days, plates and the name, then workouts and exercises. */
  waiting(): Promise<number>
}

export interface AccountDeps {
  online: Online
  repo: Repository
  /** An export of everything on this phone: kept before a merge, so a bad one can be undone. */
  exportText: () => Promise<string>
}

const sameEmail = (a: string | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase()

/** Only what nothing else in DaySync depends on the account for. */
const withoutAccount = (s: DaySync): DaySync => ({ outbox: {}, ...(s.platesAt ? { platesAt: s.platesAt } : {}), ...(s.seen ? { seen: s.seen } : {}) })

export function createAccount({ online, repo, exportText }: AccountDeps): Account {
  /** The account that signed in when this phone belongs to another one, until yes or no. */
  let asking: AccountUser | null = null

  const link = (who: AccountUser) => repo.updateSync((s) => ({ ...s, owner: who.id, email: who.email, signedIn: true }))

  /** Receives everything, then merges it with this phone (or, with `replace`, takes it instead), then links. */
  async function merge(who: AccountUser, replace: boolean): Promise<boolean> {
    try {
      const before = await exportText()
      const all = await pullEverything(online.server)
      const account: AccountData = {
        days: all.days.rows.map(dayFrom).filter((r) => r !== null),
        workouts: all.workouts.rows.map(workoutFrom).filter((r) => r !== null),
        exercises: all.exercises.rows.map(exerciseFrom).filter((e) => e !== null),
        plates: all.plates.rows.length ? platesFrom(all.plates.rows[all.plates.rows.length - 1]) : null,
        name: who.name,
      }
      // Anything changed here from now on is later than everything received.
      const seen = Math.max(0, ...account.days.map((d) => d.at), ...account.workouts.map((w) => w.at), ...account.exercises.map((e) => e.updatedAt ?? 0), account.plates?.at ?? 0)
      stamp.raise(seen)

      const store = await repo.workouts()
      // Decided from the phone as it is at the moment each side is written, so a tap made
      // while the account was being received is part of the merge.
      await store.mergeIn((local) => mergeRecords(replace ? { exercises: [], workouts: [] } : local, account), { workouts: all.workouts.cursor, exercises: all.exercises.cursor }, before, replace ? null : repo.openDate())
      const cur = repo.getDays()
      const base: DayStore = replace ? { ...emptyStore(), settings: { theme: cur.settings.theme, splitChosen: false } } : cur
      const merged = mergeDays(base, account)
      const cursors = { ...(all.days.cursor ? { days: all.days.cursor } : {}), ...(all.plates.cursor ? { plates: all.plates.cursor } : {}) }
      await repo.adoptMerged({
        ...merged,
        sync: { ...merged.sync!, owner: who.id, email: who.email, signedIn: true, cursors, seen: Math.max(seen, merged.sync?.seen ?? 0) },
      })
      await store.finishMerge()
      return true
    } catch (err) {
      console.warn('Rok: could not merge this phone with the account', err)
      await online.signOut()
      return false
    }
  }

  /** The sign-in is over: the session goes. A deleted account is forgotten, so signing in again merges. */
  async function ended(gone: boolean) {
    await online.signOut()
    if (!gone) return
    await (await repo.workouts()).forgetSync()
    repo.updateSync((s) => ({ ...withoutAccount(s), ...(s.email ? { email: s.email } : {}), signedIn: true }))
  }

  return {
    sendCode: (email) => online.sendCode(email.trim()),

    async verifyCode(email, code) {
      asking = null
      const who = await online.verifyCode(email.trim(), code)
      if (who === 'wrong' || who === 'offline') return who
      const s = repo.getDays().sync
      if (s?.owner === who.id) {
        link(who)
        return 'done'
      }
      // Another account's training is here. The same email with a new id means that
      // account was deleted and this is the same person: merge rather than ask.
      if (s?.owner && !sameEmail(s.email, who.email)) {
        asking = who
        return 'other-account'
      }
      return (await merge(who, false)) ? 'done' : 'failed'
    },

    async replaceWithAccount() {
      const who = asking
      asking = null
      if (!who) return 'failed'
      return (await merge(who, true)) ? 'done' : 'failed'
    },

    async keepMine() {
      asking = null
      await online.signOut()
    },

    async sync() {
      const s = repo.getDays().sync
      if (!s?.signedIn || !s.owner) throw new SessionEnded('Not signed in')
      try {
        const who = await online.user()
        if (who.id !== s.owner) {
          // Signed in as another account (an answer never given): never send this phone's training to it.
          await online.signOut()
          throw new SessionEnded('Another account')
        }
        const nameAt = repo.getDays().sync?.outbox.name
        if (nameAt !== undefined) {
          await online.saveName(repo.getDays().settings.name ?? '')
          repo.settleOutbox([{ key: 'name', at: nameAt }])
        } else repo.applyRemoteName(who.name)
        const result = await syncOnce(online.server, localSide(repo, await repo.workouts()))
        repo.updateSync((x) => ({ ...x, backedUpAt: Date.now() }))
        return result
      } catch (err) {
        if (err instanceof SessionEnded) await ended(err instanceof AccountGone)
        throw err
      }
    },

    async signOut() {
      asking = null
      repo.updateSync((s) => ({ ...s, signedIn: false }))
      await online.signOut()
    },

    async deleteAccount(alsoFromPhone) {
      // No owner: a sync already found the account deleted on another phone. Nothing is online to delete.
      if (repo.getDays().sync?.owner) {
        try {
          await online.deleteAccount()
        } catch (err) {
          // Already deleted (on another phone) counts as done.
          if (!(err instanceof AccountGone)) return err instanceof SessionEnded ? 'signed-out' : 'failed'
        }
      }
      void online.signOut()
      await (await repo.workouts()).forgetSync()
      repo.updateSync(withoutAccount)
      if (alsoFromPhone) await repo.wipe()
      return 'done'
    },

    async waiting() {
      const here = Object.keys(repo.getDays().sync?.outbox ?? {}).length
      return here + (await (await repo.workouts()).waitingCount())
    },
  }
}
