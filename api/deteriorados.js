const {auth,send,configured}=require('./_shared');
const bucket='vmax-historico-v1';
const valid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
const root='/object/'+bucket+'/';
const json=(body,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function ensure(){
  const path='/bucket/'+bucket;
  let r=await storage(path);
  if(!r.ok){
    await storage('/bucket',json({id:bucket,name:bucket,public:false,allowed_mime_types:['application/json','image/jpeg'],file_size_limit:600000}));
    r=await storage(path);
  }
  if(!r.ok||(await r.json()).public!==false)throw Error('bucket');
}
async function put(name,body,type){
  const r=await storage(root+name,{method:'POST',headers:{'Content-Type':type,'x-upsert':'false'},body});
  if(!r.ok){
    const e=await r.json();
    if(e.error!=='Duplicate'&&e.code!=='KeyAlreadyExists'&&Number(e.statusCode)!==409)throw Error('upload');
  }
}
async function item(id){
  const r=await storage(root+'registros/'+id+'.json');
  if(!r.ok)throw Error('registro');
  return r.json();
}
module.exports=async(req,res)=>{
  if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(res,400,{});
  if(!configured())return send(res,503,{});
  try{
    const u=await auth(req);
    if(!u||String(req.body.usuario)!==String(u.id||u.usuario))return send(res,401,{});
    if(!vmaxPode(u,'deteriorados'))return send(res,403,{});
    const {acao,id,row,offset=0}=req.body;
    await ensure();
    if(acao==='listar'){
      if(!Number.isSafeInteger(offset)||offset<0)return send(res,400,{});
      const r=await storage('/object/list/'+bucket,json({prefix:'registros/',limit:40,offset,sortBy:{column:'created_at',order:'desc'}}));
      if(!r.ok)throw Error('lista');
      const files=await r.json(),rows=[];
      for(let i=0;i<files.length;i+=8){
        const ids=files.slice(i,i+8).map(x=>x.name.replace(/\.json$/,'')).filter(valid);
        rows.push(...await Promise.all(ids.map(item)));
      }
      return send(res,200,{rows,more:files.length===40});
    }
    if(!valid(id))return send(res,400,{});
    if(acao==='salvar'){
      if(!row||!String(row.produto||'').trim()||!(Number(row.qtd)>0)||!Number.isFinite(Number(row.qtd))||!/^\d{4}-\d\d-\d\d$/.test(row.dia))return send(res,400,{});
      const data={id,responsavel:u.nome||u.usuario,temFoto:!!row.foto};
      for(const k of ['produto','dia','qtd','un','motivo','obs','lote'])data[k]=String(row[k]??'').slice(0,500);
      if(row.foto){
        if(typeof row.foto!=='string'||!row.foto.startsWith('data:image/jpeg;base64,')||row.foto.length>600000)return send(res,400,{});
        const jpg=Buffer.from(row.foto.slice(23),'base64');
        if(jpg.length<4||jpg.readUInt16BE(0)!==65496||jpg.readUInt16BE(jpg.length-2)!==65497)return send(res,400,{});
        await put('fotos/'+id+'.jpg',jpg,'image/jpeg');
      }
      await put('registros/'+id+'.json',JSON.stringify(data),'application/json');
      return send(res,200,{row:await item(id)});
    }
    if(acao==='foto'){
      if(!(await item(id)).temFoto)return send(res,404,{});
      const r=await storage(root+'fotos/'+id+'.jpg');
      if(!r.ok)return send(res,404,{});
      return send(res,200,{foto:'data:image/jpeg;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64')});
    }
    if(acao==='excluir'){
      const r=await storage('/object/'+bucket,json({prefixes:['registros/'+id+'.json','fotos/'+id+'.jpg']},'DELETE'));
      if(!r.ok)throw Error('excluir');
      return send(res,200,{ok:true});
    }
    return send(res,400,{});
  }catch(e){console.error('Vmax perdas',e.message);return send(res,502,{})}
};
function vmaxPerms(value){
  const p=String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!p.includes('modulos_v2')){
    p.push('uniformes');
    if(p.includes('gestao'))p.push('ordens-compra');
    if(p.includes('validade'))p.push('deteriorados');
    if(p.includes('relatorio'))p.push('historico');
  }
  return [...new Set(p)];
}
function vmaxPode(u,key){
  if(!u)return false;
  const p=vmaxPerms(u.permissoes);
  return /gerente|administrador/i.test(u.funcao||'')||String(u.usuario).toLowerCase()==='admin'||p.includes('admin')||p.includes(key);
}

function storage(path,options={}){
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  return fetch(new URL('/storage/v1'+path,process.env.SUPABASE_URL),{...options,headers:{apikey:key,Authorization:'Bearer '+key,...options.headers}});
}
