/* Executes the actual pure sign-out helper and presentation functions with lightweight JSX/context doubles.
 * Does not mount React, exercise browser events, or perform type checking. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript')
function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => {
    if (!(name in mocks)) throw new Error(`Unexpected dependency ${name}`)
    return mocks[name]
  }, module, module.exports)
  return module.exports
}
const { confirmSignOut } = load('src/lib/signOutFlow.ts')
const { translations } = load('src/i18n/translations.ts')
const jsx = (type, props, key) => ({ type, props, key })
function collect(node, pred) {
  if (Array.isArray(node)) return node.flatMap(n => collect(n, pred))
  if (!node || typeof node !== 'object' || !node.props) return []
  return [...(pred(node) ? [node] : []), ...collect(node.props.children, pred)]
}
async function run() {
  for (const [first, second, expected] of [[false, true, false], [true, false, false], [true, true, true]]) {
    const calls = []
    const result = await confirmSignOut(async () => { calls.push('confirm'); return first }, async () => { calls.push('guard'); return second }, () => calls.push('logout'))
    assert.equal(result, expected)
    assert.deepEqual(calls, first ? (second ? ['confirm', 'guard', 'logout'] : ['confirm', 'guard']) : ['confirm'])
  }
  let logoutCount = 0
  await assert.rejects(() => confirmSignOut(async () => true, async () => { throw Error('guard failed') }, () => logoutCount++))
  assert.equal(logoutCount, 0)
  console.log('PASS sign-out decision paths, cancellation at either step, rejection fails closed')
  for (const lang of ['en', 'th']) {
    const mocks = {
      'react/jsx-runtime': { jsx, jsxs: jsx },
      'lucide-react': { CheckCircle2: 'check', ImagePlus: 'image' },
      '../../../context/LanguageContext': { useLanguage: () => ({ lang, t: translations[lang] }) },
      '../../../components/LegPhotoUploadCard': { default: 'upload' },
      '../../../components/SupportingPhotos': { default: 'supporting' },
    }
    const base = 'src/features/examinations/components/'
    const selector = load(base + 'ExamSideSelector.tsx', mocks).default
    const photos = load(base + 'ExamPhotoSection.tsx', mocks).default
    const clinical = load(base + 'ExamClinicalNotes.tsx', mocks).default
    for (const requiredSides of [['left'], ['right'], ['left', 'right']]) {
      const toggled = []
      const choices = collect(selector({ requiredSides, onToggle: s => toggled.push(s) }), n => n.type === 'input')
      assert.deepEqual(choices.map(n => n.props.checked), ['left','right'].map(s => requiredSides.includes(s)))
      choices.forEach(n => n.props.onChange()); assert.deepEqual(toggled, ['left','right'])
      const calls = []
      const filesBySide = { left: [{ name: 'L.jpg' }], right: [{ name: 'R.jpg' }] }
      const thumbnailsBySide = { left: ['L'], right: ['R'] }
      const cards = collect(photos({ requiredSides, filesBySide, thumbnailsBySide, statusForSide: s => s, onAppend: (s,f) => calls.push(['append',s,f]), onReplace: (s,f) => calls.push(['replace',s,f]) }), n => n.type === 'upload')
      assert.deepEqual(cards.map(c => c.props.side), requiredSides)
      for (const c of cards) {
        const side = c.props.side
        assert.equal(c.props.files, filesBySide[side]); assert.equal(c.props.thumbnails, thumbnailsBySide[side]); assert.equal(c.props.pipelineStatus, side)
        c.props.onFilesSelected(['test']); c.props.onRemove(0); c.props.onClear()
        assert.deepEqual(calls.splice(0), [['append',side,['test']],['replace',side,[]],['replace',side,[]]])
      }
    }
    for (const disabled of [true,false]) {
      const calls = [], extraFiles = ['sample']
      const view = clinical({ symptomSummary:'s',diagnosis:'d',bloodTestNotes:'b',notes:'n',extraFiles,disabled,onSymptomChange:v=>calls.push(['s',v]),onDiagnosisChange:v=>calls.push(['d',v]),onBloodTestChange:v=>calls.push(['b',v]),onNotesChange:v=>calls.push(['n',v]),onExtraPhotos:v=>calls.push(['extra',v]),onRemoveExtraPhoto:i=>calls.push(['remove',i]) })
      const textareas = collect(view,n=>n.type==='textarea')
      assert.deepEqual(textareas.map(n=>n.props.value),['s','d','b','n']); assert(textareas.every(n=>n.props.disabled===disabled))
      textareas.forEach(n=>n.props.onChange({target:{value:'updated'}}))
      const input = collect(view,n=>n.type==='input')[0]
      const event={currentTarget:{files:extraFiles,value:'selected'}}; input.props.onChange(event); assert.equal(event.currentTarget.value,''); assert.equal(input.props.disabled,disabled)
      const supporting=collect(view,n=>n.type==='supporting')[0]; assert.equal(supporting.props.disabled,disabled); supporting.props.onRemove(0)
      assert.deepEqual(calls,[['s','updated'],['d','updated'],['b','updated'],['n','updated'],['extra',extraFiles],['remove',0]])
    }
    console.log(`PASS ${lang}: selected sides, per-leg uploads/removal, controlled notes, supporting file callbacks, disabled props (isolated presentation)`)
  }
  const read = p => fs.readFileSync(p,'utf8')
  assert(!read('src/components/layout/Sidebar.tsx').includes('ThemeControls'))
  assert(read('src/pages/SettingsPage.tsx').includes('<ThemeControls />'))
  assert(read('src/components/Layout.tsx').includes('useSignOut()') && read('src/pages/ForgotFlow.tsx').includes('useSignOut()'))
  assert(read('src/hooks/useSignOut.ts').includes("navigate('/login', { replace: true })"))
  console.log('PASS source assertions: settings-only appearance and shared sign-out hook')
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
