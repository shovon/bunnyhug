// Two page names are the same page when they are equal after trimming and ignoring case.
// Shared by the server side and the front end, so both agree on it.
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
