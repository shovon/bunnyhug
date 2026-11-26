// Generic: keeps replies in step with requests. A reply is applied only if no later request has been applied
// before it, so a slow reply can never overwrite a newer one.
export function landInOrder<T>(land: (value: T) => void): (request: Promise<T>) => void {
  let sent = 0
  let landed = 0
  return (request) => {
    const mine = ++sent
    request.then((value) => {
      if (mine < landed) return
      landed = mine
      land(value)
    }, () => undefined)
  }
}
