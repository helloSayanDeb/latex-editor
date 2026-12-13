// A fresh worker and in-memory TeX filesystem for each build. Only the fixed
// browser demo assets are fetched. No source or filenames go into requests.
self.onmessage = async function compile({data}) {
  const reply = self.postMessage.bind(self);
  let failure = '';
  let output = '';
  try {
    const response = await fetch('/vendor/tex-demo/article.gz', {cache:'force-cache'});
    if (!response.ok || !response.body) throw Error('Demo assets unavailable. Reload the website to retry.');
    const files = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    const warnings = new Set();
    self.postMessage = raw => {
      const msg = JSON.parse(raw);
      if (msg.command === 'stdout' || msg.command === 'stderr') {
        const line = msg.contents || '';
        if (/Warning:|^(Over|Under)full/.test(line) && warnings.size < 10) warnings.add(line.trim().slice(0,240));
        if (!failure && /^!|^input\.tex:\d+:/.test(line)) failure = line.slice(0,180);
        if (/^l\.\d+/.test(line) && failure) failure += ' ' + line.slice(0,70);
      }
      if (msg.command === 'error') failure ||= 'TeX could not finish this example.';
      if (msg.msg_id === 2) output = msg.result;
    };
    importScripts('/vendor/tex-demo/pdftex-worker.js');
    const engine = self.onmessage;
    function send(command,args,id=0) {
      engine({data:JSON.stringify({command,arguments:args,msg_id:id})});
    }
    const folders = new Set();
    for (const [file,encoded] of Object.entries(files)) {
      const slash = file.lastIndexOf('/');
      const folder = file.slice(0,slash) || '/';
      if (!folders.has(folder) && folder !== '/') {
        send('FS_createPath',['/',folder,true,true]);
        folders.add(folder);
      }
      send('FS_createDataFile',[folder,file.slice(slash+1),atob(encoded),true,false]);
    }
    // The bundled LaTeX format otherwise crops the PDF to the content bounds.
    // Keep explicit pdfTeX overrides and preserve source line numbers.
    const dimensions = ['width','height'].filter(axis =>
      !data.split('\n').some(line => line.split('%')[0].includes('\\pdfpage'+axis))
    ).map(axis => '\\pdfpage'+axis+'=\\paper'+axis+'\\relax ').join('');
    const input = data.replace(/^([^%\n]*?)\\begin\s*\{document\}/m,
      (_,prefix) => prefix+dimensions+'\\begin{document}');
    const bytes = new TextEncoder().encode(input);
    send('FS_createDataFile',['/','input.tex',Array.from(bytes),true,true]);
    send('run',['-no-shell-escape','-interaction=nonstopmode','-halt-on-error','-output-format','pdf','input.tex'],1);
    if (failure) throw Error(failure);
    send('FS_readFile',['/input.pdf'],2);
    if (!output?.startsWith('%PDF-')) throw Error('No PDF produced. Check your document body.');
    const pdf = Uint8Array.from(output,c=>c.charCodeAt(0));
    reply({pdf,warnings:[...warnings]},[pdf.buffer]);
  } catch(error) {
    reply({error: failure || error.message || 'Compilation failed.'});
  }
};
