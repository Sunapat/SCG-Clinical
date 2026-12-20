export function parentRoute(path: string, patientList = '/patients'): string | null {
  if (path === '/home' || path === '/') return null
  if (path === '/preferences') return '/'
  if (path === '/settings') return '/home'
  if (path === '/login' || path === '/register') return '/'
  if (path === '/forgot') return '/login'
  if (path === '/forgot/sent') return '/forgot'
  if (path === '/reset') return '/login'
  if (path === '/admin/members/new') return '/admin'
  if (path === '/profile/edit' || path === '/profile/password') return '/profile'
  if (path === '/patients/new') return patientList
  const match = path.match(/^\/patients\/([^/]+)(?:\/(.*))?$/)
  if (match) {
    const [, id, rest] = match
    if (rest === 'view' || rest === 'edit' || !rest) return patientList
    if (rest?.endsWith('/edit') && rest.startsWith('exams/')) return `/patients/${id}/${rest.slice(0, -5)}`
    return `/patients/${id}`
  }
  return '/home'
}

// Only return via actual history when the previous app route is known and safe.
// Never reopen an abandoned edit/reconstruction or navigate to a different patient.
export function isSafePreviousRoute(current: string, previous: string, role: 'doctor' | 'admin'): boolean {
  if (current === previous) return false
  if (['/home', '/patients', '/profile'].includes(previous)) return true
  if (previous === '/reports') return role === 'doctor'
  if (previous === '/admin') return role === 'admin'
  const prevPatient = previous.match(/^\/patients\/([^/]+)(?:\/(view|exams\/[^/]+))?$/)
  const currentPatient = current.match(/^\/patients\/([^/]+)(?:\/|$)/)
  return Boolean(prevPatient && currentPatient && prevPatient[1] === currentPatient[1] && prevPatient[1] !== 'new' && (role === 'doctor' || prevPatient[2] === 'view'))
}
