/* ============================================================
   EC-CORE · núcleo compartilhado do ErgoCampo
   ------------------------------------------------------------
   Uma única fonte de verdade no aparelho:
     ec_projeto_v1  → projeto (empresa avaliada) → setores → GHEs
                      cada GHE guarda a varredura E os resultados
                      das avaliações (iluminância, conforto, NIOSH,
                      Corlett), permitindo o relatório consolidado.
     ec_brand       → marca do profissional (sai nos PDFs)
     ec_ctx         → GHE ativo (contexto passado entre as telas)
   Migração automática: se existir o antigo 'voaseg_v1' (varredura
   isolada), ele é importado na primeira carga e preservado.
   ============================================================ */
(function(){
  const K_PROJ='ec_projeto_v1', K_BRAND='ec_brand', K_CTX='ec_ctx', K_LEGADO='voaseg_v1';

  function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function hoje(){ const d=new Date(); return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear(); }

  /* ---------- projeto ---------- */
  let _proj=null;
  function novoProjeto(){ return {empresa:'',resp:'',dataRef:'',setores:[]}; }
  function migrarLegado(p){
    try{
      const leg=JSON.parse(localStorage.getItem(K_LEGADO)||'null');
      if(leg && Array.isArray(leg.setores) && leg.setores.length){
        leg.setores.forEach(s=>{
          (s.ghes||[]).forEach(g=>{ if(!g.resultados) g.resultados={}; });
          p.setores.push(s);
        });
        p._migrado=true;
      }
    }catch(e){}
    return p;
  }
  function proj(){
    if(_proj) return _proj;
    try{ _proj=JSON.parse(localStorage.getItem(K_PROJ)||'null'); }catch(e){ _proj=null; }
    if(!_proj){ _proj=migrarLegado(novoProjeto()); salvar(); }
    if(!Array.isArray(_proj.setores)) _proj.setores=[];
    return _proj;
  }
  function salvar(){
    try{ localStorage.setItem(K_PROJ,JSON.stringify(_proj)); return true; }
    catch(e){ alert('Não foi possível salvar (armazenamento cheio). Exporte um backup no painel e libere espaço.'); return false; }
  }

  /* ---------- setores e GHEs ---------- */
  function novoSetor(nome){ const s={id:uid(),nome:nome,ghes:[]}; proj().setores.push(s); salvar(); return s; }
  function novoGhe(setorId,nome){
    const s=proj().setores.find(x=>x.id===setorId); if(!s) return null;
    const g={id:uid(),nome:nome,setor_func:'',efetivo:'',obsGeral:'',resp:{},resultados:{}};
    s.ghes.push(g); salvar(); return g;
  }
  function findGhe(gheId){
    for(const s of proj().setores){
      const g=(s.ghes||[]).find(x=>x.id===gheId);
      if(g){ if(!g.resultados) g.resultados={}; return {setor:s,ghe:g}; }
    }
    return null;
  }

  /* ---------- contexto ativo (GHE em avaliação) ---------- */
  function ctxId(){
    const u=new URLSearchParams(location.search).get('ghe');
    if(u){ try{localStorage.setItem(K_CTX,u);}catch(e){} return u; }
    try{ return localStorage.getItem(K_CTX)||null; }catch(e){ return null; }
  }
  function setCtx(id){ try{ id?localStorage.setItem(K_CTX,id):localStorage.removeItem(K_CTX);}catch(e){} }
  function ctx(){ const id=ctxId(); return id?findGhe(id):null; }

  /* ---------- resultados das avaliações ---------- */
  // Tipos que aceitam VÁRIOS registros por GHE (várias tarefas, vários ambientes)
  const MULTI=['niosh','iluminancia'];
  function arr(res,tipo){ // normaliza: registro antigo (objeto único) vira lista de 1
    const v=(res||{})[tipo];
    if(v==null) return [];
    return Array.isArray(v)?v:[v];
  }
  function salvarResultado(gheId,tipo,dados){
    const f=findGhe(gheId); if(!f) return false;
    dados.quando=hoje();
    if(MULTI.includes(tipo)){
      const lista=arr(f.ghe.resultados,tipo); lista.push(dados);
      f.ghe.resultados[tipo]=lista;
    }
    else f.ghe.resultados[tipo]=dados;
    return salvar();
  }
  function removerResultado(gheId,tipo,idx){
    const f=findGhe(gheId); if(!f) return false;
    if(MULTI.includes(tipo)){ const l=arr(f.ghe.resultados,tipo); l.splice(idx,1); f.ghe.resultados[tipo]=l; }
    else delete f.ghe.resultados[tipo];
    return salvar();
  }

  /* ---------- gatilhos a partir da varredura ----------
     Lê as respostas da ficha (ghe.resp):
       Eixo 3 · item 2 (MEDIR iluminância)  → app.html
       Eixo 3 · itens 3 e 4 (ruído / temperatura) → conforto.html
       Eixo 5 · família 0 (levantar/transportar, F/D/Fo) → niosh.html
       Eixo 5 · qualquer família marcada → corlett.html (mapa de dor)
       Demais famílias → métodos externos (OCRA, REBA/OWAS, ROSA…)   */
  function gatilhos(ghe){
    const r=ghe.resp||{}, res=ghe.resultados||{};
    const pi=k=>{const s=r[k];return !!(s&&s.v==='PI');};
    const fam=k=>{const s=r[k];return !!(s&&(s.F||s.D||s.Fo));};
    const qualquerFam=[0,1,2,3,4,5].some(i=>fam('T5_'+i));
    const G=[
      {id:'iluminancia',nome:'Iluminância (NHO 11)',href:'app.html',ativo:pi('3_2'),feito:arr(res,'iluminancia').length>0},
      {id:'conforto',nome:'Conforto — calor e ruído (NR-17)',href:'conforto.html',ativo:pi('3_3')||pi('3_4'),feito:!!res.conforto},
      {id:'niosh',nome:'NIOSH — levantamento de carga',href:'niosh.html',ativo:fam('T5_0'),feito:arr(res,'niosh').length>0},
      {id:'corlett',nome:'Corlett — mapa de desconforto',href:'corlett.html',ativo:qualquerFam,feito:!!res.corlett},
    ];
    const EXT=[['T5_1','Empurrar/puxar → Liberty Mutual / KIM-PP'],['T5_2','Repetitivos MMSS → OCRA Checklist'],
               ['T5_3','Posturas mantidas → REBA / RULA'],['T5_4','Postura variável → OWAS + REBA'],['T5_5','Posto informatizado → ROSA']];
    const externos=EXT.filter(([k])=>fam(k)).map(([,txt])=>txt);
    return {lista:G, externos:externos,
      pendentes:G.filter(x=>x.ativo&&!x.feito).length,
      concluidos:G.filter(x=>x.ativo&&x.feito).length};
  }

  /* ---------- veredito global do GHE ---------- */
  function veredito(ghe){
    const vr=ghe.varreduraResumo, res=ghe.resultados||{};
    const naoConf=[];
    if(vr&&vr.pi>0) naoConf.push('varredura: '+vr.pi+' PI');
    arr(res,'iluminancia').forEach(r=>{ if(/NÃO/i.test(r.veredito||'')) naoConf.push('iluminância'+(r.ambiente?' ('+r.ambiente+')':'')); });
    if(res.conforto&&/NÃO/i.test(res.conforto.global||'')) naoConf.push('conforto');
    arr(res,'niosh').forEach(n=>{ if(n.il!=null&&n.il>1) naoConf.push('NIOSH IL '+(n.il===Infinity?'∞':n.il.toFixed(2))); });
    const semDados=!vr&&!arr(res,'iluminancia').length&&!res.conforto&&!arr(res,'niosh').length&&!res.corlett;
    return {semDados:semDados, conforme:naoConf.length===0, motivos:naoConf};
  }

  /* ---------- marca do profissional ---------- */
  function brand(){ try{return JSON.parse(localStorage.getItem(K_BRAND)||'{}')}catch(e){return{}} }
  function salvarBrand(b){ try{localStorage.setItem(K_BRAND,JSON.stringify(b));return true;}catch(e){alert('Não foi possível salvar a marca (armazenamento cheio).');return false;} }

  /* ---------- exportar / importar (backup do trabalho) ---------- */
  function exportar(){
    const pacote={ergocampo:1,exportadoEm:new Date().toISOString(),projeto:proj(),brand:brand()};
    const blob=new Blob([JSON.stringify(pacote,null,1)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='ErgoCampo_projeto_'+hoje().replace(/\//g,'-')+'.json';
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  function importar(file,cb){
    const r=new FileReader();
    r.onload=()=>{
      try{
        const p=JSON.parse(r.result);
        if(!p||p.ergocampo!==1||!p.projeto) throw 0;
        _proj=p.projeto; salvar();
        if(p.brand&&Object.keys(p.brand).length) salvarBrand(p.brand);
        cb&&cb(true);
      }catch(e){ alert('Arquivo inválido. Use um backup exportado pelo próprio ErgoCampo.'); cb&&cb(false); }
    };
    r.readAsText(file);
  }

  /* ---------- apoio às telas de avaliação ---------- */
  // Preenche identificação a partir do projeto/GHE ativo e desenha a faixa de contexto.
  function aplicarContexto(map){
    const c=ctx(); if(!c) return null;
    const p=proj(), b=brand();
    const valores={empresa:p.empresa||'',setor:(c.setor.nome+(c.ghe.setor_func?' · '+c.ghe.setor_func:'')),
                   ghe:c.ghe.nome,data:hoje(),resp:p.resp||b.nome||''};
    Object.keys(map||{}).forEach(campo=>{
      const el=document.getElementById(map[campo]);
      if(el&&!el.value) el.value=valores[campo]||'';
    });
    return c;
  }
  function faixaContexto(c,aoSalvarLabel){
    const div=document.createElement('div');
    div.id='ecCtxBar';
    div.innerHTML=
      '<style>#ecCtxBar{position:sticky;top:0;z-index:60;background:#0d1824;color:#fff;display:flex;align-items:center;gap:10px;padding:9px 14px;font:600 12.5px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;border-bottom:2px solid #1f8a54}'+
      '#ecCtxBar .g{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
      '#ecCtxBar .g b{color:#7fd4a6}#ecCtxBar a{color:#c3d1e2;text-decoration:none;font-weight:600;font-size:12px;flex:0 0 auto}'+
      '#ecCtxBar button{flex:0 0 auto;background:#1f8a54;border:none;color:#fff;font:700 12px inherit;padding:7px 12px;border-radius:8px;cursor:pointer;font-family:inherit}</style>'+
      '<a href="index.html?ghe='+esc(c.ghe.id)+'">‹ Painel</a>'+
      '<div class="g">Avaliando: <b>'+esc(c.ghe.nome)+'</b> · '+esc(c.setor.nome)+'</div>'+
      (aoSalvarLabel?'<button onclick="ecSalvarNoGhe()">'+esc(aoSalvarLabel)+'</button>':'');
    document.body.insertBefore(div,document.body.firstChild);
  }
  function toastOk(msg){
    let t=document.getElementById('ecToast');
    if(!t){ t=document.createElement('div'); t.id='ecToast';
      t.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#12202e;color:#fff;padding:11px 18px;border-radius:10px;font:600 13.5px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;z-index:99;box-shadow:0 6px 20px rgba(0,0,0,.35);opacity:0;transition:opacity .2s;border-left:4px solid #1f8a54';
      document.body.appendChild(t); }
    t.textContent=msg; t.style.opacity='1';
    clearTimeout(t._h); t._h=setTimeout(()=>t.style.opacity='0',2600);
  }

  window.EC={uid,esc,hoje,proj,salvar,arr,removerResultado,novoSetor,novoGhe,findGhe,ctx,ctxId,setCtx,
             salvarResultado,gatilhos,veredito,brand,salvarBrand,exportar,importar,
             aplicarContexto,faixaContexto,toastOk};
})();
