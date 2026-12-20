import { Unzip, UnzipInflate } from 'fflate';
import { validateFilename, sanitizePath } from './security';
export function unpackTemplate(bytes: Uint8Array): { files: Record<string,string>; skipped: string[] } {
  if (bytes.length > 20 * 1024 * 1024) throw new Error('Choose a ZIP smaller than 20 MB.');
  const seen = new Set<string>(); let total = 0, count = 0;
  const entries:Record<string,Uint8Array>=Object.create(null);
  let inflated=0, pending=0;
  const zip=new Unzip(entry=>{
    const include=()=>{

    if (++count > 200) throw new Error('The ZIP contains too many entries (maximum 200).');
    if (entry.name.endsWith('/')) return false;
    if (entry.name.startsWith('__MACOSX/') || entry.name.split('/').some(part => part.startsWith('.'))) {
      if (entry.name.split('/').includes('..')) throw new Error('Traversal paths are not allowed.');
      return false;
    }
    sanitizePath(entry.name);
    const key = entry.name.toLowerCase(); if (seen.has(key)) throw new Error('Duplicate ZIP filenames are not supported.'); seen.add(key);
    total += (entry.originalSize ?? 0);
    if ((entry.originalSize ?? 0) > 8 * 1024 * 1024 || total > 16 * 1024 * 1024) throw new Error('Expanded template exceeds the 8 MB per-file / 16 MB total limit.');
    return true;
    };
    const keep=include();
    const chunks:Uint8Array[]=[];
    let size=0;
    pending++;
    entry.ondata=(err,chunk,final)=>{
      if(err)throw err;
      size+=chunk.length;
      inflated+=chunk.length;
      if(size>8388608||inflated>16777216)throw Error('Expanded template exceeds the 8 MB per-file / 16 MB total limit.');
      if(keep) chunks.push(chunk.slice());
      if(final){
        pending--;
        if(keep){
          const data=new Uint8Array(size);
          let offset=0;
          for(const part of chunks){data.set(part,offset);offset+=part.length;}
          entries[entry.name]=data;
        }
      }
    };
    entry.start();
  });
  zip.register(UnzipInflate);
  for(let i=0;i<bytes.length;i+=4096)zip.push(bytes.subarray(i,i+4096),i+4096>=bytes.length);
  if(pending)throw Error('Incomplete ZIP archive.');
  const names = Object.keys(entries), first = names[0]?.split('/')[0];
  const prefix = first && names.every(name => name.startsWith(first + '/')) ? first + '/' : '';
  const files: Record<string,string> = {}, skipped: string[] = [];
  let actualTotal = 0;
  for (const original of names) {
    const name = original.slice(prefix.length), data = entries[original];
    if (data.byteLength > 8 * 1024 * 1024 || (actualTotal += data.byteLength) > 16 * 1024 * 1024) {
      throw new Error('Expanded template exceeds the 8 MB per-file / 16 MB total limit.');
    }
    if (!validateFilename(name) || name.toLowerCase() === 'project.json') { skipped.push(name); continue; }
    const ext = name.split('.').pop()?.toLowerCase();
    if (['png','jpg','jpeg','pdf','eps'].includes(ext || '')) {
      let binary = ''; for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
      const mime = ext === 'pdf' ? 'application/pdf' : ext === 'eps' ? 'application/postscript' : ext === 'png' ? 'image/png' : 'image/jpeg';
      files[name] = 'data:' + mime + ';base64,' + btoa(binary);
    } else files[name] = new TextDecoder('utf-8', { fatal: true }).decode(data);
  }
  if (!Object.keys(files).some(name => name.endsWith('.tex'))) throw new Error('The template must contain a UTF-8 .tex source file.');
  return { files, skipped };
}
