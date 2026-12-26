import { NextRequest, NextResponse } from 'next/server';
import { readRequestJSON, acquireJob } from '@/lib/request-limits';
import { missingStyles, lookupPackages, installPackages } from '@/lib/package-manager';
import { logAuditEvent } from '@/lib/audit-logger';
import { publicErrorMessage } from '@/lib/security';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  // Serialize package changes with compilation as both touch the distribution.
  const release=acquireJob('compile',1);
  if (!release) return NextResponse.json({error:'Another compiler or package operation is running. Try again when it finishes.'},{status:429});
  let streaming=false;
  const errorText=(error:unknown)=>publicErrorMessage(error instanceof Error?error.message.split('\n')[0]:error,'Package operation failed.');
  try {
    const body=await readRequestJSON(request,16*1024);
    if(body.action==='check')return NextResponse.json({missing:await missingStyles(body.engine,body.files),ok:true});
    if (body.action==='lookup') return NextResponse.json(await lookupPackages(body.engine,body.files,body.refresh===true,request.signal));
    if (body.action==='install' && body.approved===true) {
      if(body.stream===true){
        const encoder=new TextEncoder();
        let closed=false;
        const stream=new ReadableStream({
          cancel(){closed=true;},
          async start(controller){
            const send=(value:unknown)=>{
              if(!closed)controller.enqueue(encoder.encode(JSON.stringify(value)+'\n'));
            };
            try{
              send({progress:{message:'Contacting the package manager...'}});
              const result=await installPackages(body.token,body.packages,progress=>send({progress}));
              logAuditEvent({action:'package_install',project:'system',success:true,details:result});
              send({result});
            }catch(error){send({error:errorText(error)});}
            finally{
              // A disconnected client must not unlock the compiler during a write.
              release();
              if(!closed)controller.close();
            }
          }
        });
        streaming=true;
        return new Response(stream,{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'}});
      }
      const result=await installPackages(body.token,body.packages);
      logAuditEvent({action:'package_install',project:'system',success:true,details:result});
      return NextResponse.json(result);
    }
    throw new Error('Choose package lookup or explicitly approve installation.');
  } catch(error) { return NextResponse.json({error:errorText(error)},{status:400}); }
  finally { if(!streaming)release(); }
}
