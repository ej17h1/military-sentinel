// End-to-end smoke test: drives the real app in Chromium and checks that every
// page renders, buttons act on the shared simulation state, scenarios switch,
// credential states verify correctly, incidents move through the operator
// workflow, exports download, and Arabic switches the layout to RTL.
//
//   node e2e/smoke.cjs [baseUrl] [screenshotDir]
//
// baseUrl defaults to http://localhost:8000 (backend serving the built UI).

const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const BASE = process.argv[2] || 'http://localhost:8000'
const SHOTS = process.argv[3] || ''
const results = []
const errors = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}

async function shot(page, name) {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

// live store snapshot (localStorage is written on a 2.5 s debounce)
const state = (page) => page.evaluate(() => ({ state: window.__sentinel.snapshot() }))

async function go(page, route) {
  await page.goto(`${BASE}/#${route}`)
  await page.waitForTimeout(600)
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

  // ---- first load: autostart, live command center ----
  await page.goto(`${BASE}/`)
  await page.waitForSelector('text=Command Center')
  await page.waitForTimeout(6000)
  const running = await page.locator('header >> text=Running').count()
  check('first visit autostarts the simulation', running > 0)
  const backendPill = await page.locator('text=Backend online').count()
  check('backend detected as online', backendPill > 0)
  const canvasCount = await page.locator('canvas').count()
  check('3D site canvas rendered on command center', canvasCount > 0, `${canvasCount} canvas`)
  await shot(page, '01-command-center')

  // ---- navigation through every page ----
  const routes = [
    ['/site', '3D Site'],
    ['/radar', 'Radar Monitoring'],
    ['/cameras', 'Camera Surveillance'],
    ['/sensors', 'Sensor Network'],
    ['/sentinel-id', 'SENTINEL ID'],
    ['/ai', 'AI Analytics'],
    ['/fusion', 'Data Fusion'],
    ['/incidents', 'Incidents'],
    ['/simulation', 'Simulation Control'],
    ['/reports', 'Reports'],
    ['/docs', 'Documentation'],
    ['/', 'Command Center'],
  ]
  for (const [route, title] of routes) {
    await page.locator(`nav a[href="#${route}"]`).first().click()
    await page
      .waitForFunction((t) => document.querySelector('h1')?.textContent?.trim() === t, title, { timeout: 8000 })
      .catch(() => {})
    const h1 = (await page.locator('h1').first().textContent())?.trim()
    check(`nav ${route}`, h1 === title, `h1="${h1}"`)
  }

  // ---- simulation control: scenario switching + speed ----
  await go(page, '/simulation')
  const before = await state(page)
  await page.locator('article', { hasText: 'Unknown Event' }).getByRole('button').click()
  await page.getByRole('radio', { name: '4×' }).click()
  await page.waitForTimeout(3000)
  const sc = await page.locator('article', { hasText: 'Unknown Event' }).locator('text=Active').count()
  check('scenario switch to Unknown Event', sc > 0)
  await page.waitForTimeout(14000) // ~56 simulated seconds at 4×
  await shot(page, '02-simulation')
  let s = await state(page)
  check('scenario persisted in shared state', s?.state?.scenarioId === 'unknown_event')
  check('speed set to 4×', s?.state?.speed === 4)
  check('events keep flowing', s.state.stats.eventsTotal > (before?.state?.stats?.eventsTotal ?? 0), `total=${s.state.stats.eventsTotal}`)
  const scripted = s.state.events.filter((e) => e.origin === 'script' && e.scenario === 'unknown_event')
  check('scripted Unknown Event observations generated', scripted.length >= 3, `${scripted.length} scripted`)
  const ml = s.state.events.filter((e) => e.analysis)
  const engines = [...new Set(ml.map((e) => e.analysis.engine))]
  check('events classified by ML', ml.length > 0, `engines=${engines.join(',')}`)
  check('backend scikit-learn engine used', engines.some((e) => e.startsWith('backend:')))

  // manual generation
  await page.getByRole('radio', { name: 'Ground sensor' }).click()
  await page.locator('select').filter({ has: page.locator('option[value="environmental"]') }).first().selectOption('environmental')
  await page.getByRole('button', { name: 'Generate events' }).click()
  const genMsg = await page
    .locator('text=/Events generated: \\d+/')
    .first()
    .waitFor({ timeout: 4000 })
    .then(() => 1, () => 0)
  check('manual generator reports events', genMsg > 0)
  await page.getByRole('button', { name: '25' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('radio', { name: 'Credential' }).click()
  await page.locator('select').filter({ has: page.locator('option[value="revoked"]') }).first().selectOption('revoked')
  await page.getByRole('button', { name: 'Generate events' }).click()
  await page.waitForTimeout(3000)
  s = await state(page)
  const revokedVer = s.state.verifications.filter((v) => v.reason === 'revoked')
  check('generated revoked-credential verification denied', revokedVer.length > 0 && revokedVer.every((v) => v.result === 'denied'))

  // ---- shared state: the same events visible elsewhere ----
  await go(page, '/fusion')
  const streamRows = await page.locator('table.tbl tbody tr').count()
  check('fusion stream shows events', streamRows > 0, `${streamRows} rows`)
  const groupBtn = page.locator('ul li button').first()
  if (await groupBtn.count()) {
    await groupBtn.click()
    await page.waitForTimeout(400)
  }
  await shot(page, '03-fusion')
  s = await state(page)
  const credInSameObject = s.state.clusters.some((c) => c.members.some((m) => m.source === 'credential' && m.truthLink === 'same_object'))
  check('credential never linked as same object', !credInSameObject)

  // ---- radar start/stop ----
  await go(page, '/radar')
  await page.getByRole('button', { name: 'Stop radar' }).click()
  await page.waitForTimeout(500)
  s = await state(page)
  check('radar stop updates state', s.state.radar.enabled === false)
  await shot(page, '04-radar-standby')
  await page.getByRole('button', { name: 'Start radar' }).click()
  await page.waitForTimeout(4500)
  s = await state(page)
  check('radar start updates state', s.state.radar.enabled === true)
  await shot(page, '05-radar')

  // ---- cameras: select + test event ----
  await go(page, '/cameras?cam=CAM-03')
  const camBefore = (await state(page)).state.events.filter((e) => e.sensorId === 'CAM-03').length
  await page.getByRole('button', { name: 'Generate test event' }).first().click()
  await page.waitForTimeout(2800)
  const camAfter = (await state(page)).state.events.filter((e) => e.sensorId === 'CAM-03').length
  check('camera test event on CAM-03', camAfter > camBefore, `${camBefore} → ${camAfter}`)
  await shot(page, '06-cameras')

  // ---- sensors: trigger ----
  await go(page, '/sensors?id=GS-E1')
  await page.getByRole('button', { name: 'Trigger event' }).click()
  await page.waitForTimeout(500)
  check('sensor trigger confirmation', (await page.locator('text=Event triggered on GS-E1').count()) > 0)
  await shot(page, '07-sensors')

  // ---- SENTINEL ID credential states ----
  await go(page, '/sentinel-id')
  const verify = async (cp, personId) => {
    const selects = page.locator('select.field')
    await selects.filter({ has: page.locator(`option[value="${cp}"]`) }).first().selectOption(cp)
    const presented = selects.filter({ has: page.locator('option[value="__unregistered__"]') }).first()
    if (personId === '__unregistered__') await presented.selectOption('__unregistered__')
    else await presented.selectOption({ label: new RegExp(`^${personId} ·`) }).catch(async () => {
      const label = await presented.locator('option', { hasText: personId }).first().textContent()
      await presented.selectOption({ label })
    })
    await page.getByRole('button', { name: 'Simulate badge tap' }).click()
    await page.waitForTimeout(300)
    const st = await state(page)
    return st.state.verifications.find((v) => v.initiatedBy === 'operator')
  }
  await page.waitForTimeout(2600)
  let v = await verify('CP-GA', 'OFF-1025')
  check('active credential granted (OFF-1025 @ CP-GA)', v && v.result === 'granted', v && `${v.result}/${v.reason}`)
  await page.waitForTimeout(2600)
  v = await verify('CP-GA', 'OFF-1030')
  check('expired credential denied (OFF-1030)', v && v.result === 'denied' && v.reason === 'expired', v && `${v.result}/${v.reason}`)
  await page.waitForTimeout(2600)
  v = await verify('CP-GA', 'ENL-2099')
  check('revoked credential denied (ENL-2099)', v && v.reason === 'revoked', v && `${v.result}/${v.reason}`)
  await page.waitForTimeout(2600)
  v = await verify('CP-GA', '__unregistered__')
  check('unregistered credential denied', v && v.reason === 'unknown_credential', v && `${v.result}/${v.reason}`)

  // revoke ENL-2048 then verify, then reinstate
  await page.locator('tr', { hasText: 'ENL-2048' }).first().click()
  await page.getByRole('button', { name: 'Revoke' }).click()
  await page.waitForTimeout(2600)
  s = await state(page)
  check('revocation updates directory', s.state.personnel.find((p) => p.id === 'ENL-2048').status === 'revoked')
  v = await verify('CP-GA', 'ENL-2048')
  check('revoked ENL-2048 now denied', v && v.reason === 'revoked', v && `${v.result}/${v.reason}`)
  await page.getByRole('button', { name: 'Reinstate' }).click()
  await page.waitForTimeout(2600)
  s = await state(page)
  check('reinstate restores ENL-2048', s.state.personnel.find((p) => p.id === 'ENL-2048').status === 'active')

  // register
  await page.locator('input[placeholder="e.g. Officer Demo 4"]').fill('Officer Demo 9')
  await page.getByRole('button', { name: 'Register and issue credential' }).click()
  await page.waitForTimeout(2600)
  s = await state(page)
  const reg = s.state.personnel.find((p) => p.name === 'Officer Demo 9')
  check('new badge registered with unique credential ref', reg && /^SID-[0-9A-F]{4}-[0-9A-F]{4}$/.test(reg.credentialRef), reg && reg.credentialRef)
  await shot(page, '08-sentinel-id')

  // ---- AI page: model card from backend, playground ----
  await go(page, '/ai')
  await page.waitForTimeout(1500)
  check('backend model card loads', (await page.locator('text=Random forest').count()) > 0)
  await page.getByRole('button', { name: 'Classify on backend' }).click()
  await page.waitForTimeout(1200)
  await shot(page, '09-ai')

  // ---- incidents workflow ----
  await go(page, '/incidents')
  s = await state(page)
  const target = s.state.incidents.find((i) => i.status === 'new')
  check('incidents exist after scenarios', Boolean(target), `${s.state.incidents.length} incidents`)
  if (target) {
    await go(page, `/incidents?id=${target.id}`)
    await page.getByRole('button', { name: 'Mark reviewed' }).click()
    await page.getByRole('button', { name: 'Acknowledge' }).click()
    await page.getByRole('button', { name: 'Mark investigated' }).click()
    await page.locator('textarea').fill('Checked camera history and radar track. Synthetic test object; no further action.')
    await page.getByRole('button', { name: 'Add note' }).click()
    await page.locator('select.field').last().selectOption('false_alarm')
    await shot(page, '10-incident-drawer')
    await page.getByRole('button', { name: 'Close incident' }).click()
    await page.waitForTimeout(2600)
    s = await state(page)
    const inc = s.state.incidents.find((i) => i.id === target.id)
    check('incident closed after ack → investigate', inc.status === 'closed' && inc.resolution === 'false_alarm')
    check('operator note saved', inc.notes.length === 1)
    check('history records every decision', ['review', 'acknowledge', 'investigate', 'note', 'close'].every((a) => inc.history.some((h) => h.action === a)))
    await page.keyboard.press('Escape')
  }
  // invalid action is refused
  s = await state(page)
  const fresh = s.state.incidents.find((i) => i.status === 'new')
  if (fresh) {
    await go(page, `/incidents?id=${fresh.id}`)
    const closeDisabled = await page.getByRole('button', { name: 'Close incident' }).isDisabled()
    check('close disabled before acknowledgement', closeDisabled)
    await page.keyboard.press('Escape')
  }

  // ---- reports & export ----
  await go(page, '/reports')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Full report (JSON)' }).click()])
  const tmp = await dl.path()
  const report = JSON.parse(fs.readFileSync(tmp, 'utf8'))
  check('JSON report export', report.events.total_generated > 0 && report.ai.analyzed > 0, `events=${report.events.total_generated}`)
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Events CSV' }).click()])
  const csv = fs.readFileSync(await dl2.path(), 'utf8')
  check('CSV events export', csv.split('\n').length > 5 && csv.startsWith('id,timestamp,source'))
  const serverCsv = await page.evaluate(async () => (await fetch('/api/export/events?format=csv')).text())
  check('server SQLite export has synced events', serverCsv.split('\n').length > 5, `${serverCsv.split('\n').length - 1} rows`)
  await shot(page, '11-reports')

  // ---- every scenario changes the data ----
  for (const [name, check_] of [
    ['Environmental Disturbance', (st) => st.environment.rainMmh > 1 || st.environment.windMps > 6],
    ['Sensor Malfunction', (st) => st.cameras.some((c) => c.id === 'CAM-04' && c.health < 0.7)],
    ['Multiple Independent Events', (st) => st.events.some((e) => e.scenario === 'multiple_events')],
    ['Credential Verification Test', (st) => st.verifications.some((v) => v.result === 'denied')],
    ['Normal Operations', (st) => st.scenarioId === 'normal_ops'],
  ]) {
    await go(page, '/simulation')
    await page.locator('article', { hasText: name }).getByRole('button').click()
    await page.getByRole('radio', { name: '8×' }).click()
    await page.waitForTimeout(9000)
    s = await state(page)
    check(`scenario "${name}" changes simulation data`, check_(s.state))
  }
  await page.getByRole('radio', { name: '1×' }).click()

  // ---- Arabic / RTL ----
  await go(page, '/')
  await page.getByRole('button', { name: 'العربية' }).click()
  await page.waitForTimeout(1200)
  const dir = await page.evaluate(() => document.documentElement.dir)
  const lang = await page.evaluate(() => document.documentElement.lang)
  check('Arabic switches document to RTL', dir === 'rtl' && lang === 'ar')
  check('Arabic navigation labels', (await page.locator('text=مركز القيادة').count()) > 0)
  await shot(page, '12-command-center-ar')
  await go(page, '/incidents')
  await shot(page, '13-incidents-ar')
  await page.getByRole('button', { name: 'English' }).click()
  await page.waitForTimeout(500)

  // ---- reset history ----
  await go(page, '/simulation')
  await page.getByRole('button', { name: 'Reset all event history' }).click()
  await page.getByRole('button', { name: 'Delete history' }).click()
  await page.waitForTimeout(3000)
  s = await state(page)
  check('history reset clears events but keeps personnel', s.state.personnel.length >= 13 && s.state.incidents.length === 0)
  check('SQLite history cleared too', (await page.locator('text=Event history cleared here and in SQLite.').count()) > 0)

  // ---- persistence across reload (localStorage is flushed on page hide) ----
  await page.reload()
  await page.waitForTimeout(1500)
  s = await state(page)
  check('state persists across reload', s.state.personnel.some((p) => p.name === 'Officer Demo 9'))

  const realErrors = errors.filter((e) => !/WebGL|GPU stall|swiftshader|THREE\.WebGLRenderer/i.test(e))
  check('no console errors', realErrors.length === 0, realErrors.slice(0, 5).join(' | '))
  if (errors.length !== realErrors.length) console.log(`(ignored ${errors.length - realErrors.length} headless-GPU messages)`)

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(2)
})
