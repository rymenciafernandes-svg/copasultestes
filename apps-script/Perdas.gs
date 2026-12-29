// Arquivo adicional no projeto de Validades.
function prepararPerdas_(){
  const props=PropertiesService.getScriptProperties();
  if(!props.getProperty('PERDAS_TOKEN'))props.setProperty('PERDAS_TOKEN',Utilities.getUuid()+Utilities.getUuid());
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss.getSheetByName('PERDAS_ESTOQUE'))ss.insertSheet('PERDAS_ESTOQUE').appendRow(['ID','Produto','Quantidade','Unidade','Data','Lote','Motivo','Observações','Registrado por','Resolvido em','Resolvido por']);
}

function perdasDados_(dados){
  const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PERDAS_ESTOQUE');
  if(!sh)throw Error('Execute prepararPerdas_ primeiro.');
  const campos=['id','produto','qtd','un','dia','lote','motivo','obs','responsavel','resolvido','por'];
  const rows=sh.getDataRange().getValues().slice(1).map(row=>Object.fromEntries(campos.map((k,i)=>[k,row[i]])));
  if(!dados)return rows;
  const texto=v=>String(v||'').trim().slice(0,500).replace(/^([=+@-])/,"'$1");
  const autor=texto(dados.autor);
  for(const item of dados.rows){
    const idx=rows.findIndex(r=>r.id===item.id);
    if(dados.acao==='resolver'){
      if(idx<0)throw Error('Registro ausente');
      if(!rows[idx].resolvido){
        const data=new Date().toISOString();
        sh.getRange(idx+2,10,1,2).setNumberFormat('@').setValues([[data,autor]]);
        Object.assign(rows[idx],{resolvido:data,por:autor});
      }
    }else if(idx<0){
      if(!texto(item.produto)||!(Number(item.qtd)>0)||!isFinite(Number(item.qtd))||!/^\d{4}-\d\d-\d\d$/.test(item.dia))throw Error('Perda inválida');
      const vals=[item.id,texto(item.produto),String(Number(item.qtd)),texto(item.un),item.dia,texto(item.lote),texto(item.motivo),texto(item.obs),autor,'',''];
      sh.getRange(rows.length+2,1,1,11).setNumberFormat('@').setValues([vals]);
      rows.push(Object.fromEntries(campos.map((k,i)=>[k,vals[i]])));
    }
  }
  return rows;
}

function atenderPerdas_(dados){
  const token=PropertiesService.getScriptProperties().getProperty('PERDAS_TOKEN');
  if(!token||token!==dados.token)throw Error('Acesso negado');
  const lock=LockService.getScriptLock();
  lock.waitLock(15000);
  try{
    const perdas=perdasDados_(dados);
    SpreadsheetApp.flush();
    return ContentService.createTextOutput(JSON.stringify({perdas})).setMimeType(ContentService.MimeType.JSON);
  }finally{lock.releaseLock()}
}

function dispararRelatorioValidadesEmail(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  const sheet=ss.getSheetByName('VALIDADES');
  if(!sheet)return {sucesso:false,mensagem:'Aba VALIDADES ausente.'};
  const hoje=new Date();hoje.setHours(0,0,0,0);
  const antigas=[], proximas=[];
  for(const r of sheet.getDataRange().getDisplayValues().slice(1)){
    const p=r[4].split('/');
    if(!r[2]||p.length!==3)continue;
    const dias=Math.round((new Date(+p[2],p[1]-1,+p[0])-hoje)/86400000);
    if(dias<=DIAS_ALERTA)(dias<0?antigas:proximas).push([r[1],r[2],r[5]||1,r[4]+(dias<0?' (vencido há '+(-dias)+' dias)':dias===0?' (hoje)':' (em '+dias+' dias)')]);
  }
  const perdas=ss.getSheetByName('PERDAS_ESTOQUE')?perdasDados_().filter(r=>!r.resolvido).map(r=>[String(r.dia).split('-').reverse().join('/'),r.produto,r.qtd+' '+r.un,r.lote||'—',r.motivo]):[];
  if(!antigas.length&&!proximas.length&&!perdas.length)return {sucesso:true,mensagem:'Sem alertas pendentes.'};
  const esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  function tabela(titulo,cor,cols,linhas){
    if(!linhas.length)return '';
    return '<h3 style="color:'+cor+'">'+titulo+' ('+linhas.length+')</h3><table style="width:100%;border-collapse:collapse">'+[cols,...linhas].map((row,i)=>'<tr style="background:'+(i?'white':'#edf2f7')+'">'+row.map(v=>'<td style="border:1px solid #ddd;padding:8px">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</table>';
  }
  const cols=['ID','Produto','Qtd.','Vencimento'];
  const html='<div style="font:14px Arial;color:#243248"><h2>Relatório de estoque</h2>'+tabela('Produtos vencidos','#b91c1c',cols,antigas)+tabela('Próximos do vencimento','#995300',cols,proximas)+tabela('Produtos deteriorados pendentes','#6337ab',['Data','Produto','Qtd.','Lote','Motivo'],perdas)+'</div>';
  try{
    MailApp.sendEmail({to:EMAILS_ALERTA.join(','),subject:'Estoque | Validades e produtos deteriorados',htmlBody:html,body:'Consulte o relatório de estoque em HTML.'});
    return {sucesso:true,mensagem:'Relatório enviado.'};
  }catch(e){return {sucesso:false,mensagem:String(e)}}
}
