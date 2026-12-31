// Repeatable, fail-closed QA runner. Optional API/browser phases use disposable projects.
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname,'..'), args = new Set(process.argv.slice(2)), results = [];
process.chdir(root); fs.mkdirSync('tmp',{recursive:true});
const checks = ['ai-conversation','ai-provider','pdf-chat','format','image','privacy','setup','workspace','review','review-visual','interaction'].map(name=>['tests/'+name+'-regressions.cjs']);
checks.push(['tests/journal-git-regressions.cjs']);
checks.push(['tests/build-history-regressions.cjs']);
checks.push(['tests/wizard-regressions.cjs']);
if(process.platform==='win32')checks.push(['tests/removal-menu-tests.cjs']);
checks.push(['tests/bootstrap-regression.cjs'],['tests/windows-runtime-regression.cjs']);
checks.push(['tests/installer-regressions.cjs'],['tests/update-source-tests.cjs'],['tests/maintenance-tests.cjs'],['tests/release-validation-tests.cjs'],['tests/server-lifecycle-tests.cjs'],['tests/project-save-regression.cjs']);
checks.push(['tests/package-regressions.cjs']);
checks.push(['tests/private-compiler-setup.cjs']);
checks.push(['tests/compiler-foundation-regressions.cjs']);
checks.push(['tests/chat-history-regressions.cjs'],['tests/context-menu-policy-tests.cjs'],['tests/editor-productivity-tests.cjs'],['tests/build08-context-insert-tests.cjs'],['tests/build09-write-prompts-tests.cjs'],['tests/build10-research-tests.cjs'],['tests/build11-research-tests.cjs'],['tests/build12-settings-regressions.cjs'],['tests/build13-reliability-tests.cjs'],['tests/ai-evals-offline.cjs']);
checks.push([path.join(path.dirname(require.resolve('typescript/package.json')),'bin','tsc'),'--noEmit']);
checks.push([path.join(path.dirname(require.resolve('eslint/package.json')),'bin','eslint.js'),'.','--format','json','--output-file','tmp/qa-eslint.json']);
const env = { ...process.env, VEZQUILL_TEST_URL: process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306' };
env.VEZQUILL_PORT = new URL(env.VEZQUILL_TEST_URL).port;
if(args.has('--api')) checks.push(...['workflow-regressions','edge-case-audit','engine-identity-audit','feature-audit','workspace-live-tests'].map(name=>['tests/'+name+'.cjs']),['tests/privacy-regressions.cjs','--live'],['tests/format-regressions.cjs','--live']);
if(args.has('--browser')) checks.push(...['interaction','workspace','studio','premium','quality','ai','build-history','dashboard-update','major','library','controls','ai-chat-history','context-menu','productivity'].map(name=>['tests/'+name+'-browser-tests.cjs']));
for(const command of checks) {
  const started=Date.now(); console.log('\nCHECK '+command.join(' '));
  const result=spawnSync(process.execPath,command,{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:600000});
  if(command[0].endsWith('eslint.js') && fs.existsSync('tmp/qa-eslint.json')) { const lint=JSON.parse(fs.readFileSync('tmp/qa-eslint.json','utf8')); console.log('Lint: '+lint.reduce((sum,file)=>sum+file.errorCount,0)+' errors, '+lint.reduce((sum,file)=>sum+file.warningCount,0)+' warnings.'); }
  results.push({ check: command.join(' '), status: result.status===0?'PASS':'FAIL', exitCode: result.status, milliseconds:Date.now()-started, ...(result.error?{error:result.error.message}:{}) });
}
const summary={ testedAt:new Date().toISOString(),node:process.version,platform:process.platform,results };
fs.writeFileSync('tmp/qa-results.json',JSON.stringify(summary,null,2));
console.log('\n'+results.filter(row=>row.status==='PASS').length+'/'+results.length+' QA groups passed. Evidence: tmp/qa-results.json');
if(results.some(row=>row.status==='FAIL'))process.exitCode=1;
