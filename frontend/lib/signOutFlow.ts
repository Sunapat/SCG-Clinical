/** Complete sign-out only after the user accepts the confirmation and any unsaved-work warning. */
export async function confirmSignOut(
  confirmAccountSignOut: () => Promise<boolean>,
  confirmLeaveIfDirty: () => Promise<boolean>,
  signOut: () => void,
): Promise<boolean> {
  if (!(await confirmAccountSignOut())) return false
  if (!(await confirmLeaveIfDirty())) return false
  signOut()
  return true
}
