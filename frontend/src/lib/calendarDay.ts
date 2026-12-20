// Date-only records use the project calendar in Bangkok. Existing dates are not migrated.
export function localDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Bangkok', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(now)
  const part = (name: string) => parts.find(p=>p.type===name)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
