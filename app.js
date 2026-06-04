// ===== 失败博物馆 · API 层 =====


async function api(action, params) {
  params = params || {};
  var method = ["create","update","inc_stat","reset"].includes(action) ? "POST" : "GET";
  var url = "/api/" + action;
  if (method === "GET") {
    url += "?" + Object.keys(params).map(function(k){ return encodeURIComponent(k)+"="+encodeURIComponent(params[k]); }).join("&");
  }
  try {
    var opts = { method: method, headers: {"Content-Type":"application/json"} };
    if (method === "POST") opts.body = JSON.stringify(params);
    var res = await fetch(url, opts);
    return await res.json();
  } catch(e) { console.error("API error:", e); return { error: e.message }; }
}

// ===== 数据层 =====
var exhibits = [];
var localSaves = {};

async function loadExhibits(page) {
  page = page || 1;
  var res = await api("list", { page: page, per_page: 9, category: filterCat, stage: filterStage, search: filterQ, sort: sortBy });
  if (res.items) exhibits = res.items;
  localSaves = JSON.parse(localStorage.getItem("mf_local_saves")||"{}");
}

async function loadStats() {
  var res = await api("stats");
  return res.error ? { reads:0, saves:0, visitors:0, total:0 } : res;
}

// ===== 工具函数 =====
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const stageLabel = { prepare:"筹备期", executing:"执行中", failed:"收尾失败" };
function esc(s) { const d = document.createElement("div"); d.textContent = s||""; return d.innerHTML; }
function fmt(ts) { const d = new Date(ts); return d.getFullYear()+"-"+(d.getMonth()+1).toString().padStart(2,"0")+"-"+d.getDate().toString().padStart(2,"0"); }

// ===== Hash Router =====
function parseHash() { const h=location.hash.slice(1)||"home"; if(h.startsWith("detail/")) return {view:"detail",idx:parseInt(h.split("/")[1])}; if(["home","browse","submit"].includes(h)) return {view:h}; return {view:"home"}; }
function go(view, idx) { const old = location.hash; if(view==="detail"&&idx!=null) location.hash="detail/"+idx; else location.hash=view; if(location.hash === old) onRoute(); }

async function onRoute() {
  const {view,idx}=parseHash();
  $$(".view").forEach(v=>v.classList.remove("active")); const el=document.getElementById(view); if(el) el.classList.add("active");
  if(view==="home") { renderHomeStats(); }
  if(view==="browse") { await loadExhibits(curPage); renderBrowse(); }
  if(view==="detail"&&idx!=null) { await renderDetail(idx); }
  if(view==="submit") { restoreDraft(); }
  window.scrollTo(0,0);
}
window.addEventListener("hashchange",onRoute);
window.addEventListener("load",function(){ onRoute(); });

// ===== Reset 数据 =====
document.getElementById("reset-all").addEventListener("click",function(e){
  e.preventDefault();
  if(!confirm("确定清空云端所有数据吗？此操作不可撤销！")) return;
  if(!confirm("再次确认：清空所有复盘和统计数据？")) return;
  api("reset", { token: "museum_reset_2024" }).then(function(){
    exhibits = [];
    location.reload();
  });
});

// ===== 导航点击 =====
document.addEventListener("click", e=>{
  const n=e.target.closest("[data-nav]"); if(n){e.preventDefault();go(n.dataset.nav);}
  const d=e.target.closest("[data-detail]"); if(d){e.preventDefault();go("detail",parseInt(d.dataset.detail));}
  const c=e.target.closest("[data-nav-cat]"); if(c){e.preventDefault();filterCat=c.dataset.navCat;go("browse");}
});

// ===== 返回按钮 =====
document.getElementById("back-browse").addEventListener("click",e=>{e.preventDefault();history.back();});
document.getElementById("back-submit").addEventListener("click",e=>{e.preventDefault();history.back();});
document.getElementById("back-detail").addEventListener("click",e=>{e.preventDefault();history.back();});

// ===== 首页统计 =====
async function renderHomeStats(){
  var stats = await loadStats();
  document.getElementById("s-total").textContent = stats.total||0;
  var today = new Date(); today.setHours(0,0,0,0);
  var todayCount = exhibits.filter(function(e){ return e.ts >= today.getTime(); }).length;
  document.getElementById("s-today").textContent = "今日 +"+todayCount;
  document.getElementById("s-reads").textContent = stats.reads||0;
  document.getElementById("s-saves").textContent = stats.saves||0;
  var v = parseInt(localStorage.getItem("mf_local_visitors")||"0")+1;
  localStorage.setItem("mf_local_visitors",v);
  document.getElementById("s-visitors").textContent = (stats.visitors||0)+v;
}
document.getElementById("hero-stats").addEventListener("click", e=>{ if(e.target.closest(".stat-card")) go("browse"); });

// ===== 排序 =====
var sortBy = "newest", curPage = 1;
var filterCat = "", filterStage = "", filterQ = "";

$$(".sort-btn").forEach(function(b){
  b.addEventListener("click",async function(){
    sortBy = b.dataset.sort; curPage = 1;
    $$(".sort-btn").forEach(function(x){ x.classList.remove("active"); });
    b.classList.add("active");
    await loadExhibits(curPage); renderBrowse();
  });
});

// ===== 筛选标签 =====
document.getElementById("filter-tags-cat").addEventListener("click", async function(e){
  const chip = e.target.closest(".tag-chip"); if(!chip) return;
  const val = chip.dataset.tagCat || "";
  filterCat = (val === filterCat) ? "" : val;
  curPage = 1;
  await loadExhibits(curPage); renderBrowse();
});

document.getElementById("filter-tags-stage").addEventListener("click", async function(e){
  const chip = e.target.closest(".tag-chip"); if(!chip) return;
  const val = chip.dataset.tagStage || "";
  filterStage = (val === filterStage) ? "" : val;
  curPage = 1;
  await loadExhibits(curPage); renderBrowse();
});

// ===== 搜索 =====
document.getElementById("f-search").addEventListener("input", debounce(async function(){
  filterQ = document.getElementById("f-search").value.toLowerCase();
  curPage = 1;
  await loadExhibits(curPage); renderBrowse();
}, 300));

function debounce(fn,ms){ var t; return function(){ var a=arguments,s=this; clearTimeout(t); t=setTimeout(function(){ fn.apply(s,a); },ms); }; }

function refreshCatTags(){
  var tags = document.getElementById("filter-tags-cat");
  var used = exhibits.map(function(e){ return e.category; }).filter(function(v,i,a){ return v && a.indexOf(v)===i; });
  tags.querySelectorAll(".tag-chip").forEach(function(c){
    var v = c.dataset.tagCat;
    if(v===undefined||v==="") return;
    c.style.display = (used.includes(v)||used.length===0) ? "" : "none";
  });
}

// ===== 浏览页渲染 =====
function renderBrowse(){
  if (!exhibits.length && filterQ === "" && filterCat === "" && filterStage === "") {
    // 初始加载还没完成
  }
  refreshCatTags();
  $$("#filter-tags-cat .tag-chip").forEach(function(c){ c.classList.toggle("active", (c.dataset.tagCat||"")===filterCat); });
  $$("#filter-tags-stage .tag-chip").forEach(function(c){ c.classList.toggle("active", (c.dataset.tagStage||"")===filterStage); });

  var list = [...exhibits];
  var total = list.length;
  var pages = Math.ceil(total/9)||1;
  if(curPage>pages) curPage=pages;

  var grid = document.getElementById("browse-grid");
  var empty = document.getElementById("browse-empty");

  if(total===0){
    grid.innerHTML=""; grid.style.display="none";
    empty.style.display="block";
  } else {
    empty.style.display="none"; grid.style.display="";
    grid.innerHTML = list.map(function(e,i){
      var voted = localStorage.getItem("mf_voted_"+e._id);
      var saved = localSaves[e._id];
      var hasFollowup = e.followups && e.followups.length>0;
      return '<div class="card" data-detail="'+i+'">'+
        '<div class="card__vote"><button class="vote-btn" data-vote="'+i+'">▲</button><span>'+(e.votes||0)+'</span></div>'+
        '<div class="card__body"><h3>'+esc(e.project||"未命名")+'</h3>'+
        '<p class="card__summary">'+esc(e.summary||"暂无摘要")+'</p>'+
        '<div class="card__meta">'+
        '<span class="card__cat">'+esc(e.category||"未分类")+'</span>'+
        '<span>'+(stageLabel[e.stage]||e.stage||"")+'</span>'+
        '<span>'+fmt(e.ts)+'</span>'+
        '<span>👁 '+(e.reads||0)+'</span>'+
        '<span>💬 '+(e.comments?e.comments.length:0)+'</span>'+
        '<span class="card__save'+(saved?" saved":"")+'">'+(saved?"⭐":"☆")+'</span>'+
        (hasFollowup?'<span class="card__followup">🕐 有后续</span>':'')+
        '</div></div></div>';
    }).join("");
  }

  // 分页
  var phtml = '<div class="pagination">';
  for(var i=1;i<=pages;i++){
    phtml += '<button class="page-btn'+(i===curPage?" active":"")+'" data-page="'+i+'">'+i+'</button>';
  }
  phtml += '</div>';
  document.getElementById("browse-pagination").innerHTML = phtml;
  document.querySelectorAll(".page-btn").forEach(function(b){
    b.addEventListener("click",async function(){
      curPage = parseInt(b.dataset.page);
      await loadExhibits(curPage); renderBrowse();
      window.scrollTo(0,400);
    });
  });

  // 投票
  document.querySelectorAll(".vote-btn").forEach(function(b){
    b.addEventListener("click",async function(e){
      e.stopPropagation();
      var i = parseInt(b.dataset.vote);
      var ex = exhibits[i];
      var k = "mf_voted_"+ex._id;
      if(localStorage.getItem(k)){ ex.votes--; localStorage.removeItem(k); }
      else { ex.votes++; localStorage.setItem(k,"1"); }
      await api("update", { id: ex.id || parseInt(ex._id), votes: ex.votes });
      renderBrowse();
    });
  });
}

// ===== 详情页 =====
async function renderDetail(idx){
  if(idx<0||idx>=exhibits.length){ document.getElementById("detail-content").innerHTML="<p>展品不存在</p>"; return; }
  var e = exhibits[idx];

  // 增加浏览数
  e.reads = (e.reads||0) + 1;
  api("update", { id: e.id || parseInt(e._id), reads: e.reads });
  api("inc_stat", { key: "reads" });

  var saved = localSaves[e._id];
  var voted = localStorage.getItem("mf_voted_"+e._id);
  var fid = e.id || parseInt(e._id);

  var html = '<div class="detail"><a href="#" class="back-bar" id="back-detail-inner">← 返回</a>'+
    '<h1>'+esc(e.project||"未命名")+'</h1>'+
    '<div class="detail__meta"><span>'+esc(e.category||"未分类")+'</span><span>'+(stageLabel[e.stage]||e.stage)+'</span><span>'+fmt(e.ts)+'</span><span>👁 '+e.reads+'</span></div>'+
    '<div class="detail__vote-bar"><button class="vote-btn" id="detail-vote">▲</button><span id="detail-votes">'+(e.votes||0)+'</span><span style="color:var(--fg3);font-size:.8rem;margin-left:6px">'+(voted?"已投票":"")+'</span><button class="btn btn--small" id="detail-save" style="margin-left:auto">'+(saved?"⭐ 已收藏":"☆ 收藏")+'</button></div>'+
    (e.summary?'<div class="detail__section"><h3>📝 一句话摘要</h3><p>'+esc(e.summary)+'</p></div>':'')+
    '<div class="detail__section"><h3>🎯 目标</h3><p>'+esc(e.goal||"")+'</p></div>'+
    '<div class="detail__section"><h3>💰 投入</h3><p>'+esc(e.input||"")+'</p></div>'+
    '<div class="detail__section"><h3>📉 结果</h3><p>'+esc(e.result||"")+'</p></div>'+
    '<div class="detail__section detail__section--mistake"><h3>💥 复盘</h3><p>'+esc(e.mistake||"")+'</p></div>'+
    '<div class="detail__section detail__section--lesson"><h3>💡 经验</h3><p>'+esc(e.lesson||"")+'</p></div>'+
    (e.files&&e.files.length>0?'<div class="detail__section"><h3>📎 附件</h3><div class="file-list">'+e.files.map(function(f){return '<a class="file-chip" href="'+f.data+'" download="'+esc(f.name)+'">📄 '+esc(f.name)+' ('+formatFs(f.size)+')</a>';}).join("")+'</div></div>':'')+
    (e.followups&&e.followups.length>0?'<div class="followups"><h3>🕐 后来怎么样了</h3><div class="comment-list">'+e.followups.map(function(f){return '<div class="comment"><div class="comment__meta">'+fmt(f.ts)+'</div><div class="comment__body">'+esc(f.text)+'</div></div>';}).join("")+'</div></div>':'')+
    '<div class="comments"><h3>💬 评论 ('+(e.comments?e.comments.length:0)+')</h3><div class="comment-list">'+(e.comments?e.comments.map(function(c){return '<div class="comment"><div class="comment__meta">'+fmt(c.ts)+'</div><div class="comment__body">'+esc(c.text)+'</div></div>';}).join(""):"")+'</div><div class="comment-form"><input type="text" id="comment-input" placeholder="写下你的评论…" maxlength="500"><button class="btn btn--primary btn--small" id="comment-submit">发送</button></div></div>'+
    '</div>';

  document.getElementById("detail-content").innerHTML = html;

  document.getElementById("back-detail-inner").addEventListener("click",function(e){e.preventDefault();history.back();});

  document.getElementById("detail-vote").addEventListener("click",async function(){
    var k = "mf_voted_"+e._id;
    if(localStorage.getItem(k)){ e.votes--; localStorage.removeItem(k); }
    else { e.votes++; localStorage.setItem(k,"1"); }
    await api("update", { id: fid, votes: e.votes });
    document.getElementById("detail-votes").textContent = e.votes;
  });

  document.getElementById("detail-save").addEventListener("click",async function(){
    if(localSaves[e._id]){ delete localSaves[e._id]; this.innerHTML="☆ 收藏"; }
    else { localSaves[e._id]=1; this.innerHTML="⭐ 已收藏"; }
    localStorage.setItem("mf_local_saves", JSON.stringify(localSaves));
    var cnt = Object.keys(localSaves).length;
    api("update", { id: fid, save_count: cnt });
    api("inc_stat", { key: "saves" });
  });

  document.getElementById("comment-submit").addEventListener("click",async function(){
    var inp = document.getElementById("comment-input");
    if(!inp.value.trim()) return;
    if(!e.comments) e.comments = [];
    e.comments.unshift({ts:Date.now(),text:inp.value.trim()});
    await api("update", { id: fid, comments: e.comments });
    renderDetail(idx);
  });
}

// ===== 文件上传 =====
var pendingFiles = [];
var totalFileSize = 0;
var MAX_FILE_SIZE = 2*1024*1024;
var MAX_TOTAL_SIZE = 5*1024*1024;

document.getElementById("file-input").addEventListener("change",function(){
  var files = Array.from(this.files);
  files.forEach(function(f){
    if(totalFileSize+f.size > MAX_TOTAL_SIZE){ alert("总大小不能超过 5MB"); return; }
    if(f.size > MAX_FILE_SIZE){ alert(f.name+" 超过 2MB 限制"); return; }
    var reader = new FileReader();
    reader.onload = function(){
      pendingFiles.push({name:f.name,size:f.size,type:f.type,data:reader.result});
      totalFileSize += f.size;
      renderFileList();
    };
    reader.readAsDataURL(f);
  });
  this.value="";
});

function renderFileList(){
  var list = document.getElementById("file-list");
  var hint = document.getElementById("file-hint");
  list.innerHTML = pendingFiles.map(function(f,i){
    return '<div class="file-chip">📄 '+esc(f.name)+' ('+formatFs(f.size)+')<button data-file-rm="'+i+'">✕</button></div>';
  }).join("");
  hint.textContent = pendingFiles.length ? pendingFiles.length+" 个文件，共 "+formatFs(totalFileSize) : "未选择文件";
  list.querySelectorAll("[data-file-rm]").forEach(function(b){
    b.addEventListener("click",function(){
      totalFileSize -= pendingFiles[parseInt(b.dataset.fileRm)].size;
      pendingFiles.splice(parseInt(b.dataset.fileRm), 1);
      renderFileList();
    });
  });
}

function formatFs(bytes){
  if(bytes < 1024) return bytes + "B";
  if(bytes < 1048576) return (bytes/1024).toFixed(1) + "KB";
  return (bytes/1048576).toFixed(1) + "MB";
}

// ===== 分类切换 =====
document.getElementById("category").addEventListener("change", function(){
  var v = document.getElementById("category").value;
  var custom = document.getElementById("category-custom");
  if(v==="__custom__"){ custom.style.display="block"; custom.focus(); }
  else { custom.style.display="none"; custom.value=""; }
});

// ===== 身份切换 =====
$$("input[name='identity']").forEach(function(r){
  r.addEventListener("change",function(){
    document.getElementById("pseudonym").style.display = r.value==="pseudonym"?"block":"none";
  });
});

// ===== 字数统计 =====
["summary","goal","input","result","mistake","lesson"].forEach(function(id){
  var el = document.getElementById(id); if(!el) return;
  var counter = document.getElementById(id+"-count"); if(!counter) return;
  el.addEventListener("input",function(){
    counter.textContent = el.value.length+"/"+(parseInt(el.getAttribute("maxlength"))||2000);
  });
});

// ===== 自动保存草稿 =====
var DRAFT_KEY = "mf_draft";
function saveDraft(){
  var d={};
  ["project","stage","summary","goal","input","result","mistake","lesson","pseudonym"].forEach(function(id){
    var el = document.getElementById(id);
    if(el) d[id] = el.value;
  });
  var idt = document.querySelector("input[name='identity']:checked");
  if(idt) d.identity = idt.value;
  var cat = document.getElementById("category");
  var cc = document.getElementById("category-custom");
  if(cat) d.category = cat.value==="__custom__"?cc.value:cat.value;
  if(Object.values(d).some(function(v){return v;})) localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
}

function restoreDraft(){
  try {
    var d = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if(!d) return;
    Object.keys(d).forEach(function(k){
      if(k==="identity"){
        var r = document.querySelector('input[name="identity"][value="'+d[k]+'"]');
        if(r) r.checked=true;
        document.getElementById("pseudonym").style.display = d[k]==="pseudonym"?"block":"none";
        return;
      }
      if(k==="category"){
        var sel = document.getElementById("category");
        var cc = document.getElementById("category-custom");
        var v = d[k];
        var opts = Array.from(sel.options).map(function(o){return o.value;});
        if(opts.indexOf(v)>=0){ sel.value=v; cc.style.display="none"; }
        else { sel.value="__custom__"; cc.style.display="block"; cc.value=v; }
        return;
      }
      var el = document.getElementById(k);
      if(el) el.value = d[k];
    });
  } catch(e) {}
}

window.addEventListener("beforeunload", saveDraft);
setInterval(function(){ if(parseHash().view==="submit") saveDraft(); }, 3000);

// ===== 提交复盘 =====
document.getElementById("form").addEventListener("submit",async function(ev){
  ev.preventDefault();
  var idt = document.querySelector("input[name='identity']:checked").value;
  var catVal = document.getElementById("category").value;
  var exhibit = {
    ts: Date.now(),
    identity: idt,
    pseudonym: idt==="pseudonym"?document.getElementById("pseudonym").value.trim():"",
    project: document.getElementById("project").value.trim(),
    category: catVal==="__custom__"?document.getElementById("category-custom").value.trim():catVal,
    stage: document.getElementById("stage").value,
    summary: document.getElementById("summary").value.trim(),
    goal: document.getElementById("goal").value.trim(),
    input: document.getElementById("input").value.trim(),
    result: document.getElementById("result").value.trim(),
    mistake: document.getElementById("mistake").value.trim(),
    lesson: document.getElementById("lesson").value.trim(),
    files: pendingFiles.map(function(f){ return {name:f.name,size:f.size,type:f.type,data:f.data}; })
  };

  var res = await api("create", exhibit);
  if(res.error){ alert("提交失败: "+res.error); return; }

  exhibit._id = String(res.id);
  exhibit.votes = 0; exhibit.reads = 0; exhibit.save_count = 0;
  exhibit.comments = []; exhibit.followups = [];

  localStorage.removeItem(DRAFT_KEY);
  document.getElementById("form").reset();
  document.querySelector("input[name='identity'][value='anonymous']").checked=true;
  document.getElementById("pseudonym").style.display="none";
  document.getElementById("category-custom").style.display="none";
  pendingFiles = []; totalFileSize = 0; renderFileList();

  document.getElementById("success").style.display="block";
  setTimeout(function(){
    document.getElementById("success").style.display="none";
    go("browse");
  }, 2000);
});

// ===== 同步本地访客（每小时） =====
setInterval(function(){
  var v = parseInt(localStorage.getItem("mf_local_visitors")||"0");
  if(v>0){
    api("inc_stat", { key: "visitors" });
    localStorage.removeItem("mf_local_visitors");
  }
}, 3600000);

