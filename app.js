
"use strict";
const STATE_VERSION=2;
const state={
 version:STATE_VERSION,
 raw:[],headers:[],mapping:{},analytic:[],excluded:[],insights:[],
 rules:{consent:true,age:true,core:false,duplicates:false},
 categories:{}
};
const FIELDS={
 timestamp:{label:"Carimbo de data/hora",needles:["carimbo de data","timestamp"]},
 email:{label:"E-mail",needles:["e-mail","email"]},
 consent:{label:"Consentimento",needles:["consinto em participar","aceito participar","campo de aceite"]},
 gender:{label:"Gênero",needles:["qual e o seu genero","qual é o seu gênero"]},
 age:{label:"Faixa etária",needles:["faixa etaria","faixa etária"]},
 education:{label:"Escolaridade",needles:["nivel de escolaridade","nível de escolaridade"]},
 region:{label:"Região",needles:["regioes geograficas","região geográfica","regiao geografica"]},
 frequency:{label:"Frequência de interação",needles:["com que frequencia voce interage","frequencia de interacao"]},
 clarity:{label:"Clareza",needles:["quao clara","clareza da comunicacao","comunicacao visual e textual"]},
 trust:{label:"Confiança",needles:["o quanto voce confia","confianca nas informacoes","veracidade e precisao"]},
 influence:{label:"Influência no autocuidado",needles:["influenciou positivamente","influencia na atitude","tomada de decisao"]},
 format:{label:"Formato mais eficaz",needles:["qual formato de conteudo","eficacia dos formatos"]},
 suggestion:{label:"Sugestão de tema",needles:["qual tema de saude reprodutiva","sugestao de temas"]}
};
const ANALYSIS_FIELDS=["gender","age","education","region","frequency","clarity","trust","influence","format"];
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const fmt=(v,d=2)=>Number.isFinite(v)?v.toFixed(d).replace(".",","):"—";
const pct=(n,t)=>t?`${(100*n/t).toFixed(1).replace(".",",")}%`:"0,0%";
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function download(name,content,type="text/plain;charset=utf-8"){const b=new Blob([content],{type});const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function csvEscape(v){let s=String(v??"");if(/^[\s\uFEFF]*[=+@-]/.test(s))s="\u0027"+s;return /[";\r\n,]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}
function parseWithDelimiter(text,delimiter){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){
   const c=text[i],n=text[i+1];
   if(c==='"'&&quoted&&n==='"'){field+='"';i++}
   else if(c==='"'){quoted=!quoted}
   else if(c===delimiter&&!quoted){row.push(field);field=""}
   else if((c==="\n"||c==="\r")&&!quoted){
     if(c==="\r"&&n==="\n")i++;
     row.push(field);field="";
     if(row.some(x=>String(x).trim()!==""))rows.push(row);
     row=[];
   } else field+=c;
 }
 if(quoted)throw Error("CSV com aspas não fechadas.");
 row.push(field);
 if(row.some(x=>String(x).trim()!==""))rows.push(row);
 return rows;
}
function parseCSV(text){
 text=String(text||"").replace(/^\uFEFF/,"");
 const candidates=[",",";","\t"];
 let best=[];let bestScore=-Infinity;
 for(const d of candidates){
   const rows=parseWithDelimiter(text,d);
   if(!rows.length)continue;
   const widths=rows.slice(0,Math.min(rows.length,30)).map(r=>r.length);
   const mode=widths.reduce((a,w)=>(a[w]=(a[w]||0)+1,a),{});
   const modalWidth=Number(Object.entries(mode).sort((a,b)=>b[1]-a[1])[0]?.[0]||0);
   const consistent=widths.filter(w=>w===modalWidth).length;
   const score=(modalWidth>1?1000:0)+modalWidth*10+consistent-widths.length;
   if(score>bestScore){bestScore=score;best=rows;}
 }
 return best;
}
function rowsToObjects(rows){const headers=(rows[0]||[]).map(x=>String(x).trim());if(!headers.length||headers.some(h=>!h)||new Set(headers.map(norm)).size!==headers.length)throw Error("Cabeçalhos vazios ou duplicados.");if(rows.slice(1).some(r=>r.length!==headers.length))throw Error("CSV com linhas de comprimento diferente do cabeçalho. Confira separadores e aspas.");return{headers,data:rows.slice(1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])))}}
function detectMapping(){const m={};for(const[k,meta]of Object.entries(FIELDS)){const hit=state.headers.find(h=>meta.needles.some(n=>norm(h).includes(norm(n))));if(hit)m[k]=hit}state.mapping=m}
function consentOK(v){const s=norm(v);if(!s||/\b(?:nao|recuso|discordo|rejeito)\b/.test(s))return false;return /^(?:sim\b|(?:li e compreendi[^.]*\b)?(?:consinto|aceito)\b)/.test(s);}
function ageOK(v){const s=norm(v);return /^(?:18\s*(?:a|-|–)\s*24|25\s*(?:a|-|–)\s*34|35\s*(?:a|-|–)\s*44|45\s*(?:a|-|–)\s*54)(?:\s*anos)?$/.test(s)||/^55\s*(?:anos\s*)?(?:ou mais|\+|e mais)$/.test(s);}
function scale(v){const s=String(v??"").trim();const m=s.match(/^([1-5])(?:\s*[-–—:]\s*[^\d].*)?$/);return m?Number(m[1]):NaN;}
function frequencyScore(v){const s=norm(v);if(s.includes("diaria"))return 4;if(s.includes("semanal"))return 3;if(s.includes("mensal"))return 2;if(s.includes("raramente")||s.includes("nunca"))return 1;return NaN}
function mapValue(row,key){const h=state.mapping[key];return h?String(row[h]??"").trim():""}
function processData(){
 const excluded=[];const analytic=[];const seen=new Set();
 state.raw.forEach((r,i)=>{
   const reasons=[];
   if(state.rules.consent&&(!state.mapping.consent||!consentOK(mapValue(r,"consent"))))reasons.push(state.mapping.consent?"sem consentimento confirmado":"coluna de consentimento não mapeada");
   if(state.rules.age&&(!state.mapping.age||!ageOK(mapValue(r,"age"))))reasons.push(state.mapping.age?"faixa etária inválida/ausente":"coluna de idade não mapeada");
   if(state.rules.core&&(!Number.isFinite(scale(mapValue(r,"clarity")))||!Number.isFinite(scale(mapValue(r,"trust")))))reasons.push("clareza/confiança ausentes");
   if(state.rules.duplicates&&state.mapping.timestamp){const t=mapValue(r,"timestamp");if(t&&seen.has(t))reasons.push("possível duplicidade");seen.add(t)}
   const obj={...r,_id:`P${String(i+1).padStart(3,"0")}`};
   reasons.length?excluded.push({...obj,_reason:reasons.join("; ")}):analytic.push(obj)
 });
 state.analytic=analytic;state.excluded=excluded;invalidateReport();renderAll();save();
}
function stats(vals){const x=vals.filter(Number.isFinite).sort((a,b)=>a-b);if(!x.length)return null;const n=x.length,mean=x.reduce((a,b)=>a+b,0)/n,median=n%2?x[(n-1)/2]:(x[n/2-1]+x[n/2])/2,variance=n>1?x.reduce((s,v)=>s+(v-mean)**2,0)/(n-1):NaN;const q=p=>{const pos=(n-1)*p,lo=Math.floor(pos),hi=Math.ceil(pos);return x[lo]+(x[hi]-x[lo])*(pos-lo)};return{n,mean,median,sd:Math.sqrt(variance),min:x[0],max:x[n-1],q1:q(.25),q3:q(.75)}}
function countBy(key,data=state.analytic){const c=Object.create(null);for(const r of data){const v=mapValue(r,key)||"Não informado";c[v]=(c[v]||0)+1}return c}
function rank(vals){const p=vals.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v),r=Array(vals.length);for(let i=0;i<p.length;){let j=i;while(j+1<p.length&&p[j+1].v===p[i].v)j++;const avg=(i+j+2)/2;for(let k=i;k<=j;k++)r[p[k].i]=avg;i=j+1}return r}
function pearson(a,b){const n=a.length;if(n<3)return NaN;const ma=a.reduce((s,v)=>s+v,0)/n,mb=b.reduce((s,v)=>s+v,0)/n,num=a.reduce((s,v,i)=>s+(v-ma)*(b[i]-mb),0),da=Math.sqrt(a.reduce((s,v)=>s+(v-ma)**2,0)),db=Math.sqrt(b.reduce((s,v)=>s+(v-mb)**2,0));return da&&db?num/(da*db):NaN}
function spearman(x,y){const p=x.map((v,i)=>[v,y[i]]).filter(z=>Number.isFinite(z[0])&&Number.isFinite(z[1]));return{n:p.length,rho:p.length>=3?pearson(rank(p.map(z=>z[0])),rank(p.map(z=>z[1]))):NaN}}
function rhoText(r){if(!Number.isFinite(r))return"Dados insuficientes";const a=Math.abs(r),m=a<.2?"muito fraca":a<.4?"fraca":a<.6?"moderada":a<.8?"forte":"muito forte";return`${m} e ${r>=0?"positiva":"negativa"}`}
function metric(label,num,sub=""){return`<div class="metric"><div class="num">${num}</div><div class="lab">${esc(label)}</div>${sub?`<div class="sub">${esc(sub)}</div>`:""}</div>`}
function tableFromCounts(title,counts){const total=Object.values(counts).reduce((a,b)=>a+b,0);return`<h3>${esc(title)}</h3><div class="table-scroll"><table><thead><tr><th>Categoria</th><th>n</th><th>%</th></tr></thead><tbody>${Object.entries(counts).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v}</td><td>${pct(v,total)}</td></tr>`).join("")||'<tr><td colspan="3">Sem dados</td></tr>'}</tbody></table></div>`}
function chart(title,counts){const total=Object.values(counts).reduce((a,b)=>a+b,0),max=Math.max(1,...Object.values(counts));return`<div class="chart-card"><h3>${esc(title)}</h3>${Object.entries(counts).map(([k,v])=>`<div class="bar-row"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${100*v/max}%"></div></div><strong>${v} (${pct(v,total)})</strong></div>`).join("")||"<p>Sem dados</p>"}</div>`}
function reportChart(figureNumber,title,counts){
 const total=Object.values(counts).reduce((a,b)=>a+b,0),max=Math.max(1,...Object.values(counts));
 return `<figure class="report-figure"><figcaption><strong>Figura ${figureNumber}.</strong> ${esc(title)}</figcaption><div class="report-chart">${Object.entries(counts).map(([k,v])=>`<div class="report-bar-row"><span>${esc(k)}</span><div class="report-bar-track"><div class="report-bar-fill" style="width:${100*v/max}%"></div></div><strong>${v} (${pct(v,total)})</strong></div>`).join("")||"<p>Sem dados</p>"}</div></figure>`;
}
function reportInsightsChart(figureNumber){
 const values={Curtidas:0,Comentários:0,Compartilhamentos:0,Salvamentos:0};
 state.insights.forEach(r=>{values.Curtidas+=r.curtidas;values.Comentários+=r.comentarios;values.Compartilhamentos+=r.compartilhamentos;values.Salvamentos+=r.salvamentos});
 return reportChart(figureNumber,"Interações acumuladas das publicações no Instagram",values);
}
function renderMapping(){
 const opts=['<option value="">— não reconhecida —</option>',...state.headers.map(h=>`<option value="${esc(h)}">${esc(h)}</option>`)].join("");
 $("mappingGrid").innerHTML=Object.entries(FIELDS).map(([k,m])=>`<div class="mapping-item"><label>${esc(m.label)}</label><select data-map="${k}">${opts}</select></div>`).join("");
 document.querySelectorAll("[data-map]").forEach(sel=>{sel.value=state.mapping[sel.dataset.map]||"";sel.onchange=()=>{state.mapping[sel.dataset.map]=sel.value;processData()}});
}
function renderDashboard(){
 const cs=stats(state.analytic.map(r=>scale(mapValue(r,"clarity")))),ts=stats(state.analytic.map(r=>scale(mapValue(r,"trust"))));
 $("dashboardCards").innerHTML=[metric("Registros brutos",state.raw.length),metric("Participantes incluídos",state.analytic.length),metric("Excluídos",state.excluded.length),metric("Publicações do Instagram",state.insights.length),metric("Clareza média",fmt(cs?.mean)),metric("Confiança média",fmt(ts?.mean))].join("");
 const steps=[["Questionário importado",state.raw.length>0],["Mapeamento conferido",["consent","gender","age","clarity","trust"].every(k=>state.mapping[k])],["Banco analítico criado",state.analytic.length>0],["Insights importados",state.insights.length>0],["Relatório disponível",reportReady]];
 $("workflowStatus").innerHTML=steps.map(([t,d])=>`<div class="check-item ${d?"done":""}"><span>${d?"✓":"○"}</span>${t}</div>`).join("");
}
function renderQuality(){
 $("qualityCards").innerHTML=[metric("Linhas importadas",state.raw.length),metric("Incluídas",state.analytic.length),metric("Excluídas",state.excluded.length),metric("Taxa de inclusão",state.raw.length?pct(state.analytic.length,state.raw.length):"—")].join("");
 const logs=[`[${new Date().toLocaleString("pt-BR")}] Banco reprocessado.`,`Regras: consentimento=${state.rules.consent}; idade=${state.rules.age}; núcleo=${state.rules.core}; duplicidades=${state.rules.duplicates}.`,`Incluídos: ${state.analytic.length}. Excluídos: ${state.excluded.length}.`];
 const reasonCounts=Object.create(null);state.excluded.forEach(r=>{for(const reason of r._reason.split("; ")){reasonCounts[reason]=(reasonCounts[reason]||0)+1}});
 Object.entries(reasonCounts).forEach(([r,n])=>logs.push(`Exclusão: ${r} (${n}).`));
 $("processingLog").textContent=logs.join("\n");
 const cols=["_id","gender","age","education","region","frequency","clarity","trust","influence","format"];
 $("analyticPreview").innerHTML=state.analytic.length?`<table><thead><tr>${cols.map(c=>`<th>${esc(FIELDS[c]?.label||c)}</th>`).join("")}</tr></thead><tbody>${state.analytic.slice(0,50).map(r=>`<tr>${cols.map(c=>`<td>${esc(c==="_id"?r._id:mapValue(r,c))}</td>`).join("")}</tr>`).join("")}</tbody></table><p class="muted">Prévia limitada aos primeiros 50 registros.</p>`:"<p>Sem banco analítico.</p>";
}
function renderQuestionnaire(){
 const cs=stats(state.analytic.map(r=>scale(mapValue(r,"clarity")))),ts=stats(state.analytic.map(r=>scale(mapValue(r,"trust"))));
 const influence=countBy("influence"),positive=Object.entries(influence).filter(([k])=>norm(k).startsWith("sim")).reduce((s,[,v])=>s+v,0);
 $("questionnaireMetrics").innerHTML=[metric("Participantes",state.analytic.length),metric("Clareza média",fmt(cs?.mean),cs?`mediana ${fmt(cs.median)}`:""),metric("Confiança média",fmt(ts?.mean),ts?`mediana ${fmt(ts.median)}`:""),metric("Influência positiva",pct(positive,state.analytic.length))].join("");
 const specs=[["Tabela 1. Gênero","gender"],["Tabela 2. Faixa etária","age"],["Tabela 3. Escolaridade","education"],["Tabela 4. Região","region"],["Tabela 5. Frequência de interação","frequency"],["Tabela 6. Clareza","clarity"],["Tabela 7. Confiança","trust"],["Tabela 8. Influência no autocuidado","influence"],["Tabela 9. Formato mais eficaz","format"]];
 $("questionnaireTables").innerHTML=specs.map(([t,k])=>tableFromCounts(t,countBy(k))).join("");
 $("questionnaireCharts").innerHTML=specs.map(([t,k])=>chart(t.replace(/^Tabela \d+\.\s*/,""),countBy(k))).join("");
 $("scaleStats").innerHTML=`<table><thead><tr><th>Escala</th><th>n</th><th>Média</th><th>Mediana</th><th>DP</th><th>Q1</th><th>Q3</th><th>Mín.–Máx.</th></tr></thead><tbody><tr><td>Clareza</td><td>${cs?.n||0}</td><td>${fmt(cs?.mean)}</td><td>${fmt(cs?.median)}</td><td>${fmt(cs?.sd)}</td><td>${fmt(cs?.q1)}</td><td>${fmt(cs?.q3)}</td><td>${cs?`${cs.min}–${cs.max}`:"—"}</td></tr><tr><td>Confiança</td><td>${ts?.n||0}</td><td>${fmt(ts?.mean)}</td><td>${fmt(ts?.median)}</td><td>${fmt(ts?.sd)}</td><td>${fmt(ts?.q1)}</td><td>${fmt(ts?.q3)}</td><td>${ts?`${ts.min}–${ts.max}`:"—"}</td></tr></tbody></table><p class="muted">As escalas de 1 a 5 são ordinais. Média e desvio-padrão são apresentados como descrição complementar.</p>`;
 renderOpen();
}
function renderOpen(){
 const q=norm($("openSearch")?.value||"");const rows=state.analytic.map(r=>({id:r._id,text:mapValue(r,"suggestion"),cat:state.categories[r._id]||""})).filter(x=>x.text&&(!q||norm(x.text).includes(q)||norm(x.cat).includes(q)));
 $("openAnswersTable").innerHTML=rows.length?`<table><thead><tr><th>ID</th><th>Resposta original</th><th>Categoria analítica</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${x.id}</td><td>${esc(x.text)}</td><td><input data-cat="${x.id}" value="${esc(x.cat)}" placeholder="Classificação manual"></td></tr>`).join("")}</tbody></table>`:"<p>Sem respostas abertas.</p>";
 document.querySelectorAll("[data-cat]").forEach(i=>i.onchange=()=>{state.categories[i.dataset.cat]=i.value;save()});
}
function renderCrossControls(){
 const options=ANALYSIS_FIELDS.map(k=>`<option value="${k}">${FIELDS[k].label}</option>`).join("");$("crossRow").innerHTML=options;$("crossCol").innerHTML=options;$("crossRow").value="age";$("crossCol").value="clarity";
}
function crossTab(rowKey,colKey){
 const eligible=rowKey!==colKey&&state.mapping[rowKey]&&state.mapping[colKey]&&state.mapping[rowKey]!==state.mapping[colKey]?state.analytic.filter(r=>mapValue(r,rowKey)&&mapValue(r,colKey)):[];
 const rows=[...new Set(eligible.map(r=>mapValue(r,rowKey)))],cols=[...new Set(eligible.map(r=>mapValue(r,colKey)))];
 const matrix=rows.map(rv=>cols.map(cv=>eligible.filter(r=>mapValue(r,rowKey)===rv&&mapValue(r,colKey)===cv).length));
 const total=matrix.flat().reduce((a,b)=>a+b,0),rowTotals=matrix.map(r=>r.reduce((a,b)=>a+b,0)),colTotals=cols.map((_,j)=>matrix.reduce((s,r)=>s+r[j],0));
 let chi=0,small=0,minExpected=Infinity;for(let i=0;i<rows.length;i++)for(let j=0;j<cols.length;j++){const e=rowTotals[i]*colTotals[j]/total;if(e>0){chi+=(matrix[i][j]-e)**2/e;minExpected=Math.min(minExpected,e);if(e<5)small++}}
 const df=(rows.length-1)*(cols.length-1),k=Math.min(rows.length-1,cols.length-1),v=total&&k>0?Math.sqrt(chi/(total*k)):NaN;
 return{rows,cols,matrix,rowTotals,colTotals,total,chi:df>0&&total>0?chi:NaN,df,v,small,minExpected,excluded:state.analytic.length-total};
}
function renderCross(){
 const r=crossTab($("crossRow").value,$("crossCol").value);
 $("crossResult").innerHTML=r.total?`<div class="table-scroll"><table><thead><tr><th>${FIELDS[$("crossRow").value].label}</th>${r.cols.map(c=>`<th>${esc(c)}</th>`).join("")}<th>Total</th></tr></thead><tbody>${r.rows.map((rv,i)=>`<tr><th>${esc(rv)}</th>${r.matrix[i].map((n,j)=>`<td>${n}<br><small>${pct(n,r.rowTotals[i])} da linha</small></td>`).join("")}<td>${r.rowTotals[i]}</td></tr>`).join("")}<tr><th>Total</th>${r.colTotals.map(n=>`<td>${n}</td>`).join("")}<td>${r.total}</td></tr></tbody></table></div><p><strong>Qui-quadrado exploratório:</strong> χ²=${fmt(r.chi,3)}; gl=${r.df}. <strong>V de Cramér:</strong> ${fmt(r.v,3)}.</p><p class="muted">Pares completos: ${r.total}; registros excluídos por ausência de dados: ${r.excluded}. ${r.df>0?`Esperado mínimo: ${fmt(r.minExpected,2)}; células com esperado &lt; 5: ${r.small}/${r.rows.length*r.cols.length}. ${r.minExpected<1||r.small/(r.rows.length*r.cols.length)>.2?"A aproximação qui-quadrado pode ser inadequada; considere teste exato em software validado.":"Confira independência e demais pressupostos."}`:"Associação indefinida: variável sem variação."} Não foi calculado p-valor.</p>`:"<p>Escolha duas variáveis distintas, mapeadas e com respostas completas.</p>";
}
function renderCorrelations(){
 const clarity=state.analytic.map(r=>scale(mapValue(r,"clarity"))),trust=state.analytic.map(r=>scale(mapValue(r,"trust"))),freq=state.analytic.map(r=>frequencyScore(mapValue(r,"frequency")));
 const a=[["Clareza × Confiança",spearman(clarity,trust)],["Clareza × Frequência",spearman(clarity,freq)],["Confiança × Frequência",spearman(trust,freq)]];
 $("correlationTable").innerHTML=`<table><thead><tr><th>Associação</th><th>n</th><th>ρ de Spearman</th><th>Descrição</th></tr></thead><tbody>${a.map(([l,s])=>`<tr><td>${l}</td><td>${s.n}</td><td>${fmt(s.rho,3)}</td><td>${rhoText(s.rho)}</td></tr>`).join("")}</tbody></table><p class="muted">Resultados exploratórios; não demonstram causalidade.</p>`;
}
function countMetric(v){const s=String(v??"").trim();if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(s))return NaN;const n=Number(s.replace(/\./g,""));return Number.isSafeInteger(n)&&n>=0?n:NaN;}
function normalizeInsightRow(row){
 const get=names=>{const h=Object.keys(row).find(x=>names.some(z=>norm(x)===norm(z)));return h===undefined?"":row[h];};
 const o={data:get(["data"]),tema:get(["tema"]),formato:get(["formato","tipo"]),curtidas:countMetric(get(["curtidas"])),comentarios:countMetric(get(["comentarios"])),compartilhamentos:countMetric(get(["compartilhamentos"])),salvamentos:countMetric(get(["salvamentos","salvos"])),alcance:countMetric(get(["alcance"]))};
 if(!["curtidas","comentarios","compartilhamentos","salvamentos","alcance"].every(k=>Number.isFinite(o[k])))throw Error("Contagens ausentes ou inválidas. Use inteiros não negativos e o modelo de Insights; não use abreviações.");
 o.interacoes=o.curtidas+o.comentarios+o.compartilhamentos+o.salvamentos;
 if(!Number.isSafeInteger(o.interacoes))throw Error("Total de interações fora da faixa numérica.");
 o.taxa=o.alcance>0?100*o.interacoes/o.alcance:NaN;return o;
}
function groupInsights(key){
 const g=Object.create(null);state.insights.forEach(r=>{const k=r[key]||"Não informado";if(!g[k])g[k]={n:0,alcance:0,interacoes:0,salvamentos:0,compartilhamentos:0};const x=g[k];x.n++;x.alcance+=r.alcance;x.interacoes+=r.interacoes;x.salvamentos+=r.salvamentos;x.compartilhamentos+=r.compartilhamentos});return g
}
function insightsGroupTable(g){return Object.keys(g).length?`<table><thead><tr><th>Categoria</th><th>Posts</th><th>Alcance médio</th><th>Interações médias</th><th>Taxa agregada</th></tr></thead><tbody>${Object.entries(g).map(([k,x])=>`<tr><td>${esc(k)}</td><td>${x.n}</td><td>${fmt(x.alcance/x.n)}</td><td>${fmt(x.interacoes/x.n)}</td><td>${x.alcance?fmt(100*x.interacoes/x.alcance)+"%":"—"}</td></tr>`).join("")}</tbody></table>`:"<p>Sem dados.</p>"}
function renderInsights(){
 const t=state.insights.reduce((a,r)=>({posts:a.posts+1,alcance:a.alcance+r.alcance,interacoes:a.interacoes+r.interacoes,salvamentos:a.salvamentos+r.salvamentos,compartilhamentos:a.compartilhamentos+r.compartilhamentos}),{posts:0,alcance:0,interacoes:0,salvamentos:0,compartilhamentos:0});
 $("insightsMetrics").innerHTML=[metric("Publicações",t.posts),metric("Alcance somado",t.alcance),metric("Interações",t.interacoes),metric("Salvamentos",t.salvamentos),metric("Compartilhamentos",t.compartilhamentos)].join("");
 $("insightsTable").innerHTML=state.insights.length?`<table><thead><tr><th>Data</th><th>Tema</th><th>Formato</th><th>Alcance</th><th>Curtidas</th><th>Comentários</th><th>Compart.</th><th>Salv.</th><th>Taxa/alcance</th></tr></thead><tbody>${state.insights.map(r=>`<tr><td>${esc(r.data)}</td><td>${esc(r.tema)}</td><td>${esc(r.formato)}</td><td>${r.alcance}</td><td>${r.curtidas}</td><td>${r.comentarios}</td><td>${r.compartilhamentos}</td><td>${r.salvamentos}</td><td>${Number.isFinite(r.taxa)?fmt(r.taxa)+"%":"—"}</td></tr>`).join("")}</tbody></table>`:"<p>Sem dados.</p>";
 $("formatTable").innerHTML=insightsGroupTable(groupInsights("formato"));$("themeTable").innerHTML=insightsGroupTable(groupInsights("tema"));
 const top=state.insights.filter(r=>Number.isFinite(r.taxa)).sort((a,b)=>b.taxa-a.taxa).slice(0,5);
 $("topPosts").innerHTML=top.length?`<table><thead><tr><th>Posição</th><th>Data</th><th>Tema</th><th>Formato</th><th>Taxa/alcance</th></tr></thead><tbody>${top.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.data)}</td><td>${esc(r.tema)}</td><td>${esc(r.formato)}</td><td>${Number.isFinite(r.taxa)?fmt(r.taxa)+"%":"—"}</td></tr>`).join("")}</tbody></table>`:"<p>Sem dados.</p>";
}
function renderAll(){renderDashboard();renderMapping();renderQuality();renderQuestionnaire();renderCross();renderCorrelations();renderInsights();updateImportStatus()}
function updateImportStatus(){
 $("questionnaireImportStatus").className=`status ${state.raw.length?"ok":"neutral"}`;$("questionnaireImportStatus").textContent=state.raw.length?`${state.raw.length} linhas importadas; ${state.analytic.length} incluídas no banco analítico.`:"Nenhum questionário importado.";
 $("insightsImportStatus").className=`status ${state.insights.length?"ok":"neutral"}`;$("insightsImportStatus").textContent=state.insights.length?`${state.insights.length} publicações importadas.`:"Nenhum arquivo de Insights importado.";
}
function exportTables(){
 const specs=[["Gênero","gender"],["Faixa etária","age"],["Escolaridade","education"],["Região","region"],["Frequência","frequency"],["Clareza","clarity"],["Confiança","trust"],["Influência","influence"],["Formato","format"]],out=["Tabela;Categoria;n;Percentual"];
 specs.forEach(([t,k])=>{const c=countBy(k),total=Object.values(c).reduce((a,b)=>a+b,0);Object.entries(c).forEach(([cat,n])=>out.push([t,cat,n,pct(n,total)].map(csvEscape).join(";")))});
 download("tabelas_questionario_pibic.csv","\uFEFF"+out.join("\n"),"text/csv;charset=utf-8")
}
let reportReady=false;
function invalidateReport(){reportReady=false;$("reportPreview").textContent="Dados alterados. Gere novamente o relatório antes de exportar.";}
function generateReport(){
 if(!state.analytic.length&&!state.insights.length){toast("Sem dados analisáveis para o relatório");return;}
 const n=state.analytic.length,cs=stats(state.analytic.map(r=>scale(mapValue(r,"clarity")))),ts=stats(state.analytic.map(r=>scale(mapValue(r,"trust")))),sp=spearman(state.analytic.map(r=>scale(mapValue(r,"clarity"))),state.analytic.map(r=>scale(mapValue(r,"trust"))));
 const influence=countBy("influence"),pos=Object.entries(influence).filter(([k])=>norm(k).startsWith("sim")).reduce((s,[,v])=>s+v,0);
 const period=esc($("collectionPeriod").value||"[informar]"),iperiod=esc($("insightsPeriod").value||"[informar]"),notes=esc($("methodNotes").value||"Não informado.");
 const tab=(t,k)=>tableFromCounts(t,countBy(k));
 $("reportPreview").innerHTML=`<h1>${esc($("reportTitle").value)}</h1>${state.questionnaireSample||state.insightsSample?"<p><strong>ATENÇÃO: contém dados de demonstração. Não usar como resultados reais.</strong></p>":""}
 <p><strong>Projeto:</strong> Análise do Engajamento e da Percepção da População em Geral sobre uma Página do Instagram como Ferramenta de Promoção e Educação em Saúde Reprodutiva.</p>
 <h2>1. Introdução</h2><p>As mídias sociais constituem ambientes relevantes para a comunicação e educação em saúde. Este relatório apresenta a análise do questionário de percepção aplicado ao público da página @prevencaoeautocuidadouem e das métricas de engajamento disponíveis no Instagram Insights.</p>
 <h2>2. Método</h2><p>Estudo observacional, descritivo e de abordagem mista, com amostra não probabilística por conveniência. A coleta do questionário ocorreu no período de <strong>${period}</strong>. Foram importados ${state.raw.length} registros, dos quais ${n} foram incluídos no banco analítico e ${state.excluded.length} foram excluídos conforme as regras documentadas.</p>
 <p>Foram utilizadas frequências absolutas e relativas, média, mediana, desvio-padrão e intervalo interquartil para descrição das escalas de clareza e confiança. As correlações de Spearman e os cruzamentos categóricos são exploratórios e não permitem inferir causalidade.</p><p><strong>Observações metodológicas:</strong> ${notes}</p>
 <h2>3. Resultados do questionário</h2><p>Foram analisadas <strong>${n}</strong> respostas. A clareza apresentou média ${fmt(cs?.mean)} (DP=${fmt(cs?.sd)}; mediana=${fmt(cs?.median)}; Q1=${fmt(cs?.q1)}; Q3=${fmt(cs?.q3)}). A confiança apresentou média ${fmt(ts?.mean)} (DP=${fmt(ts?.sd)}; mediana=${fmt(ts?.median)}; Q1=${fmt(ts?.q1)}; Q3=${fmt(ts?.q3)}).</p>
 <p>A proporção de participantes que indicou influência positiva do conteúdo foi ${pct(pos,n)}. A correlação exploratória entre clareza e confiança foi ρ=${fmt(sp.rho,3)} (n=${sp.n}), descrita como ${rhoText(sp.rho)}.</p>
 ${tab("Tabela 1. Gênero","gender")}${tab("Tabela 2. Faixa etária","age")}${tab("Tabela 3. Escolaridade","education")}${tab("Tabela 4. Região","region")}${tab("Tabela 5. Frequência de interação","frequency")}${tab("Tabela 6. Clareza","clarity")}${tab("Tabela 7. Confiança","trust")}${tab("Tabela 8. Influência no autocuidado","influence")}${tab("Tabela 9. Formato mais eficaz","format")}
 <h2>3.1 Representação gráfica dos resultados</h2>
 <div class="report-figures-grid">${reportChart(1,"Distribuição dos participantes por faixa etária",countBy("age"))}${reportChart(2,"Frequência de interação com a página",countBy("frequency"))}${reportChart(3,"Avaliação da clareza da comunicação",countBy("clarity"))}${reportChart(4,"Confiança nas informações publicadas",countBy("trust"))}${reportChart(5,"Influência percebida no autocuidado",countBy("influence"))}${reportChart(6,"Formato considerado mais eficaz",countBy("format"))}</div>
 <h2>4. Instagram Insights</h2><p>O período informado para os dados secundários foi <strong>${iperiod}</strong>. Foram analisadas ${state.insights.length} publicações. As métricas absolutas foram preservadas. Taxas por alcance devem ser interpretadas apenas quando alcance e interações forem internamente consistentes.</p>${$("formatTable").innerHTML}${reportInsightsChart(7)}
 <h2>5. Análise qualitativa</h2><p>As sugestões de temas devem ser organizadas em categorias construídas por análise de conteúdo e revisadas pelas pesquisadoras. O aplicativo preserva as respostas originais e permite uma coluna separada de categorização.</p>
 <h2>6. Discussão</h2><p>[Interpretar os resultados à luz da literatura, sem extrapolar o desenho observacional.]</p>
 <h2>7. Limitações</h2><p>Entre as limitações devem ser consideradas a amostragem por conveniência, o caráter voluntário da participação, o possível viés de seguidores da página, as medidas autorreferidas e a impossibilidade de estabelecer causalidade.</p>
 <h2>8. Conclusão</h2><p>[Preencher após revisão conjunta da bolsista, orientadora e coorientadora.]</p>`;
 reportReady=true;renderDashboard();toast("Relatório atualizado")
}
function save(){
 if(loadFailed)return;
 try{
   localStorage.setItem("pibicUltraState",JSON.stringify(state));
   $("saveIndicator").textContent="● Salvo localmente";
 }catch(err){
   console.warn("Não foi possível salvar no armazenamento local:",err);
   $("saveIndicator").textContent="● Dados carregados (sem backup local)";
   toast("Dados exibidos, mas o navegador não conseguiu salvá-los localmente");
 }
}
function validatedBackup(b){
 if(!b||b.version!==STATE_VERSION||!Array.isArray(b.raw)||!Array.isArray(b.headers)||!Array.isArray(b.insights)||!b.mapping||!b.rules||!b.categories)throw Error("Formato inválido");
 if(b.headers.some(h=>typeof h!=="string"||!h.trim())||new Set(b.headers.map(norm)).size!==b.headers.length)throw Error("Cabeçalhos inválidos");
 if(b.raw.some(x=>!x||typeof x!=="object"||Array.isArray(x)))throw Error("Registros inválidos");
 const rules={};for(const k of ["consent","age","core","duplicates"]){if(typeof b.rules[k]!=="boolean")throw Error("Regras inválidas");rules[k]=b.rules[k]}
 const mapping={};for(const k of Object.keys(FIELDS)){if(b.headers.includes(b.mapping[k]))mapping[k]=b.mapping[k]}
 const insights=b.insights.map(x=>{if(!x||!["curtidas","comentarios","compartilhamentos","salvamentos","alcance"].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0))throw Error("Insights inválidos");const interacoes=x.curtidas+x.comentarios+x.compartilhamentos+x.salvamentos;if(!Number.isSafeInteger(interacoes))throw Error("Total inválido");return {...x,interacoes,taxa:x.alcance>0?100*interacoes/x.alcance:NaN}});
 return {raw:b.raw,headers:b.headers,mapping,rules,insights,categories:Object.fromEntries(Object.entries(b.categories).filter(([k,v])=>/^P\d+$/.test(k)&&typeof v==="string")),questionnaireSample:b.questionnaireSample===true,insightsSample:b.insightsSample===true};
}
let loadFailed=false;
function load(){try{const b=JSON.parse(localStorage.getItem("pibicUltraState")||"null");if(b)Object.assign(state,validatedBackup(b))}catch(e){loadFailed=true;console.warn(e);$("saveIndicator").textContent="● Dados locais não reconhecidos; exporte ou revise o armazenamento antes de reiniciar.";toast("Não foi possível restaurar os dados locais. A cópia anterior foi preservada.")}}
function importQuestionnaire(text,name){
 try{
   const rows=parseCSV(text);
   const p=rowsToObjects(rows);
   if(!p.headers.length||!p.data.length)throw new Error("O arquivo não contém cabeçalho e respostas reconhecíveis.");
   state.headers=p.headers;
   state.raw=p.data;
   state.categories={};
   state.questionnaireSample=name==="exemplo_questionario.csv";
   detectMapping();
   processData();
   $("questionnaireImportStatus").className="status ok";
   $("questionnaireImportStatus").innerHTML=`<strong>${esc(name)}</strong>: ${state.raw.length} respostas lidas, ${state.headers.length} colunas e ${state.analytic.length} registros incluídos. Abra <strong>Qualidade dos dados</strong> e <strong>Questionário</strong>.`;
   toast(`${name}: questionário importado`);
 }catch(err){
   console.error(err);
   $("questionnaireImportStatus").className="status error";
   $("questionnaireImportStatus").textContent=`Falha ao ler ${name}: ${err.message}`;
   toast("Não foi possível interpretar o arquivo");
 }
}
function importInsights(text,name){
 try{
   const p=rowsToObjects(parseCSV(text));
   if(!p.headers.length)throw new Error("Cabeçalho não reconhecido.");
   if(!p.data.length)throw Error("Nenhuma publicação no arquivo.");
   const parsed=p.data.map((row,i)=>{try{return normalizeInsightRow(row)}catch(e){throw Error(`Registro ${i+1}: ${e.message}`)}});
   state.insights=parsed;state.insightsSample=name==="exemplo_insights.csv";
   invalidateReport();renderAll();save();
   $("insightsImportStatus").className="status ok";
   $("insightsImportStatus").innerHTML=`<strong>${esc(name)}</strong>: ${state.insights.length} publicações importadas.`;
   toast(`${name}: Insights importados`);
 }catch(err){
   console.error(err);
   $("insightsImportStatus").className="status error";
   $("insightsImportStatus").textContent=`Falha ao ler ${name}: ${err.message}`;
 }
}
function sampleQuestionnaire(){return`Carimbo de data/hora,E-mail,CAMPO DE ACEITE: Li e compreendi os termos acima e aceito participar voluntariamente,Qual é o seu gênero?,Qual é sua faixa etária?,Qual é o seu nível de escolaridade mais alto?,Em qual das regiões geográficas do Brasil você reside atualmente?,Com que frequência você interage com os posts de saúde reprodutiva da página?,Em uma escala de 1 a 5 quão clara e fácil de entender é a comunicação visual e textual da página?,Em uma escala de 1 a 5 o quanto você confia na veracidade e precisão científica das informações?,Você considera que o conteúdo da página influenciou positivamente sua atitude ou tomada de decisão?,Qual formato de conteúdo você considera mais eficaz?,Qual tema de saúde reprodutiva você gostaria que fosse abordado?
22/07/2026 10:00,,Sim compreendi e consinto em participar.,Feminino,25 a 34 anos,Ensino Superior completo/incompleto,Sul,Semanalmente,5,5,Sim muito,Carrossel de imagens,Contracepção
22/07/2026 10:15,,Sim compreendi e consinto em participar.,Masculino,18 a 24 anos,Ensino Superior completo/incompleto,Sul,Mensalmente,4,4,Sim moderadamente,Reel,Prevenção de IST
22/07/2026 10:20,,Sim compreendi e consinto em participar.,Não-Binário,35 a 44 anos,Pós-graduação completa,Sudeste,Diariamente,5,4,Sim moderadamente,Stories,Infertilidade
22/07/2026 10:30,,Não não desejo participar.,Prefiro não responder,55 anos ou mais,Ensino Médio completo/incompleto,Nordeste,Raramente ou nunca,3,3,Não tenho certeza,Post estático,`;}
function sampleInsights(){return`Data;Tema;Formato;Curtidas;Comentários;Compartilhamentos;Salvamentos;Alcance
01/06/2026;Contracepção;Carrossel;120;8;22;35;1400
08/06/2026;IST;Reel;180;12;40;28;1900
15/06/2026;Ciclo menstrual;Post estático;95;5;14;20;1100
22/06/2026;Autocuidado;Stories;60;3;10;8;800`}

document.querySelectorAll(".nav-btn").forEach(b=>b.onclick=()=>{document.querySelectorAll(".nav-btn,.page").forEach(x=>x.classList.remove("active"));b.classList.add("active");$(b.dataset.page).classList.add("active")});
$("questionnaireFile").onchange=async e=>{const f=e.target.files[0];if(f)importQuestionnaire(await f.text(),f.name)};
$("insightsFile").onchange=async e=>{const f=e.target.files[0];if(f)importInsights(await f.text(),f.name)};
$("loadQuestionnaireSample").onclick=()=>importQuestionnaire(sampleQuestionnaire(),"exemplo_questionario.csv");
$("loadInsightsSample").onclick=()=>importInsights(sampleInsights(),"exemplo_insights.csv");
$("autoMapBtn").onclick=()=>{detectMapping();processData();toast("Mapeamento atualizado")};
["ruleConsent","ruleAge","ruleCore","ruleDuplicates"].forEach((id,i)=>$(id).onchange=()=>{state.rules[["consent","age","core","duplicates"][i]]=$(id).checked;processData()});
$("reprocessBtn").onclick=processData;
$("runCrossBtn").onclick=renderCross;
$("openSearch").oninput=renderOpen;
$("exportTablesBtn").onclick=exportTables;
$("exportOpenBtn").onclick=()=>{const out=["ID;Resposta original;Categoria"];state.analytic.forEach(r=>{const t=mapValue(r,"suggestion");if(t)out.push([r._id,t,state.categories[r._id]||""].map(csvEscape).join(";"))});download("respostas_abertas.csv","\uFEFF"+out.join("\n"),"text/csv;charset=utf-8")};
$("exportInsightsBtn").onclick=()=>{const out=["Data;Tema;Formato;Curtidas;Comentários;Compartilhamentos;Salvamentos;Alcance;Interações;Taxa por alcance"];state.insights.forEach(r=>out.push([r.data,r.tema,r.formato,r.curtidas,r.comentarios,r.compartilhamentos,r.salvamentos,r.alcance,r.interacoes,fmt(r.taxa)].map(csvEscape).join(";")));download("analise_instagram_insights.csv","\uFEFF"+out.join("\n"),"text/csv;charset=utf-8")};
$("downloadInsightsTemplate").onclick=()=>download("modelo_instagram_insights.csv","\uFEFFData;Tema;Formato;Curtidas;Comentários;Compartilhamentos;Salvamentos;Alcance\n","text/csv;charset=utf-8");
$("downloadQuestionnaireTemplate").onclick=()=>download("cabecalho_questionario_esperado.csv","\uFEFF"+sampleQuestionnaire().split("\n")[0]+"\n","text/csv;charset=utf-8");
$("exportBackupBtn").onclick=()=>{if(confirm("O backup completo pode conter e-mails e respostas sensíveis. Guarde em local institucional protegido. Exportar?"))download("backup_pibic_ultra.json",JSON.stringify(state,null,2),"application/json")};
$("restoreBackupFile").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const b=validatedBackup(JSON.parse(await f.text()));Object.assign(state,b);loadFailed=false;["ruleConsent","ruleAge","ruleCore","ruleDuplicates"].forEach((id,i)=>$(id).checked=!!state.rules[["consent","age","core","duplicates"][i]]);processData();toast("Backup restaurado")}catch{toast("Backup inválido")}};
$("resetProjectBtn").onclick=()=>{if(confirm("Apagar todos os dados locais deste projeto?")){localStorage.removeItem("pibicUltraState");location.reload()}};
$("generateReportBtn").onclick=generateReport;$("printReportBtn").onclick=()=>{if(reportReady)window.print();else toast("Gere o relatório atualizado primeiro")};
$("downloadReportBtn").onclick=()=>reportReady?download("relatorio_pibic_ultra.html",`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório PIBIC</title><style>body{font-family:Arial;max-width:900px;margin:40px auto;line-height:1.55;color:#242133}h1,h2{color:#3b237e}table{border-collapse:collapse;width:100%;margin:12px 0 24px}th,td{border:1px solid #bbb;padding:8px}th{background:#eee}.report-figures-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.report-figure{margin:16px 0;padding:14px;border:1px solid #ddd9eb;border-radius:12px;break-inside:avoid}.report-figure figcaption{margin-bottom:12px}.report-bar-row{display:grid;grid-template-columns:minmax(120px,1fr) 2fr 90px;gap:8px;align-items:center;margin:8px 0;font-size:13px}.report-bar-track{height:18px;background:#ece8f5;border-radius:99px;overflow:hidden}.report-bar-fill{height:100%;background:#5b3cc4;border-radius:99px}@media(max-width:700px){.report-figures-grid{grid-template-columns:1fr}.report-bar-row{grid-template-columns:1fr}}@media print{.report-figure{page-break-inside:avoid}}</style><body>${$("reportPreview").innerHTML}</body></html>`,"text/html;charset=utf-8"):toast("Gere o relatório atualizado primeiro");

let deferredPrompt;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredPrompt=e;$("installBtn").classList.remove("hidden")});$("installBtn").onclick=async()=>{if(deferredPrompt){deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$("installBtn").classList.add("hidden")}};
if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(console.warn);
load();renderCrossControls();
$("ruleConsent").checked=state.rules.consent;$("ruleAge").checked=state.rules.age;$("ruleCore").checked=state.rules.core;$("ruleDuplicates").checked=state.rules.duplicates;
processData();
