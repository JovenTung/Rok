import { Sheet } from '../app/Sheet'

// Add to Home Screen, as in design/screens/front-page-install.png. Steps checked for iOS 27.

const STEPS: [title: string, detail: string][] = [
  ['Tap the menu, then Share', 'It’s beside the address. If you can already see Share, tap that.'],
  ['Choose Add to Home Screen', 'Scroll down the list to find it.'],
  ['Turn on Open as Web App', 'Then tap Add. Rok gets its own icon and opens without a connection.'],
]

/** `inApp`: opened inside an app such as Instagram, which often can't add to the Home Screen. */
export function HomeScreenSteps({ open, inApp, onClose }: { open: boolean; inApp: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="Add to Home Screen" onClose={onClose}>
      {inApp && (
        <p className="steps-safari">
          <span className="step-title">Open this page in Safari first</span>
          <span className="step-detail">This app can’t add Rok to your Home Screen. Use its menu to open the page in Safari, then follow these steps.</span>
        </p>
      )}
      {/* role="list": Safari drops list semantics when the numbers are drawn by hand. */}
      <ol className="steps" role="list">
        {STEPS.map(([title, detail], i) => (
          <li key={title} className="step">
            <span className="step-num" aria-hidden="true">
              {i + 1}
            </span>
            <span className="step-text">
              <span className="step-title">{title}</span>
              <span className="step-detail">{detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="steps-note">Start from the new icon. Anything you log here in the browser may not carry over.</p>
    </Sheet>
  )
}
