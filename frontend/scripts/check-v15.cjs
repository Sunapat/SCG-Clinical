const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
function load(file) {
  const source = fs.readFileSync(file, 'utf8');
  const exports = {};
  new Function('exports', ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(exports);
  return exports;
}
const {isLoginIdentifier,isEmail,MIN_PASSWORD_LENGTH}=load('src/lib/uiValidation.ts');
for(const id of ['admin','doctor1','admin@hospital.demo']) assert(isLoginIdentifier(id));
for(const id of ['',' ','admin@','@hospital.demo']) assert(!isLoginIdentifier(id));
assert(!isEmail('admin')); assert.equal(MIN_PASSWORD_LENGTH,8);
console.log('PASS login identifier and email validation');
const {parentRoute,isSafePreviousRoute}=load('src/components/navigation/parentRoute.ts');
for(const [route,expected] of [['/home',null],['/login','/'],['/forgot/sent','/forgot'],['/patients/P001/view','/patients?q=P001'],['/patients/P001/exams/EX-1','/patients/P001'],['/patients/P001/exams/EX-1/edit','/patients/P001/exams/EX-1'],['/admin/members/new','/admin'],['/profile/edit','/profile']]) assert.equal(parentRoute(route,'/patients?q=P001'),expected);
assert(isSafePreviousRoute('/patients/P001/exam','/patients/P001','doctor')); assert(!isSafePreviousRoute('/patients/P001/exam','/patients/P002','doctor')); assert(!isSafePreviousRoute('/patients/P001','/patients/P001/exam','doctor')); assert(!isSafePreviousRoute('/home','/admin','doctor')); console.log('PASS eight safe-parent routes and four safe-history cases');
const {fitCameraDistance}=load('src/lib/cameraFit.ts');
for(const aspect of [.5,.7,1,1.5,2,3]) {const radius=10;const vf=21*Math.PI/180;const hf=Math.atan(Math.tan(vf)*aspect);assert(fitCameraDistance(radius,42,aspect)*Math.sin(Math.min(vf,hf))>radius);}
console.log('PASS camera fit at six aspect ratios');
function luminance(hex){return hex.match(/.{2}/g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)}
function ratio(a,b){const [hi,lo]=[luminance(a),luminance(b)].sort((a,b)=>b-a);return(hi+.05)/(lo+.05)}
for(const color of ['7BB7FF','9CC0FF','BDD0FF','DFECFF']) {const c=ratio(color,'12243A');assert(c>=4.5);console.log(`PASS ink on #${color}: ${c.toFixed(2)}:1`)}
const c=ratio('1456A0','FFFFFF');assert(c>=4.5);console.log(`PASS white on action blue: ${c.toFixed(2)}:1`);
const login=fs.readFileSync('src/pages/LoginPage.tsx','utf8');assert(login.includes('type="text" autoComplete="username"'));assert(login.includes('noValidate'));assert(login.includes('toast(message, \'err\')'));console.log('PASS login input source assertions (not a browser test)');
