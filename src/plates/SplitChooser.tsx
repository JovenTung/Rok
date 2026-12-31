import { SPLITS } from '../storage/plates'
import { repository } from '../storage/repository'
import { canSync } from '../sync/status'
import { FlatPlate } from '../tray/Plate'

/**
 * First open, before anything is logged: pick how you split your training. One tap
 * sets the plates and slides this away; "Set up my own" opens the plates sheet; "I already
 * use Rok" opens the Backup sheet to sign in (when the app was built with online backup).
 */
export function SplitChooser({ open, covered, onOwn, onSignIn }: { open: boolean; covered?: boolean; onOwn: () => void; onSignIn: () => void }) {
  const repo = repository()
  return (
    <div className="chooser" data-open={open} inert={covered} role="dialog" aria-modal="true" aria-labelledby="split-title" tabIndex={-1}>
      <h2 id="split-title" className="font-head text-[32px] leading-[1.12] font-bold tracking-[-0.02em]">
        How do you split your training?
      </h2>
      <p className="mt-3 text-[17px] text-mut">Each session type gets its own plate. You can change these any time.</p>
      <div className="chooser-list">
        {SPLITS.map((s, i) => (
          <button key={s.name} type="button" className="press chooser-card" onClick={() => repo.chooseSplit(i)}>
            {s.name}
            <span className="chooser-plates" aria-hidden="true">
              {s.plates.map((p) => (
                <span key={p.id}>
                  <FlatPlate colour={p.colour} size={38} />
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <button type="button" className="press chooser-own" onClick={onOwn}>
        Set up my own
      </button>
      {canSync && (
        <button type="button" className="press chooser-sign-in" onClick={onSignIn}>
          I already use Rok
        </button>
      )}
    </div>
  )
}
