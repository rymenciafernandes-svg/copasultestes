const {auth,send,configured}=require('./_shared');
const url='https://script.google.com/macros/s/AKfycbx0r0Xn9BP7Nrf0JoCRQQv8cvqVRZZWNIVU2Ub8HAqlyHbhm7GnM1F5xrP2y8ndylPO/exec';
module.exports=async(req,res)=>{
  if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(res,400,{});
  const token=process.env.PERDAS_TOKEN;
  if(!configured()||!token||token.length<32)return send(res,503,{});
  try{
    const u=await auth(req);
    if(!u)return send(res,401,{});
    if(!/gerente|administrador/i.test(u.funcao)&&u.usuario!=='admin'&&!/(^|,)(validade|admin)(,|$)/.test(String(u.permissoes).replace(/\s/g,'')))return send(res,403,{});
    const {acao,rows=[],usuario}=req.body;
    if(String(usuario)!==String(u.id||u.usuario))return send(res,401,{});
    if(!['sync','resolver'].includes(acao)||!Array.isArray(rows)||rows.length>100||rows.some(r=>!r||!/^[-0-9a-f]{36}$/i.test(r.id)))return send(res,400,{});
    const clean=rows.map(r=>({id:r.id,produto:r.produto,qtd:r.qtd,un:r.un,dia:r.dia,lote:r.lote,motivo:r.motivo,obs:r.obs}));
    const resp=await fetch(url,{method:'POST',body:JSON.stringify({action:'pdPrivado',token,acao,rows:clean,autor:u.nome||u.usuario}),signal:AbortSignal.timeout(20000)});
    const data=await resp.json();
    if(!resp.ok||!Array.isArray(data.perdas))throw Error();
    send(res,200,data);
  }catch{send(res,502,{})}
};
