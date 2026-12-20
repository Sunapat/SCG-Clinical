#!/usr/bin/env node
/**
 * Dependency-free browser smoke test for the main demo workflows.
 * Requires npm dependencies, Node.js 22+, and a local Chrome/Chromium executable.
 * Uses the Chrome DevTools Protocol directly so no extra npm package is needed.
 */
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOST = '127.0.0.1'
const APP_PORT = await getFreePort()
const CDP_PORT = await getFreePort()
const BASE_URL = `http://${HOST}:${APP_PORT}`
const SCREENSHOT_DIR = join(process.cwd(), 'test-artifacts', 'visual-qa')
if (typeof WebSocket === 'undefined') {
  throw new Error('The browser smoke test requires Node.js 22+ (built-in WebSocket support).')
}
const CHROME_PATH = await findBrowser()
const profileDir = await mkdtemp(join(tmpdir(), 'leg-monitor-e2e-'))
const viteEntry = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
try {
  await access(viteEntry)
} catch {
  throw new Error('Vite is not installed. Run `npm ci` before `npm run test:e2e`.')
}
let serverProcess
let serverOutput = ''
let browserProcess
let socket
let nextCommandId = 0
const pending = new Map()

function log(message) {
  process.stdout.write(`${message}\n`)
}

function assert(condition, message) {
  if (!condition) throw new Error(`E2E assertion failed: ${message}`)
  log(`✓ ${message}`)
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, HOST, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Unable to allocate a local port'))
        return
      }
      const { port } = address
      server.close((error) => (error ? reject(error) : resolve(port)))
    })
  })
}

async function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    ...(process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : process.platform === 'win32'
        ? [
            `${process.env.PROGRAMFILES ?? 'C:\\Program Files'}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)'}\\Google\\Chrome\\Application\\chrome.exe`,
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']),
  ].filter(Boolean)

  for (const candidate of candidates) {
    try {
      await access(candidate)
      return candidate
    } catch {
      // Try the next known installation path.
    }
  }
  throw new Error(
    'Chrome/Chromium was not found. Install Google Chrome or set CHROME_PATH to its executable.',
  )
}

async function waitFor(check, description, timeoutMs = 30_000) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Timed out waiting for ${description}${lastError ? `: ${lastError}` : ''}`)
}

async function waitForHttp(url, description) {
  await waitFor(async () => {
    try {
      const response = await fetch(url)
      return response.ok
    } catch {
      return false
    }
  }, description)
}

function cdpSend(method, params = {}) {
  const id = ++nextCommandId
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`CDP command timed out: ${method}`))
    }, 15_000)
    pending.set(id, { resolve, reject, timer, method })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const response = await cdpSend('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  })
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.text ?? 'Browser evaluation failed')
  }
  return response.result?.value
}

async function waitForHash(fragment) {
  await waitFor(async () => (await evaluate('location.hash')).split('?')[0] === '#' + fragment, `route ${fragment}`)
  // A lazy route can change the hash before React has committed its new content.
  const selector = {
    '/admin': '.admin-members-page h1',
    '/admin/members/new': '.member-new-page form',
    '/patients': '.patient-list-page tbody td.cell-nowrap',
    '/patients/new': '.patient-form-page form',
    '/home': '.v16-dashboard h1',
    '/reports': '.reports-figma-section, .reports-page, .report-page',
    '/login': '.auth-card--login form',
  }[fragment]
  if (selector) await waitFor(() => evaluate(`Boolean(document.querySelector('${selector}'))`), fragment + ' content')
}

async function captureScreenshot(name) {
  await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true")
  await new Promise((resolve) => setTimeout(resolve, 180))
  const metrics = await cdpSend('Page.getLayoutMetrics')
  const content = metrics.cssContentSize ?? metrics.contentSize
  const shot = await cdpSend('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    fromSurface: true,
    clip: {
      x: 0,
      y: 0,
      width: Math.max(1, Math.min(1440, content.width)),
      height: Math.max(1, Math.min(12000, content.height)),
      scale: 1,
    },
  })
  await mkdir(SCREENSHOT_DIR, { recursive: true })
  const file = join(SCREENSHOT_DIR, `${name}.png`)
  await writeFile(file, Buffer.from(shot.data, 'base64'))
  log(`Screenshot: ${file}`)
}

async function navigateAndCapture(route, name, readyExpression = "Boolean(document.querySelector('.fig-page, .page-stack, .auth-card, .result-layout, .empty-box'))") {
  await cdpSend('Page.navigate', { url: `${BASE_URL}/#${route}` })
  await waitForHash(route)
  await waitFor(async () => Boolean(await evaluate(readyExpression)), `content for ${route}`)
  await captureScreenshot(name)
}

async function clickByText(selector, text) {
  const result = await evaluate(`(() => {
    const needle = ${JSON.stringify(text.toLowerCase())};
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const target = nodes.find((node) => (node.innerText || node.getAttribute('aria-label') || '').toLowerCase().includes(needle));
    if (!target) return false;
    target.click();
    return true;
  })()`)
  assert(result, `Found and activated ${text}`)
}

async function clickLinkByRoute(route) {
  const result = await evaluate(`(() => {
    const target = [...document.querySelectorAll('a')].find((anchor) => {
      const href = anchor.getAttribute('href') || '';
      return href === ${JSON.stringify(route)} || href === ${JSON.stringify(`#${route}`)} ||
        anchor.href.endsWith(${JSON.stringify(`#${route}`)});
    });
    if (!target) return false;
    target.click();
    return true;
  })()`)
  assert(result, `Found navigation link ${route}`)
}

async function clickLinkByPattern(pattern, label) {
  const result = await evaluate(`(() => {
    const matcher = new RegExp(${JSON.stringify(pattern)});
    const target = [...document.querySelectorAll('a')].find((anchor) =>
      matcher.test(anchor.href) || matcher.test(anchor.getAttribute('href') || ''),
    );
    if (!target) return false;
    target.click();
    return true;
  })()`)
  assert(result, `Found navigation action: ${label}`)
}

async function main() {
  log(`Using browser: ${CHROME_PATH}`)
  serverProcess = spawn(process.execPath, [viteEntry, '--host', HOST, '--port', String(APP_PORT), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  })
  serverProcess.stdout.on('data', (chunk) => { serverOutput = `${serverOutput}${chunk}`.slice(-4000) })
  serverProcess.stderr.on('data', (chunk) => { serverOutput = `${serverOutput}${chunk}`.slice(-4000) })
  await waitForHttp(BASE_URL, 'Vite development server')

  const browserArgs = [
    '--headless=new',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${CDP_PORT}`,
    'about:blank',
  ]
  if (process.platform === 'linux') browserArgs.unshift('--no-sandbox')
  browserProcess = spawn(CHROME_PATH, browserArgs, { stdio: 'ignore' })

  const version = await waitFor(async () => {
    try {
      const response = await fetch(`http://${HOST}:${CDP_PORT}/json/version`)
      return response.ok ? response.json() : false
    } catch {
      return false
    }
  }, 'Chrome DevTools endpoint')
  assert(Boolean(version.webSocketDebuggerUrl), 'Chromium remote debugging is available')

  const targetResponse = await fetch(`http://${HOST}:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })
  if (!targetResponse.ok) throw new Error(`Unable to create browser tab (${targetResponse.status})`)
  const target = await targetResponse.json()
  socket = new WebSocket(target.webSocketDebuggerUrl)
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (!message.id) return
    const entry = pending.get(message.id)
    if (!entry) return
    clearTimeout(entry.timer)
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`))
    else entry.resolve(message.result ?? {})
  })
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  await cdpSend('Page.enable')
  await cdpSend('Runtime.enable')
  await cdpSend('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await cdpSend('Page.navigate', { url: `${BASE_URL}/#/` })
  await waitForHash('/')
  await waitFor(async () => (await evaluate("document.body.innerText.length > 10")), 'public landing page')
  await captureScreenshot('mock-login-landing')
  await cdpSend('Page.navigate', { url: `${BASE_URL}/#/login` })
  await waitForHash('/login')
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.auth-card--login input[autocomplete=username]') && document.querySelector('.auth-card--login input[type=password]'))"), 'login form fields')
  assert(await evaluate("document.querySelector('input[autocomplete=username]').type === 'text' && document.querySelector('.auth-card--login form').noValidate"), 'Username login does not trigger email-only browser validation')
  await evaluate("document.querySelector('.auth-card--login form').requestSubmit()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.toast-err') && document.querySelector('#login-error'))"), 'custom login validation feedback')
  assert(await evaluate("document.activeElement === document.querySelector('input[autocomplete=username]')"), 'Invalid field receives focus')
  await evaluate("document.querySelector('.toast-close').click()")
  await captureScreenshot('login')
  await navigateAndCapture('/register', 'register', "document.querySelector('.auth-card--register input[type=email]') !== null")
  assert(await evaluate("Math.round(document.querySelector('.auth-card--register').getBoundingClientRect().width) >= 400"), 'Register card has readable desktop width')
  await navigateAndCapture('/forgot', 'forgot-password')
  await evaluate(`(() => {
    const input = document.querySelector('input[type="email"]');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'visual-qa@example.test');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  await evaluate("document.querySelector('form')?.requestSubmit()")
  await waitForHash('/forgot/sent')
  await captureScreenshot('forgot-password-sent')
  await navigateAndCapture('/reset', 'reset-password', "document.querySelector('input[type=password]') !== null")
  await navigateAndCapture('/login', 'login-ready')

  // Doctor flow: Email/username + password Sign In -> patient list -> history -> Leg Data Register.
  await evaluate(`(() => {
    const username = document.querySelector('.auth-card--login input[autocomplete=username]');
    const password = document.querySelector('.auth-card--login input[type=password]');
    if (!username || !password) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(username, 'somchai.md@hospital.demo');
    username.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(password, 'demo1234');
    password.dispatchEvent(new Event('input', { bubbles: true }));
    username.dispatchEvent(new Event('change', { bubbles: true }));
    password.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  await evaluate("document.querySelector('.auth-card--login form').requestSubmit()")
  await waitForHash('/home')
  assert(await evaluate("Boolean(document.querySelector('.v16-dashboard h1'))"), 'Authenticated mock landing renders after sign in')
  await captureScreenshot('authenticated-mock-landing')
  await waitFor(async () => await evaluate("Boolean(document.querySelectorAll('.v16-dashboard-metric strong').length === 4 && [...document.querySelectorAll('.v16-dashboard-metric strong')].every(e => /^\\d+$/.test(e.textContent)))"), 'dashboard metrics loaded')
  assert(await evaluate("Boolean(document.querySelector('.v16-sidebar a[href=\"#/patients\"]'))"), 'Patients are permanently visible in the sidebar')
  assert(await evaluate("document.querySelectorAll('.v16-collapse').length===1 && Boolean(document.querySelector('.v16-sidebar-brand-row .v16-collapse')) && !document.querySelector('.v16-toolbar .v16-collapse')"), 'Sidebar collapse action is beside the brand, not in the toolbar')
  assert(await evaluate("!document.querySelector('.v16-theme-controls')"), 'Appearance control is absent from dashboard')
  await evaluate("document.querySelector('.v16-collapse').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.v16-shell--collapsed'))"), 'sidebar collapsed')
  await evaluate("document.querySelector('.v16-collapse').click()")
  await evaluate("document.querySelector('.v16-sidebar a[href=\"#/settings\"]').click()")
  await waitForHash('/settings')
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.v16-language-options'))"), 'settings controls')
  await evaluate("document.querySelector('.v16-language-options button[lang=en]').click()")
  await waitFor(async () => await evaluate("Boolean(document.documentElement.lang === 'en')"), 'language switched in Settings')
  assert(await evaluate("document.querySelectorAll('.v16-theme-controls').length === 1 && !document.querySelector('.v16-sidebar .v16-theme-controls')"), 'Appearance control is available only in Settings')
  await evaluate("document.querySelector('.v16-settings .v16-theme-controls button:last-child').click()")
  await waitFor(async () => await evaluate("Boolean(document.documentElement.dataset.theme === 'dark')"), 'dark mode enabled')
  assert(await evaluate(`(() => {
    const control=document.querySelector('.v16-settings .v16-theme-controls');
    const buttons=[...control.querySelectorAll('button')];
    return buttons.length===2 && control.textContent.trim()==='' && control.dataset.selected==='dark' && buttons[1].getAttribute('aria-pressed')==='true' && getComputedStyle(document.documentElement).colorScheme==='dark' && getComputedStyle(document.querySelector('.v16-sidebar')).backgroundColor==='rgb(30, 33, 38)' && getComputedStyle(document.querySelector('.v16-workspace')).backgroundColor==='rgb(20, 22, 25)' && localStorage.getItem('leg_swelling_theme_v3')==='dark';
  })()`), 'Dark mode changes actual surfaces and saves icon-only preference')
  await captureScreenshot('settings-dark')
  await evaluate("document.querySelector('.v16-settings .v16-theme-controls button:first-child').click()")
  await waitFor(async () => await evaluate("Boolean(document.documentElement.dataset.theme === 'light')"), 'light mode enabled')
  assert(await evaluate("getComputedStyle(document.querySelector('.v16-sidebar')).backgroundColor==='rgb(255, 255, 255)' && document.querySelector('.v16-settings .v16-theme-controls').dataset.selected==='light'"), 'Light mode restores the light palette')
  await evaluate("document.querySelector('.v16-language-options button[lang=th]').click()")
  await evaluate("document.querySelector('.v16-sidebar a[href=\"#/home\"]').click()")
  await waitForHash('/home')
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.v16-patient-entry'))"), 'dashboard return')

  assert(await evaluate("Boolean(document.querySelector('.v16-patient-entry')?.getBoundingClientRect().height >= 44)"), 'Patient table entry is prominent')
  await evaluate("document.querySelector('.v16-patient-entry').click()")
  await waitForHash('/patients')
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table tbody tr:has(td.cell-nowrap)').length")) > 0, 'patient table rows')
  assert(await evaluate("Boolean(document.querySelector('.topbar'))"), 'Doctor sees the workspace header')
  assert(await evaluate("Boolean(document.querySelector('.clinical-table'))"), 'Patient list table renders')
  assert(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table thead th').length === 5"), 'Doctor patient table preserves the five Figma columns')
  assert(await evaluate("getComputedStyle(document.querySelector('.top-search.page-search')).backgroundColor === 'rgb(255, 255, 255)'"), 'Search field uses a clear white surface')
  assert(await evaluate("parseFloat(getComputedStyle(document.querySelector('.table-wrap')).borderTopLeftRadius) >= 6"), 'Patient table frame has defined corners')
  await captureScreenshot('doctor-patient-list')
  const searchWorks = await evaluate(`(() => {
    const input = document.querySelector('.top-search.page-search input');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'P001');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  assert(searchWorks, 'Patient search input accepts a query')
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table tbody tr:has(td.cell-nowrap)').length")) === 1, 'patient search filter result')
  assert(await evaluate("document.querySelector('.clinical-table tbody tr td')?.innerText.trim() === 'P001'"), 'Patient search filters the table by HN')
  await evaluate(`(() => {
    const input = document.querySelector('.top-search.page-search input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table tbody tr:has(td.cell-nowrap)').length")) > 1, 'patient search clear')

  const historyLinkClicked = await evaluate(`(() => {
    const row = document.querySelector('.clinical-table tbody tr');
    const link = row && [...row.querySelectorAll('a')].find((a) => /#\\/patients\\/[^/]+$/.test(a.getAttribute('href') || a.href));
    if (!link) return false;
    link.click();
    return true;
  })()`)
  assert(historyLinkClicked, 'First patient history link is available')
  await waitFor(async () => (await evaluate('location.hash')).includes('/patients/'), 'patient history route')
  await waitFor(async () => (await evaluate("document.body.innerText.includes('Leg exam history') || document.body.innerText.includes('ประวัติการตรวจขา')")), 'patient history content')
  await captureScreenshot('patient-history')
  await evaluate("document.querySelector('.workspace-back-row button').click()")
  await waitForHash('/patients')
  await clickLinkByPattern('#\\/patients\\/P001$', 'Return to patient history')
  await waitForHash('/patients/P001')
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.patient-history-page'))"), 'patient history after back')

  const examLinkClicked = await evaluate(`(() => {
    const link = [...document.querySelectorAll('a')].find((a) => /#\\/patients\\/[^/]+\\/exam$/.test(a.href));
    if (!link) return false;
    link.click();
    return true;
  })()`)
  assert(examLinkClicked, 'Add new leg exam action is available')
  await waitFor(async () => (await evaluate('location.hash')).endsWith('/exam'), 'Leg Data Register route')
  await waitFor(async () => (await evaluate("Boolean(document.querySelector('.exam-register-page, .exam-page, [data-testid=exam-register]')) || document.body.innerText.toLowerCase().includes('leg data') || document.body.innerText.includes('ข้อมูลขาของผู้ป่วย')")), 'Leg Data Register content')
  assert(await evaluate("Boolean(document.querySelector('input[type=file]'))"), 'Leg Data Register exposes photo upload controls')
  assert(await evaluate("!document.querySelector('.exam-register-card')?.contains(document.querySelector('.exam-patient-meta'))"), 'Patient ID and Visit Number sit above the examination panel')
  assert(await evaluate("document.querySelectorAll('.exam-leg-upload').length === 2"), 'Both left and right photo sections are visible by default')
  assert(await evaluate("Math.round(document.querySelector('.exam-register-card').getBoundingClientRect().width) >= 900"), 'Leg Data Register uses the expanded desktop width')
  assert(await evaluate(`(() => { const box = document.querySelector('.exam-extra-photos'); if (!box) return false; const r = box.getBoundingClientRect(); return parseFloat(getComputedStyle(box).paddingLeft) >= 12 && [...box.querySelectorAll('strong,p,label.exam-extra-photos__picker')].every(el => { const b=el.getBoundingClientRect(); return b.left >= r.left && b.right <= r.right+1 && b.top >= r.top && b.bottom <= r.bottom+1; }); })()`), 'Additional photo text and action stay inside their padded container')
  await captureScreenshot('leg-data-register')
  await evaluate(`(() => {
    const input = document.querySelector('.exam-notes-field textarea');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(input, 'Synthetic unsaved note');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
  await evaluate("document.querySelector('.v16-sidebar nav button').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.glass-modal-actions'))"), 'sign-out confirmation on dirty exam')
  await evaluate("document.querySelector('.glass-modal-actions button:last-child').click()")
  await waitFor(async () => await evaluate("Boolean(/unsaved changes|ยังไม่ได้บันทึก/i.test(document.querySelector('.glass-modal-title')?.textContent || ''))"), 'unsaved-work confirmation')
  await evaluate("document.querySelector('.glass-modal-actions button:first-child').click()")
  assert(await evaluate("sessionStorage.getItem('leg_swelling_monitor_user_v1') !== null && location.hash.endsWith('/exam') && document.querySelector('.exam-notes-field textarea').value==='Synthetic unsaved note'"), 'Cancelling unsaved-work confirmation preserves the draft and session')
  await navigateAndCapture('/patients/P001/exams/EX-P001-3', '3d-result-view', "document.querySelector('.result-layout') !== null")
  assert(await evaluate("!document.querySelector('.result-viewer-col canvas')"), 'Legacy history must not show a substitute procedural model')
  await navigateAndCapture('/patients/P002/exams/EX-P001-3', 'cross-patient-denied', "Boolean(document.querySelector('.alert-err'))")
  assert(await evaluate("!document.querySelector('.result-layout')"), 'Cross-patient examination must not render')
  await navigateAndCapture('/patients/P001/exams/EX-P001-3', '3d-result-layout', "document.querySelector('.result-layout') !== null")
  assert(await evaluate("getComputedStyle(document.querySelector('.result-layout')).gridTemplateColumns.split(' ').length === 2"), '3D workspace uses two columns')
  assert(await evaluate("document.querySelector('.result-viewer-col').getBoundingClientRect().width / document.querySelector('.result-layout').getBoundingClientRect().width > .60"), '3D workspace devotes more than 60% width to the viewer')
  assert(await evaluate("parseFloat(getComputedStyle(document.querySelector('.result-page-card')).borderTopLeftRadius) >= 6"), '3D result outer frame has defined corners')
  assert(await evaluate("Boolean(document.querySelector('.workspace-back-row button')?.getBoundingClientRect().height >= 44)"), '3D result has a visible Back action')
  await evaluate("document.querySelector('.result-leg-selector-details')?.querySelector('summary')?.click()")
  const rightLegTab = await evaluate(`(() => {
    const target = [...document.querySelectorAll('[role=radio]')].find((node) => /ขาขวา|right leg/i.test(node.innerText || node.textContent || ''));
    if (!target) return false;
    target.click();
    return true;
  })()`)
  if (rightLegTab) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    await captureScreenshot('3d-result-right-leg')
    assert(await evaluate("document.querySelector('[role=radio][aria-checked=true]')?.innerText.toLowerCase().includes('ขาขวา') || /right leg/i.test(document.querySelector('[role=radio][aria-checked=true]')?.innerText || '')"), '3D result switches to the right-leg measurements')
  }
  await navigateAndCapture('/patients/P001/view', 'patient-view', "document.querySelector('.patient-context') !== null")
  assert(await evaluate("document.querySelector('.patient-context .exam-patient-id strong')?.textContent === 'P001' && Boolean(document.querySelector('.patient-context-name')?.textContent.trim())"), 'Patient information shows compact patient ID and name')
  assert(await evaluate("getComputedStyle(document.body).fontFamily.includes('system-ui') && getComputedStyle(document.body).fontFamily.startsWith('-apple-system')"), 'Apple system font has priority in the UI stack')
  await clickLinkByRoute('/home')
  await waitForHash('/home')
  await clickLinkByRoute('/patients')
  await waitForHash('/patients')
  await navigateAndCapture('/patients/P001/edit', 'patient-edit')
  await navigateAndCapture('/patients/P001', 'patient-history-return')

  await clickLinkByRoute('/patients')
  await waitForHash('/patients')
  await clickLinkByPattern('#\\/reports(?:\\?.*)?$', 'Data Report')
  await waitForHash('/reports')
  assert(await evaluate("document.body.innerText.length > 40"), 'Reports page renders content')
  assert(await evaluate("[...document.querySelectorAll('.reports-figma-section .clinical-table')].every((table) => table.getBoundingClientRect().width <= table.parentElement.clientWidth + 2)"), 'Report tables fit the expanded desktop content area')
  await captureScreenshot('data-report')
  await clickLinkByRoute('/profile')
  await waitForHash('/profile')
  assert(await evaluate("document.body.innerText.length > 40"), 'User profile page renders content')
  await captureScreenshot('user-info')
  await clickLinkByRoute('/profile/password')
  await waitForHash('/profile/password')
  assert(await evaluate("document.querySelectorAll('input[type=password]').length === 3"), 'Change-password form renders all three password fields')
  await captureScreenshot('user-password-edit')
  await clickLinkByRoute('/profile')
  await waitForHash('/profile')
  await clickLinkByRoute('/profile/edit')
  await waitForHash('/profile/edit')
  assert(await evaluate("Boolean(document.querySelector('.form-stack input[type=email], .form-stack input:not([type=password])'))"), 'User profile edit form renders')
  assert(await evaluate("Boolean(document.querySelector('.profile-page--edit button[type=submit]')?.getBoundingClientRect().height >= 44)"), 'Profile edit save action is visible')
  await captureScreenshot('user-info-edit')
  const logoutClicked = await evaluate(`(() => {
    const target = [...document.querySelectorAll('.topbar-right button, button')].find((button) => /ออกจากระบบ|log\s*out|logout|sign\s*out/i.test(button.innerText || ''));
    if (!target) return false;
    target.click();
    return true;
  })()`)
  assert(logoutClicked, 'Sign-out action is available')
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.glass-modal-actions'))"), 'sign-out confirmation')
  assert(await evaluate("sessionStorage.getItem('leg_swelling_monitor_user_v1') !== null && location.hash.includes('/profile/edit')"), 'Opening confirmation preserves the session')
  await evaluate("document.querySelector('.glass-modal-actions button:first-child').click()")
  await waitFor(async () => await evaluate("Boolean(!document.querySelector('.glass-modal-actions'))"), 'sign-out cancelled')
  assert(await evaluate("sessionStorage.getItem('leg_swelling_monitor_user_v1') !== null && location.hash.includes('/profile/edit')"), 'Cancelling sign-out preserves the session and route')
  await evaluate("document.querySelector('.v16-sidebar nav button').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.glass-modal-actions'))"), 'sign-out confirmation reopened')
  await evaluate("document.querySelector('.glass-modal-actions button:last-child').click()")
  await waitForHash('/login')
  assert(await evaluate("sessionStorage.getItem('leg_swelling_monitor_user_v1') === null"), 'Confirmed sign-out clears the demo session')
  assert(await evaluate("!document.querySelector('.topbar')"), 'Logout returns to the public login screen')

  // Admin flow validates role-based navigation and console route.
  await evaluate(`(() => {
    const username = document.querySelector('.auth-card--login input[autocomplete=username]');
    const password = document.querySelector('.auth-card--login input[type=password]');
    if (!username || !password) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(username, 'admin');
    username.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(password, 'demo1234');
    password.dispatchEvent(new Event('input', { bubbles: true }));
    username.dispatchEvent(new Event('change', { bubbles: true }));
    password.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  await evaluate("document.querySelector('.auth-card--login form').requestSubmit()")
  await waitForHash('/home')
  assert(await evaluate("Boolean([...document.querySelectorAll('.v16-dashboard a')].find((a) => (a.getAttribute('href') || '').includes('/admin')))"), 'Admin mock landing shows the Admin table destination')
  await captureScreenshot('admin-authenticated-mock-landing')
  await clickLinkByRoute('/admin')
  await waitForHash('/admin')
  assert(await evaluate("document.querySelector('.admin-members-page h1')?.innerText.includes('รายชื่อสมาชิก') || document.querySelector('.admin-members-page h1')?.innerText.toLowerCase().includes('members')"), 'Admin Console heading renders')
  await captureScreenshot('admin-console')
  assert(await evaluate("Boolean(document.querySelector('.topbar'))"), 'Admin Console renders inside the authenticated shell')
  assert(await evaluate("Boolean([...document.querySelectorAll('.admin-members-actions a')].find((a) => (a.getAttribute('href') || '').includes('/admin/members/new')))"), 'Admin Add Member action has a dedicated row above the members table')
  await clickLinkByRoute('/admin/members/new')
  await waitForHash('/admin/members/new')
  assert(await evaluate("Boolean(document.querySelector('input[type=email]')) && document.querySelectorAll('input[type=password]').length === 2"), 'Admin member-registration form renders')
  await captureScreenshot('admin-add-member')
  await clickLinkByRoute('/admin')
  await waitForHash('/admin')

  await clickLinkByRoute('/home')
  await waitForHash('/home')
  await clickLinkByRoute('/patients')
  await waitForHash('/patients')
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table tbody tr:has(td.cell-nowrap)').length")) > 0, 'admin patient table rows')
  assert(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table thead th').length === 6"), 'Admin patient table preserves the six Figma columns')
  assert(await evaluate("Boolean(document.querySelector('.patient-list-page .top-search-row .top-search') && document.querySelector('.patient-list-page .top-search-row .patient-register-action'))"), 'Admin search and Register New Patient share the Figma toolbar row')
  assert(await evaluate("(() => { const a = document.querySelector('.patient-list-page .top-search').getBoundingClientRect(); const b = document.querySelector('.patient-register-action').getBoundingClientRect(); return a.right <= b.left && Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 1; })()"), 'Admin search and registration action align on one horizontal row')
  await captureScreenshot('admin-patient-table')
  // Archive and restore a synthetic record without losing patient data.
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.patient-list-page tbody button'))"), 'archive action')
  await evaluate("[...document.querySelectorAll('.patient-list-page tbody tr')].find(r => r.cells[0]?.innerText.trim() === 'P001').querySelector('button').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.glass-modal-actions button:last-child'))"), 'archive confirmation')
  await evaluate("document.querySelector('.glass-modal-actions button:last-child').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.patient-list-page tbody tr td.cell-nowrap') && ![...document.querySelectorAll('.patient-list-page tbody tr')].some(r => r.cells[0]?.innerText.trim() === 'P001'))"), 'archived record removed from active list')
  await evaluate("document.querySelector('.patient-status-filter button:last-child').click()")
  await waitFor(async () => await evaluate("Boolean([...document.querySelectorAll('.patient-list-page tbody tr')].some(r => r.cells[0]?.innerText.trim() === 'P001'))"), 'archived record visible')
  await captureScreenshot('admin-patient-archive')
  await evaluate("[...document.querySelectorAll('.patient-list-page tbody tr')].find(r => r.cells[0]?.innerText.trim() === 'P001').querySelector('button').click()")
  await waitFor(async () => await evaluate("Boolean(document.querySelector('.glass-modal-actions button:last-child'))"), 'restore confirmation')
  await evaluate("document.querySelector('.glass-modal-actions button:last-child').click()")
  await waitFor(async () => await evaluate("Boolean(!document.querySelector('.patient-list-page tbody button'))"), 'restored record removed from archive')
  await evaluate("document.querySelector('.patient-status-filter button:first-child').click()")
  await waitFor(async () => await evaluate("Boolean([...document.querySelectorAll('.patient-list-page tbody tr')].some(r => r.cells[0]?.innerText.trim() === 'P001'))"), 'restored record returns to active list')
  await clickLinkByPattern('#\\/patients\\/new$', 'Register patient')
  await waitForHash('/patients/new')
  assert(await evaluate("Boolean(document.querySelector('.form-stack input'))"), 'Patient registration form renders')
  assert(await evaluate("Boolean(document.querySelector('.patient-form-page > form > label.field textarea'))"), 'Patient form contains the wide medical-history area')
  assert(await evaluate("Math.round(document.querySelector('.patient-form-page > form > label.field textarea').getBoundingClientRect().width) >= 600"), 'Medical-history field uses expanded width')
  assert(await evaluate("Boolean(document.querySelector('.patient-form-page button[type=submit]')?.getBoundingClientRect().height >= 44)"), 'Patient registration primary action is readable')
  await captureScreenshot('admin-patient-register')
  await clickLinkByRoute('/patients')
  await waitForHash('/patients')
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('.patient-list-page .clinical-table tbody tr:has(td.cell-nowrap)').length")) > 0, 'patient list before view/edit')
  await clickLinkByPattern('#\\/patients\\/[^/]+\\/view$', 'View patient')
  await waitFor(async () => (await evaluate('location.hash')).endsWith('/view'), 'patient view route')
  await waitFor(() => evaluate("Boolean(document.querySelector('.patient-form-page .form-stack'))"), 'Patient view form renders')
  assert(await evaluate("Boolean(document.querySelector('.patient-doctor-view-stack'))"), 'Patient view stacks search and assigned doctor fields as in Figma')
  await captureScreenshot('admin-patient-view')
  await clickLinkByRoute('/home')
  await waitForHash('/home')
  await clickLinkByRoute('/patients')
  await waitForHash('/patients')
  await clickLinkByPattern('#\\/patients\\/[^/]+\\/edit$', 'Edit patient')
  await waitFor(async () => (await evaluate('location.hash')).endsWith('/edit'), 'patient edit route')
  await waitFor(() => evaluate("Boolean(document.querySelector('.patient-form-page .form-stack input:not([disabled])'))"), 'Patient edit form renders editable fields')
  await captureScreenshot('admin-patient-edit')
  await clickLinkByRoute('/home')
  await waitForHash('/home')
  await clickLinkByRoute('/admin')
  await waitForHash('/admin')

  // Approved desktop/laptop acceptance scope. No mobile certification in v15.
  for (const width of [1280, 1440, 1920]) {
    await cdpSend('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: false})
    for (const route of ['/home', '/patients', '/admin', '/profile']) {
      await cdpSend('Page.navigate', { url: `${BASE_URL}/#${route}` })
      await waitForHash(route)
      await waitFor(async () => await evaluate("Boolean(document.querySelector('.fig-page, .v16-dashboard, .authenticated-home'))"), `desktop page ${route}`)
      assert(!(await evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth + 2')), `${route} has no page-level overflow at ${width}px`)
      await captureScreenshot(`${width}-${route.slice(1)}`)
    }
  }

  log('\nE2E smoke test completed successfully.')
}

try {
  await main()
} catch (error) {
  console.error('\nE2E smoke test failed:', error)
  if (serverProcess && serverOutput.trim()) console.error('\nVite output:\n', serverOutput)
  process.exitCode = 1
} finally {
  try { socket?.close() } catch { /* no-op */ }
  for (const child of [browserProcess, serverProcess]) {
    if (child && !child.killed) child.kill('SIGTERM')
  }
  await rm(profileDir, { recursive: true, force: true }).catch(() => undefined)
}
