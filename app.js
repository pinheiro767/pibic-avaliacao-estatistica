
"use strict";

const state = {
  questionnaireRaw: [],
  questionnaire: [],
  headers: [],
  mapping: {},
  insights: [],
};

const QUESTION_KEYS = {
  consent: ["consinto em participar", "aceito participar", "campo de aceite"],
  gender: ["qual é o seu gênero", "qual e o seu gênero"],
  age: ["qual é sua faixa etária", "qual e sua faixa etaria"],
  education: ["nível de escolaridade", "nivel de escolaridade"],
  region: ["regiões geográficas", "regiao geografica", "região geográfica"],
  frequency: ["com que frequência você interage", "frequência de interação"],
  clarity: ["quão clara", "clareza da comunicação", "comunicação visual e textual"],
  trust: ["o quanto você confia", "confiança nas informações", "veracidade e precisão"],
  influence: ["influenciou positivamente", "influência na atitude", "tomada de decisão"],
  format: ["qual formato de conteúdo", "eficácia dos formatos", "formato de conteúdo"],
  suggestion: ["qual tema de saúde reprodutiva", "sugestão de temas"],
  email: ["e-mail", "email"],
};

const $ = (id) => document.getElementById(id);
const norm = (v) => String(v ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().trim().replace(/\s+/g, " ");

function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (c === '"' && inQuotes && next === '"') { field += '"'; i++; }
    else if (c === '"') inQuotes = !inQuotes;
    else if ((c === "," || c === ";" || c === "\t") && !inQuotes) {
      row.push(field); field = "";
    } else if ((c === "\n" || c === "\r") && !inQuotes) {
      if (c === "\r" && next === "\n") i++;
      row.push(field); field = "";
      if (row.some(x => String(x).trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => String(x).trim() !== "")) rows.push(row);
  if (!rows.length) return [];
  // Detect delimiter failure and retry with semicolon if needed.
  if (rows[0].length === 1 && text.includes(";")) return parseDelimited(text, ";");
  return rows;
}

function parseDelimited(text, delimiter) {
  const lines = text.replace(/\r/g, "").split("\n").filter(Boolean);
  return lines.map(line => line.split(delimiter).map(v => v.replace(/^"|"$/g, "").replace(/""/g, '"')));
}

function rowsToObjects(rows) {
  if (rows.length < 2) return { headers: rows[0] || [], data: [] };
  const headers = rows[0].map(h => String(h).trim());
  const data = rows.slice(1).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
  return { headers, data };
}

function detectMapping(headers) {
  const mapping = {};
  for (const [key, needles] of Object.entries(QUESTION_KEYS)) {
    const found = headers.find(h => needles.some(n => norm(h).includes(norm(n))));
    if (found) mapping[key] = found;
  }
  return mapping;
}

function consentAccepted(value) {
  const v = norm(value);
  return v.startsWith("sim") || v.includes("consinto") || v.includes("aceito");
}

function cleanQuestionnaire() {
  const m = state.mapping;
  state.questionnaire = state.questionnaireRaw.filter(row => {
    if (!m.consent) return true;
    return consentAccepted(row[m.consent]);
  });
}

function numericScale(v) {
  const match = String(v ?? "").match(/[1-5]/);
  return match ? Number(match[0]) : NaN;
}

function frequencyScore(v) {
  const s = norm(v);
  if (s.includes("diaria")) return 4;
  if (s.includes("semanal")) return 3;
  if (s.includes("mensal")) return 2;
  if (s.includes("raramente") || s.includes("nunca")) return 1;
  return NaN;
}

function countBy(key) {
  const header = state.mapping[key];
  const counts = {};
  if (!header) return counts;
  for (const row of state.questionnaire) {
    const value = String(row[header] || "Não informado").trim() || "Não informado";
    counts[value] = (counts[value] || 0) + 1;
  }
  return counts;
}

function stats(values) {
  const x = values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!x.length) return null;
  const n = x.length;
  const mean = x.reduce((a,b)=>a+b,0)/n;
  const median = n % 2 ? x[(n-1)/2] : (x[n/2-1]+x[n/2])/2;
  const variance = n > 1 ? x.reduce((s,v)=>s+(v-mean)**2,0)/(n-1) : 0;
  return { n, mean, median, sd: Math.sqrt(variance), min: x[0], max: x[n-1] };
}

function rank(values) {
  const pairs = values.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v);
  const ranks = Array(values.length);
  for (let i=0; i<pairs.length;) {
    let j=i;
    while (j+1<pairs.length && pairs[j+1].v===pairs[i].v) j++;
    const avg=(i+j+2)/2;
    for(let k=i;k<=j;k++) ranks[pairs[k].i]=avg;
    i=j+1;
  }
  return ranks;
}

function pearson(a,b) {
  const n=a.length;
  if(n<3) return NaN;
  const ma=a.reduce((s,v)=>s+v,0)/n, mb=b.reduce((s,v)=>s+v,0)/n;
  const num=a.reduce((s,v,i)=>s+(v-ma)*(b[i]-mb),0);
  const da=Math.sqrt(a.reduce((s,v)=>s+(v-ma)**2,0));
  const db=Math.sqrt(b.reduce((s,v)=>s+(v-mb)**2,0));
  return da && db ? num/(da*db) : NaN;
}

function spearman(x,y) {
  const pairs=x.map((v,i)=>[v,y[i]]).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
  if(pairs.length<3) return {n:pairs.length,rho:NaN};
  return {n:pairs.length,rho:pearson(rank(pairs.map(p=>p[0])),rank(pairs.map(p=>p[1])))};
}

function pct(n,total){ return total ? (100*n/total).toFixed(1)+"%" : "0,0%"; }
function fmt(v,d=2){ return Number.isFinite(v) ? v.toFixed(d).replace(".",",") : "—"; }
function esc(s){ return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m])); }

function makeTable(title, counts) {
  const total = Object.values(counts).reduce((a,b)=>a+b,0);
  const rows = Object.entries(counts).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v}</td><td>${pct(v,total)}</td></tr>`).join("");
  return `<div class="table-wrap"><h3>${esc(title)}</h3><table><thead><tr><th>Categoria</th><th>n</th><th>%</th></tr></thead><tbody>${rows || '<tr><td colspan="3">Sem dados</td></tr>'}</tbody></table></div>`;
}

function makeBarChart(title, counts) {
  const total = Object.values(counts).reduce((a,b)=>a+b,0);
  const max = Math.max(1, ...Object.values(counts));
  const rows = Object.entries(counts).map(([k,v])=>`
    <div class="bar-row">
      <span>${esc(k)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${100*v/max}%"></div></div>
      <strong>${v} (${pct(v,total)})</strong>
    </div>`).join("");
  return `<div class="chart"><h3>${esc(title)}</h3>${rows || '<p>Sem dados</p>'}</div>`;
}

function renderQuestionnaire() {
  const n = state.questionnaire.length;
  const clarity = state.questionnaire.map(r=>numericScale(r[state.mapping.clarity]));
  const trust = state.questionnaire.map(r=>numericScale(r[state.mapping.trust]));
  const cs=stats(clarity), ts=stats(trust);
  $("summaryCards").innerHTML = [
    ["Participantes incluídos", n],
    ["Clareza média", cs ? fmt(cs.mean) : "—"],
    ["Confiança média", ts ? fmt(ts.mean) : "—"],
    ["Respostas abertas", state.mapping.suggestion ? state.questionnaire.filter(r=>String(r[state.mapping.suggestion]||"").trim()).length : 0],
  ].map(([label,value])=>`<div class="summary-card"><div class="value">${value}</div><div class="label">${label}</div></div>`).join("");

  const specs = [
    ["Gênero","gender"],["Faixa etária","age"],["Escolaridade","education"],["Região","region"],
    ["Frequência de interação","frequency"],["Clareza (1–5)","clarity"],["Confiança (1–5)","trust"],
    ["Influência no autocuidado","influence"],["Formato considerado mais eficaz","format"]
  ];
  $("tablesContainer").innerHTML = specs.map(([t,k])=>makeTable(t,countBy(k))).join("");
  $("chartsContainer").innerHTML = specs.map(([t,k])=>makeBarChart(t,countBy(k))).join("");

  const freq = state.questionnaire.map(r=>frequencyScore(r[state.mapping.frequency]));
  const spCT=spearman(clarity,trust);
  const spCF=spearman(clarity,freq);
  $("statsContainer").innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Variável</th><th>n válido</th><th>Média</th><th>Mediana</th><th>DP</th><th>Mín.–Máx.</th></tr></thead>
        <tbody>
          <tr><td>Clareza</td><td>${cs?.n ?? 0}</td><td>${fmt(cs?.mean)}</td><td>${fmt(cs?.median)}</td><td>${fmt(cs?.sd)}</td><td>${cs ? cs.min+"–"+cs.max : "—"}</td></tr>
          <tr><td>Confiança</td><td>${ts?.n ?? 0}</td><td>${fmt(ts?.mean)}</td><td>${fmt(ts?.median)}</td><td>${fmt(ts?.sd)}</td><td>${ts ? ts.min+"–"+ts.max : "—"}</td></tr>
        </tbody>
      </table>
    </div>
    <h3>Correlações exploratórias de Spearman</h3>
    <table>
      <thead><tr><th>Associação</th><th>n</th><th>ρ de Spearman</th><th>Interpretação descritiva</th></tr></thead>
      <tbody>
        <tr><td>Clareza × Confiança</td><td>${spCT.n}</td><td>${fmt(spCT.rho,3)}</td><td>${interpretRho(spCT.rho)}</td></tr>
        <tr><td>Clareza × Frequência de interação</td><td>${spCF.n}</td><td>${fmt(spCF.rho,3)}</td><td>${interpretRho(spCF.rho)}</td></tr>
      </tbody>
    </table>
    <p class="muted">Estas associações não demonstram causalidade e devem ser interpretadas considerando a amostra por conveniência.</p>`;

  const suggestionHeader=state.mapping.suggestion;
  const answers=suggestionHeader ? state.questionnaire.map((r,i)=>({id:`P${String(i+1).padStart(3,"0")}`,text:String(r[suggestionHeader]||"").trim()})).filter(x=>x.text) : [];
  $("openAnswers").innerHTML = answers.length ? `<table><thead><tr><th>ID</th><th>Resposta original</th><th>Categoria manual</th></tr></thead><tbody>${
    answers.map(a=>`<tr><td>${a.id}</td><td>${esc(a.text)}</td><td contenteditable="true"></td></tr>`).join("")
  }</tbody></table>` : "<p>Sem respostas abertas.</p>";
}

function interpretRho(r) {
  if (!Number.isFinite(r)) return "Dados insuficientes";
  const a=Math.abs(r);
  const mag=a<.2?"muito fraca":a<.4?"fraca":a<.6?"moderada":a<.8?"forte":"muito forte";
  return `${mag}, ${r>=0?"positiva":"negativa"}`;
}

function validate() {
  const required=["consent","gender","age","education","region","frequency","clarity","trust","influence","format","suggestion"];
  const missing=required.filter(k=>!state.mapping[k]);
  if(!state.headers.length) {
    $("validationBox").className="validation empty";
    $("validationBox").textContent="Importe um CSV para verificar as colunas.";
  } else if(!missing.length) {
    $("validationBox").className="validation ok";
    $("validationBox").innerHTML=`✅ Todas as perguntas principais foram reconhecidas.<br><strong>${state.questionnaireRaw.length}</strong> linhas importadas; <strong>${state.questionnaire.length}</strong> participantes com consentimento incluídos.`;
  } else {
    $("validationBox").className="validation warn";
    $("validationBox").innerHTML=`⚠️ Colunas não reconhecidas: <strong>${missing.join(", ")}</strong>.<br>Confira se o cabeçalho do CSV corresponde ao formulário aprovado.`;
  }
}

function saveState() {
  localStorage.setItem("pibicPwaState", JSON.stringify(state));
}
function loadState() {
  try {
    const saved=JSON.parse(localStorage.getItem("pibicPwaState")||"null");
    if(saved) Object.assign(state,saved);
  } catch(e) { console.warn(e); }
}

function handleQuestionnaireText(text, filename="arquivo.csv") {
  const parsed=rowsToObjects(parseCSV(text.replace(/^\uFEFF/,"")));
  state.headers=parsed.headers;
  state.questionnaireRaw=parsed.data;
  state.mapping=detectMapping(state.headers);
  cleanQuestionnaire();
  $("importStatus").textContent=`${filename}: ${state.questionnaireRaw.length} linhas importadas.`;
  validate(); renderQuestionnaire(); saveState();
}

function download(filename, content, type="text/plain;charset=utf-8") {
  const blob=new Blob([content],{type});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob); a.download=filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function csvEscape(v) {
  const s=String(v??"");
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
}

function exportTablesCSV() {
  const specs=[["Gênero","gender"],["Faixa etária","age"],["Escolaridade","education"],["Região","region"],["Frequência","frequency"],["Clareza","clarity"],["Confiança","trust"],["Influência","influence"],["Formato","format"]];
  const out=["Tabela;Categoria;n;Percentual"];
  for(const [title,key] of specs){
    const c=countBy(key), total=Object.values(c).reduce((a,b)=>a+b,0);
    for(const [cat,n] of Object.entries(c)) out.push([title,cat,n,pct(n,total)].map(csvEscape).join(";"));
  }
  download("tabelas_questionario.csv", "\uFEFF"+out.join("\n"), "text/csv;charset=utf-8");
}

function normalizeInsightRow(row) {
  const get=(needles)=>{
    const key=Object.keys(row).find(h=>needles.some(n=>norm(h).includes(norm(n))));
    return key ? row[key] : "";
  };
  const num=v=>Number(String(v||"0").replace(/\./g,"").replace(",",".").replace(/[^\d.-]/g,""))||0;
  const item={
    data:get(["data"]),
    tema:get(["tema"]),
    formato:get(["formato","tipo"]),
    curtidas:num(get(["curtidas"])),
    comentarios:num(get(["comentarios","comentários"])),
    compartilhamentos:num(get(["compartilhamentos"])),
    salvamentos:num(get(["salvamentos"])),
    alcance:num(get(["alcance"])),
  };
  item.interacoes=item.curtidas+item.comentarios+item.compartilhamentos+item.salvamentos;
  item.taxaAlcance=item.alcance ? 100*item.interacoes/item.alcance : NaN;
  return item;
}

function renderInsights() {
  const x=state.insights;
  const totals=x.reduce((a,r)=>({
    posts:a.posts+1, alcance:a.alcance+r.alcance, interacoes:a.interacoes+r.interacoes,
    salvamentos:a.salvamentos+r.salvamentos, compartilhamentos:a.compartilhamentos+r.compartilhamentos
  }),{posts:0,alcance:0,interacoes:0,salvamentos:0,compartilhamentos:0});
  $("insightsCards").innerHTML=[
    ["Publicações",totals.posts],["Alcance somado",totals.alcance],["Interações",totals.interacoes],
    ["Salvamentos",totals.salvamentos],["Compartilhamentos",totals.compartilhamentos]
  ].map(([l,v])=>`<div class="summary-card"><div class="value">${v}</div><div class="label">${l}</div></div>`).join("");

  $("insightsTable").innerHTML=x.length?`<div class="table-wrap"><table><thead><tr><th>Data</th><th>Tema</th><th>Formato</th><th>Alcance</th><th>Interações</th><th>Taxa/alcance</th></tr></thead><tbody>${
    x.map(r=>`<tr><td>${esc(r.data)}</td><td>${esc(r.tema)}</td><td>${esc(r.formato)}</td><td>${r.alcance}</td><td>${r.interacoes}</td><td>${fmt(r.taxaAlcance)}%</td></tr>`).join("")
  }</tbody></table></div>`:"<p>Sem dados.</p>";

  const groups={};
  for(const r of x){
    const k=r.formato||"Não informado";
    if(!groups[k]) groups[k]={n:0,alcance:0,interacoes:0,salvamentos:0,compartilhamentos:0};
    groups[k].n++; groups[k].alcance+=r.alcance; groups[k].interacoes+=r.interacoes;
    groups[k].salvamentos+=r.salvamentos; groups[k].compartilhamentos+=r.compartilhamentos;
  }
  $("formatAnalysis").innerHTML=Object.keys(groups).length?`<table><thead><tr><th>Formato</th><th>Posts</th><th>Alcance médio</th><th>Interações médias</th><th>Taxa agregada/alcance</th></tr></thead><tbody>${
    Object.entries(groups).map(([k,g])=>`<tr><td>${esc(k)}</td><td>${g.n}</td><td>${fmt(g.alcance/g.n)}</td><td>${fmt(g.interacoes/g.n)}</td><td>${g.alcance?fmt(100*g.interacoes/g.alcance)+"%":"—"}</td></tr>`).join("")
  }</tbody></table>`:"<p>Sem dados.</p>";
}

function generateReport() {
  const n=state.questionnaire.length;
  const cs=stats(state.questionnaire.map(r=>numericScale(r[state.mapping.clarity])));
  const ts=stats(state.questionnaire.map(r=>numericScale(r[state.mapping.trust])));
  const sp=spearman(
    state.questionnaire.map(r=>numericScale(r[state.mapping.clarity])),
    state.questionnaire.map(r=>numericScale(r[state.mapping.trust]))
  );
  const table=(title,key)=>makeTable(title,countBy(key));
  const period=esc($("collectionPeriod").value||"[informar período]");
  const notes=esc($("methodNotes").value||"Não foram registradas observações adicionais.");
  $("reportPreview").innerHTML=`
    <h1>${esc($("reportTitle").value)}</h1>
    <p><strong>Projeto:</strong> Análise do Engajamento e da Percepção da População em Geral sobre uma Página do Instagram como Ferramenta de Promoção e Educação em Saúde Reprodutiva.</p>
    <h2>1. Introdução</h2>
    <p>Este relatório apresenta os resultados da aplicação do questionário eletrônico sobre clareza, confiança, influência no autocuidado e formatos de conteúdo da página @prevencaoeautocuidadouem.</p>
    <h2>2. Método</h2>
    <p>Foi realizada pesquisa observacional, descritiva, de abordagem mista, com amostra não probabilística por conveniência. A coleta ocorreu no período de <strong>${period}</strong>. Foram incluídos ${n} participantes que registraram consentimento eletrônico.</p>
    <p><strong>Observações metodológicas:</strong> ${notes}</p>
    <p>A análise quantitativa compreendeu frequências absolutas e relativas, medidas de tendência central e dispersão para as escalas de 1 a 5 e correlação exploratória de Spearman. As respostas abertas devem ser submetidas à análise de conteúdo com revisão das categorias pelas pesquisadoras.</p>
    <h2>3. Resultados</h2>
    <p>Foram analisadas <strong>${n}</strong> respostas. A clareza apresentou média de <strong>${fmt(cs?.mean)}</strong> (DP=${fmt(cs?.sd)}; mediana=${fmt(cs?.median)}), e a confiança apresentou média de <strong>${fmt(ts?.mean)}</strong> (DP=${fmt(ts?.sd)}; mediana=${fmt(ts?.median)}).</p>
    <p>A correlação exploratória entre clareza e confiança foi ρ=${fmt(sp.rho,3)} (n=${sp.n}), caracterizada como ${interpretRho(sp.rho)}. Esse resultado não estabelece relação causal.</p>
    ${table("Tabela 1. Distribuição por gênero","gender")}
    ${table("Tabela 2. Distribuição por faixa etária","age")}
    ${table("Tabela 3. Escolaridade","education")}
    ${table("Tabela 4. Região de residência","region")}
    ${table("Tabela 5. Frequência de interação","frequency")}
    ${table("Tabela 6. Clareza da comunicação","clarity")}
    ${table("Tabela 7. Confiança nas informações","trust")}
    ${table("Tabela 8. Influência no autocuidado","influence")}
    ${table("Tabela 9. Formato considerado mais eficaz","format")}
    <h2>4. Dados do Instagram Insights</h2>
    <p>Foram importadas ${state.insights.length} publicações para análise. As métricas devem ser interpretadas conforme o período aprovado no protocolo e a fórmula explicitada no método.</p>
    ${$("formatAnalysis").innerHTML || "<p>Dados de Insights ainda não importados.</p>"}
    <h2>5. Discussão</h2>
    <p>[Preencher a interpretação dos achados, comparando-os com a literatura e destacando limites da amostra por conveniência.]</p>
    <h2>6. Limitações</h2>
    <p>Os resultados devem ser interpretados considerando a seleção por conveniência, a participação voluntária, o caráter autorreferido das respostas e a impossibilidade de inferir causalidade.</p>
    <h2>7. Conclusão</h2>
    <p>[Preencher após revisão conjunta da bolsista, orientadora e coorientadora.]</p>`;
}

function sampleCSV() {
  return `Carimbo de data/hora,E-mail,CAMPO DE ACEITE: Li e compreendi os termos acima, e declaro que aceito participar voluntariamente desta pesquisa,Qual é o seu gênero?,Qual é sua faixa etária?,Qual é o seu nível de escolaridade mais alto?,Em qual das regiões geográficas do Brasil você reside atualmente?,Com que frequência você interage (curtir, comentar, salvar) com os posts de saúde reprodutiva da página?,Em uma escala de 1 a 5, quão clara e fácil de entender é a comunicação visual e textual da página?,Em uma escala de 1 a 5, o quanto você confia na veracidade e precisão científica das informações de saúde veiculadas?,Você considera que o conteúdo da página influenciou positivamente sua atitude ou tomada de decisão em relação ao autocuidado ou prevenção em saúde reprodutiva?,Qual formato de conteúdo (Reel, Carrossel de imagens, Post estático ou Stories) você considera mais eficaz para o seu aprendizado sobre saúde reprodutiva?,Qual tema de saúde reprodutiva você gostaria que fosse abordado com mais frequência ou com mais clareza na página?
22/07/2026 10:00,,Sim compreendi e consinto em participar.,Feminino,25 a 34 anos,Ensino Superior completo/incompleto,Sul,Semanalmente,5,5,Sim muito,Carrossel de imagens,Contracepção
22/07/2026 10:15,,Sim compreendi e consinto em participar.,Masculino,18 a 24 anos,Ensino Superior completo/incompleto,Sul,Mensalmente,4,4,Sim moderadamente,Reel,Prevenção de IST
22/07/2026 10:20,,Não não desejo participar.,Prefiro não responder,55 anos ou mais,Ensino Médio completo/incompleto,Sudeste,Raramente ou nunca,3,3,Não tenho certeza,Post estático,`;
}

document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".tab,.panel").forEach(el=>el.classList.remove("active"));
  btn.classList.add("active"); $(btn.dataset.target).classList.add("active");
}));

$("csvFile").addEventListener("change", async e=>{
  const f=e.target.files[0]; if(!f) return;
  handleQuestionnaireText(await f.text(), f.name);
});
$("loadSample").addEventListener("click",()=>handleQuestionnaireText(sampleCSV(),"exemplo.csv"));
$("clearData").addEventListener("click",()=>{
  if(!confirm("Apagar todos os dados salvos neste dispositivo?")) return;
  localStorage.removeItem("pibicPwaState");
  Object.assign(state,{questionnaireRaw:[],questionnaire:[],headers:[],mapping:{},insights:[]});
  location.reload();
});
$("exportBackup").addEventListener("click",()=>download("backup_pibic.json",JSON.stringify(state,null,2),"application/json"));
$("backupFile").addEventListener("change",async e=>{
  const f=e.target.files[0]; if(!f)return;
  try{Object.assign(state,JSON.parse(await f.text()));saveState();validate();renderQuestionnaire();renderInsights();$("importStatus").textContent="Backup restaurado.";}
  catch(err){alert("Backup inválido.");}
});
$("exportTables").addEventListener("click",exportTablesCSV);

$("insightsFile").addEventListener("change",async e=>{
  const f=e.target.files[0]; if(!f)return;
  const parsed=rowsToObjects(parseCSV((await f.text()).replace(/^\uFEFF/,"")));
  state.insights=parsed.data.map(normalizeInsightRow).filter(r=>Object.values(r).some(v=>v!==""&&v!==0&&!Number.isNaN(v)));
  $("insightsStatus").textContent=`${f.name}: ${state.insights.length} publicações importadas.`;
  renderInsights(); saveState();
});
$("downloadInsightsTemplate").addEventListener("click",()=>{
  download("modelo_instagram_insights.csv","\uFEFFData;Tema;Formato;Curtidas;Comentários;Compartilhamentos;Salvamentos;Alcance\n","text/csv;charset=utf-8");
});
$("generateReport").addEventListener("click",generateReport);
$("printReport").addEventListener("click",()=>window.print());
$("downloadReport").addEventListener("click",()=>{
  const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório PIBIC</title><style>body{font-family:Arial;max-width:900px;margin:40px auto;line-height:1.5}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:8px}th{background:#eee}</style><body>${$("reportPreview").innerHTML}</body></html>`;
  download("relatorio_pibic.html",html,"text/html;charset=utf-8");
});

if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.warn);
loadState(); validate(); renderQuestionnaire(); renderInsights();
