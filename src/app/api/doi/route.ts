import type {NextRequest} from 'next/server';
import {readRequestJSON, readRequestText} from '@/lib/request-limits';

function clean(value:unknown){
  return typeof value==='string'?value.slice(0,1000).replace(/<[^>]*>/g,'').replace(/[{}\\~^]/g,' ').replace(/[%&#_$]/g,'\\$&').replace(/\s+/g,' ').trim():'';
}
export async function POST(request:NextRequest){
  const body=await readRequestJSON(request,2048).catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body)) return Response.json({error:'Invalid request'},{status:400});
  const {doi,approved}=body;
  if(approved!==true||typeof doi!=='string'||!/^10\.\d{4,9}\/[-._;()/:a-z0-9]{1,200}$/i.test(doi))return Response.json({error:'Enter a DOI such as 10.1038/nature12373 and approve lookup.'},{status:400});
  try{
    const response=await fetch('https://api.crossref.org/works/'+encodeURIComponent(doi),{signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});
    if(!response.ok)throw Error();
    const work=JSON.parse(await readRequestText(response, 512 * 1024)).message;
    const year=String(work.issued?.['date-parts']?.[0]?.[0]||'').match(/^\d{4}$/)?.[0]||'';
    const authors=(work.author||[]).slice(0,100).map((a:{family:string;given:string;name:string})=>[clean(a.family||a.name),clean(a.given)].filter(Boolean).join(', ')).filter(Boolean).join(' and ');
    const key=((authors.split(',')[0]||'work').replace(/[^a-zA-Z]/g,'').slice(0,22)||'work')+year;
    const type=work.type==='journal-article'?'article':work.type==='proceedings-article'?'inproceedings':work.type==='book'?'book':'misc';
    const fields={title:clean(work.title?.[0]),author:authors,year,[type==='article'?'journal':'booktitle']:clean(work['container-title']?.[0]),volume:clean(work.volume),number:clean(work.issue),pages:clean(work.page),publisher:clean(work.publisher),doi};
    if(!fields.title)throw Error();
    const bib='@'+type+'{'+key+',\n'+Object.entries(fields).filter(([,v])=>v).map(([k,v])=>'  '+k+' = {'+v+'}').join(',\n')+'\n}';
    return Response.json({ok:true,bib});
  }catch{return Response.json({error:'Crossref could not return this record. Check the DOI or enter BibTeX manually.'},{status:502});}
}
