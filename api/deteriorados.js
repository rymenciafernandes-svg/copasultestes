const {auth,send,configured}=require('./_shared');
const url='https://script.google.com/macros/s/AKfycbx0r0Xn9BP7Nrf0JoCRQQv8cvqVRZZWNIVU2Ub8HAqlyHbhm7GnM1F5xrP2y8ndylPO/exec';
module.exports=async(req,res)=>{
  if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(res,400,{});
  const token=process.env.PERDAS_TOKEN;
  if(!configured()||!token||token.length<32)return send(res,503,{});
  try{
    const u=await auth(req);
    if(!u)return send(res,401,{});
    if(!vmaxPode(u,'deteriorados'))return send(res,403,{error:'Acesso não autorizado.'});
    const {acao,rows=[],usuario}=req.body;
    if(String(usuario)!==String(u.id||u.usuario))return send(res,401,{});
    if(!['sync','resolver','foto'].includes(acao)||!Array.isArray(rows)||rows.length>100||rows.some(r=>!r||!/^[-0-9a-f]{36}$/i.test(r.id)))return send(res,400,{});
    if(acao==='foto'){
      if(rows.length!==1)return send(res,400,{});
      const img=await storage('/object/vmax-perdas/'+rows[0].id+'.jpg');
      if(!img.ok)return send(res,404,{});
      return send(res,200,{foto:'data:image/jpeg;base64,'+Buffer.from(await img.arrayBuffer()).toString('base64')});
    }
    const fotos=rows.filter(r=>r.foto);
    if(fotos.length>1 || (acao!=='sync'&&fotos.length))return send(res,400,{});
    for(const row of fotos){
      if(typeof row.foto!=='string'||!row.foto.startsWith('data:image/jpeg;base64,')||row.foto.length>600000||String(row.obs||'').length>490)return send(res,400,{});
      const jpg=Buffer.from(row.foto.slice(23),'base64');
      if(jpg.length<4||jpg.readUInt16BE(0)!==65496||jpg.readUInt16BE(jpg.length-2)!==65497)return send(res,400,{});
      await privateBucket();
      const result=await storage('/object/vmax-perdas/'+row.id+'.jpg',{method:'POST',headers:{'Content-Type':'image/jpeg','x-upsert':'false'},body:jpg});
      if(!result.ok){
        const err=await result.json();
        if(err.error!=='Duplicate'&&err.code!=='KeyAlreadyExists'&&Number(err.statusCode)!==409)throw Error();
      }
      row.obs='[Foto] '+(row.obs||'');
    }
    const clean=rows.map(r=>({id:r.id,produto:r.produto,qtd:r.qtd,un:r.un,dia:r.dia,lote:r.lote,motivo:r.motivo,obs:r.obs}));
    const resp=await fetch(url,{method:'POST',body:JSON.stringify({action:'pdPrivado',token,acao,rows:clean,autor:u.nome||u.usuario}),signal:AbortSignal.timeout(20000)});
    const data=await resp.json();
    if(!resp.ok||!Array.isArray(data.perdas))throw Error();
    for(const r of data.perdas)if(String(r.obs||'').startsWith('[Foto]')){
      r.temFoto=true;r.obs=r.obs.slice(6).trim();
    }
    return send(res,200,data);
  }catch{send(res,502,{})}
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
async function privateBucket(){
  const info=()=>storage('/bucket/vmax-perdas');
  let r=await info();
  if(!r.ok){
    await storage('/bucket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'vmax-perdas',name:'vmax-perdas',public:false,allowed_mime_types:['image/jpeg'],file_size_limit:500000})});
    r=await info();
  }
  if(!r.ok||(await r.json()).public!==false)throw Error();
}
