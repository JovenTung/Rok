// "I already use Rok" on the front page: the app underneath opens the Backup sheet once
// it's there (PRD-next Part 5 and Part 6 S2).

let asked = false

export const askSignIn = () => {
  asked = true
}
export const signInAsked = () => asked
export const clearSignIn = () => {
  asked = false
}
