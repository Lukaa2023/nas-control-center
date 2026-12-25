(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  const pct = v => num(v) === null ? '—' : Math.max(0,Math.min(100,num(v))).toFixed(1)+'%';
  const bytes = v => {
    const n=num(v);if(n===null||n<0)return '—';if(!n)return '0 B';
    const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));
    return (n/1024**i).toFixed(i>1?1:0)+' '+['B','KiB','MiB','GiB','TiB'][i];
  };
  const age = obj => Date.parse(obj?.updated_at || '');
  const fresh = (obj,seconds=75) => Number.isFinite(age(obj)) && Date.now()-age(obj)<seconds*1000 && Date.now()-age(obj)>-60000;
  const uptime = v => {
    let n=num(v);if(n===null)return '—';n=Math.max(0,Math.floor(n));
    const d=Math.floor(n/86400),h=Math.floor(n%86400/3600),m=Math.floor(n%3600/60);
    return (d?d+'d ':'')+(h?h+'h ':'')+m+'m';
  };
  const pill = (text,kind='neutral') => '<span class="pill '+kind+'"><i></i>'+esc(text)+'</span>';
  const list = items => '<dl class="detail-list">'+items.filter(([,v])=>v!==undefined&&v!==null).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  const details = (key,title,body) => '<details class="inline-details" id="'+esc(key)+'" data-key="'+esc(key)+'"><summary>'+esc(title)+' <span class="chev">⌄</span></summary>'+body+'</details>';
  const meter = v => '<div class="meter"><span style="width:'+Math.max(0,Math.min(100,num(v)||0))+'%"></span></div>';
  function metric(key,title,value,sub,usage,body) {
    return '<details class="metric" data-key="metric-'+key+'"><summary><div class="metric-head">'+esc(title)+'<span class="chev">⌄</span></div>'+
      '<div class="metric-value">'+esc(value)+'</div><div class="sub">'+esc(sub)+'</div>'+(usage===null?'':meter(usage))+'</summary>'+body+'</details>';
  }
  let data=null,history=[],probe=null,loading=false;
  try {history=JSON.parse(sessionStorage.getItem('nas-samples')||'[]').filter(p=>Number.isFinite(p.t)&&Date.now()-p.t<1800000)}catch(_){}
  function record(d) {
    if(!fresh(d.stats))return;
    const t=age(d.stats);
    history=history.filter(p=>p.t!==t&&Date.now()-p.t<1800000);
    history.push({t,cpu:num(d.stats.cpu?.usage_percent),ram:num(d.stats.memory?.usage_percent),
      down:fresh(d.network)?num(d.network.speed?.download_mbps):null,up:fresh(d.network)?num(d.network.speed?.upload_mbps):null});
    history.sort((a,b)=>a.t-b.t);history=history.slice(-180);
    try{sessionStorage.setItem('nas-samples',JSON.stringify(history))}catch(_){}
  }
  function chart(id,network=false) {
    return '<div class="legend"><span class="cpu"><i></i>'+(network?'Download':'CPU')+'</span><span class="ram"><i></i>'+(network?'Upload':'Memory')+'</span></div>'+
      '<div class="chart" id="'+id+'" role="img" aria-label="'+(network?'Network traffic':'CPU and memory activity')+'"></div>';
  }
  function drawCharts() {
    for(const [id,net] of [['activity',false],['traffic',true]]) {
      const el=$(id);if(!el)continue;
      const w=Math.max(240,el.clientWidth||500),h=170,l=36,r=8,top=8,ph=137,pw=w-l-r;
      const now=Date.now(),points=history.filter(p=>now-p.t<=1800000);
      const max=net?Math.max(1,...points.flatMap(p=>[p.down||0,p.up||0]))*1.1:100;
      const start=Math.min(now-60000,points[0]?.t||now-60000);
      const x=t=>l+Math.max(0,Math.min(1,(t-start)/(now-start)))*pw;
      const y=v=>top+ph-Math.max(0,Math.min(max,v))*ph/max;
      let s='<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-hidden="true">';
      for(let i=0;i<=4;i++){
        const yy=top+i*ph/4, value=net?(max*(1-i/4)).toFixed(1):100-i*25+'%';
        s+='<path class="gridline" d="M'+l+' '+yy+'H'+(w-r)+'"/><text class="axis" x="'+(l-5)+'" y="'+(yy+4)+'" text-anchor="end">'+value+'</text>';
      }
      for(const [key,style] of net?[['down','cpu'],['up','ram']]:[['cpu','cpu'],['ram','ram']]){
        const p=points.filter(v=>num(v[key])!==null);if(!p.length)continue;
        s+='<path class="line '+style+'" d="'+p.map((v,i)=>(i?'L':'M')+x(v.t).toFixed(1)+' '+y(v[key]).toFixed(1)).join(' ')+'"/>';
        const v=p[p.length-1];s+='<circle class="point '+style+'" cx="'+x(v.t)+'" cy="'+y(v[key])+'" r="3"/>';
      }
      s+='<text class="axis" x="'+l+'" y="165">'+new Date(start).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</text><text class="axis" x="'+(w-r)+'" y="165" text-anchor="end">Now</text></svg>';
      el.innerHTML=s;
    }
  }
  function safeUrl(raw,allowed=null) {
    try {
      const u=new URL(raw);
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return null;
      if(allowed&&!allowed.includes(u.hostname))return null;
      return u.href;
    } catch(_){return null}
  }
  function routeLinks(d) {
    const result=[],dns=String(d?.tail_dns||'').toLowerCase().replace(/\.$/,'');
    if(!/^[a-z0-9][a-z0-9.-]*\.ts\.net$/.test(dns))return result;
    for(const [key,route] of Object.entries(d?.tailscale_routes||{})){
      try {
        const base=new URL('https://'+key);
        if(base.hostname!==dns||base.username||base.password)continue;
        for(const [path,handler] of Object.entries(route.Handlers||{})){
          if(!path.startsWith('/')||path.startsWith('//'))continue;
          const url=safeUrl(new URL(path,base).href,[dns]);if(!url)continue;
          let port=null;try{port=Number(new URL(handler.Proxy).port)||null}catch(_){}
          result.push({port,url,public:!!d.funnel?.[key],path});
        }
      }catch(_){}
    }
    return result;
  }
  function services(d) {
    const routes=routeLinks(d),hosts=[d?.lan_ip,d?.tail_ip].filter(Boolean),out=[];
    for(const s of d?.services||[]){
      if(s.name==='morrow-edge')continue;
      const links=[];
      const lan=safeUrl(s.lan_url,hosts),tail=safeUrl(s.tail_url,hosts);
      if(lan)links.push(['LAN',lan]);if(tail)links.push(['Tailnet',tail]);
      for(const r of routes.filter(r=>r.port===s.port))links.push([r.public?'Public HTTPS':'HTTPS',r.url]);
      const label=({'vukyweb-web':'VukyWeb','portainer':'Portainer','transmission':'Transmission'})[s.name]||s.name;
      if(links.length)out.push({name:label,sub:s.kind+' · '+s.port,links});
    }
    for(const r of routes.filter(r=>!out.some(s=>s.links.some(([,u])=>u===r.url)))){
      out.push({name:r.port===7681?'Web terminal':'Tailscale '+(r.port||'route'),sub:r.public?'Public Funnel':'Tailnet only',links:[[r.public?'Public HTTPS':'HTTPS',r.url]]});
    }
    const morrow=(data?.docker?.containers||[]).some(c=>c.name==='morrow-edge'&&c.state==='running');
    if(morrow)out.push({name:'MorrowChat',sub:'Public website',links:[['Open','https://morrowchat.eu.cc/']]});
    for(const c of d?.connections||[]){
      try{
        const u=new URL(c.url);
        if(['ssh:','smb:'].includes(u.protocol)&&hosts.includes(u.hostname)){
          let item=out.find(x=>x.name===c.name);
          if(!item){item={name:c.name,sub:'Opens an installed app',links:[]};out.push(item)}
          item.links.push([c.label,u.href]);
        }
      }catch(_){}
    }
    return out;
  }
  function servicePanel(d) {
    const items=services(d);
    return '<section class="panel" id="services"><div class="panel-head"><div><h2>Services</h2><p class="sub">Detected web interfaces and links</p></div>'+
      pill(fresh(d,100)?items.length+' links groups':'Inventory stale',fresh(d,100)?'good':'warn')+'</div>'+
      '<div class="grid services">'+(items.length?items.map(s=>{
        const main=s.links[0],rest=s.links.slice(1);
        return '<article class="service"><a class="service-main" href="'+esc(main[1])+'" target="_blank" rel="noopener noreferrer" title="'+esc(s.name)+'"><span>'+esc(s.name)+'</span><b>↗</b></a>'+
          '<p class="sub">'+esc(s.sub)+'</p><div class="service-links"><a href="'+esc(main[1])+'" target="_blank" rel="noopener noreferrer">'+esc(main[0])+' ↗</a>'+
          rest.map(([label,url])=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>').join('')+'</div></article>';
      }).join(''):'<p class="muted">Waiting for service discovery.</p>')+'</div>'+
      details('containers','Container details',list((data.docker?.containers||[]).map(c=>[c.name,c.state+' · '+(c.health==='healthy'?'healthy':c.image)])))+
      details('listeners','Other TCP listeners',list((d?.other_listeners||[]).map(x=>[x.port,x.process])))+'</section>';
  }
  function render() {
    if(!data)return;
    const s=data.stats,n=data.network,d=data.discovery,smart=data.smart,ok=fresh(s),net=fresh(n),drives=Object.values(smart?.drives||{});
    const cpu=ok?s.cpu||{}:{},ram=ok?s.memory||{}:{},disk=ok?s.disk||{}:{},st=data.stress||{};
    const routes=routeLinks(d),publicWeb=routes.find(r=>r.port===8080&&r.path==='/');
    const remote=$('remote-link');
    if(publicWeb){const base=new URL(publicWeb.url);base.pathname='/nas/';remote.href=base.href;remote.textContent=publicWeb.public?'Public HTTPS ↗':'Tailnet HTTPS ↗';remote.hidden=false}
    else remote.hidden=true;
    $('live').className='live '+(ok?'':'warn');$('live').innerHTML='<i></i>'+(ok?'Live data':'Data stale');
    $('subtitle').textContent=(ok?s.hostname||'NAS':'NAS')+' · '+(ok?'Updated '+new Date(s.updated_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Monitoring unavailable');
    const metrics='<div class="grid metrics">'+
      metric('cpu','CPU',pct(cpu.usage_percent),'Load '+(cpu.load_1m??'—'),cpu.usage_percent??null,
        list([['1 min',cpu.load_1m],['5 min',cpu.load_5m],['15 min',cpu.load_15m]])+
        '<button class="button" data-action="'+(st.status==='running'?'stop':'test')+'">'+(st.status==='running'?'Stop test':'CPU stress test')+'</button>')+
      metric('ram','Memory',pct(ram.usage_percent),bytes(ram.used)+' / '+bytes(ram.total),ram.usage_percent??null,
        list([['Used',bytes(ram.used)],['Available',bytes(ram.available)],['Total',bytes(ram.total)],['Swap used',bytes(s?.swap?.used)]]))+
      metric('disk','NAS storage',pct(disk.usage_percent),bytes(disk.used)+' / '+bytes(disk.total),disk.usage_percent??null,
        list([['Volume',disk.path],['Used',bytes(disk.used)],['Free',bytes(disk.free)],['Total',bytes(disk.total)]]))+
      metric('uptime','Uptime',ok?uptime(s.uptime_seconds):'—','Since last boot',null,list([['Host',s?.hostname],['Uptime',ok?uptime(s.uptime_seconds):'—']]))+'</div>';
    const system='<div class="grid two"><section class="panel"><div class="panel-head"><div><h2>System activity</h2><p class="sub">Recent browser samples</p></div></div>'+chart('activity')+'</section>'+
      '<section class="panel" id="storage"><div class="panel-head"><div><h2>Drive health</h2><p class="sub">SMART · '+(fresh(smart,900)?'Updated automatically':'Data stale')+'</p></div></div>'+
      (drives.length?drives.map((v,i)=>{
        const kind=!fresh(smart,900)?'warn':v.status==='healthy'?'good':v.status==='critical'?'bad':'warn';
        const body=list([['Device',v.device],['Capacity',bytes(v.capacity_bytes)],['Temperature',v.temperature_c==null?'—':v.temperature_c+'°C'],
          ['Power-on hours',v.power_on_hours],['SMART',v.smart_passed===true?'Passed':v.smart_passed===false?'Failed':'Unknown'],
          ['Reallocated sectors',v.reallocated_sectors],['Pending sectors',v.pending_sectors],['CRC errors',v.udma_crc_errors]])+
          [...(v.critical_alerts||[]),...(v.warnings||[])].map(w=>'<p class="notice">'+esc(w)+'</p>').join('');
        return '<details class="inline-details" data-key="drive-'+esc(v.device||i)+'"><summary><span class="truncate" title="'+esc(v.model)+'">'+esc(v.label||v.model)+'</span>'+pill(v.status||'Unknown',kind)+'</summary>'+body+'</details>';
      }).join(''):'<p class="muted">No drive data available.</p>')+'</section></div>';
    const network='<section class="panel" id="network"><div class="panel-head"><div><h2>Network</h2><p class="sub">'+esc(net?(n.interface?.type||'Network')+' · '+(n.interface?.ipv4||'—'):'Data stale')+'</p></div>'+
      pill(net&&n.internet?.reachable?'Online':'Unknown',net&&n.internet?.reachable?'good':'neutral')+'</div>'+
      '<div class="grid two"><div>'+chart('traffic',true)+'</div><div>'+
      details('network-info','Connection details',list([['Interface',n?.interface?.name],['Local IP',n?.interface?.ipv4],['Wi-Fi',n?.wifi?.ssid],['Gateway',n?.gateway?.address],
        ['Tailscale',n?.tailscale?.state],['Tailnet IP',d?.tail_ip||n?.tailscale?.ipv4],['DNS name',d?.tail_dns||n?.tailscale?.dns_name],
        ['Download',net&&num(n?.speed?.download_mbps)!==null?n.speed.download_mbps+' Mbps':'—'],['Upload',net&&num(n?.speed?.upload_mbps)!==null?n.speed.upload_mbps+' Mbps':'—']]))+
      details('website-check','Website check', (probe?list([['Domain',probe.host],['DNS',(probe.addresses||[]).join(', ')],['HTTPS',probe.checks?.https],['HTTP',probe.checks?.http]]):'<p class="sub">Check MorrowChat from the NAS.</p>')+'<button class="button" data-action="probe">Run check</button>')+
      '</div></div></section>';
    const open=new Set(Array.from(document.querySelectorAll('details[data-key][open]')).map(x=>x.dataset.key));
    $('dashboard').innerHTML=metrics+system+network+servicePanel(d);
    document.querySelectorAll('details[data-key]').forEach(x=>{if(open.has(x.dataset.key))x.open=true});
    drawCharts();
  }
  function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').classList.remove('show'),3500)}
  async function refresh(){
    if(loading)return;loading=true;
    try{
      const r=await fetch('api.php',{cache:'no-store'});if(r.status===401){location.href='login.php';return}if(!r.ok)throw Error();
      data=await r.json();record(data);
      if(!$('test-dialog').open)render();
    }catch(_){$('live').className='live bad';$('live').innerHTML='<i></i>Disconnected'}
    finally{loading=false}
  }
  async function action(a,duration){
    try{
      const r=await fetch('api.php',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':document.querySelector('meta[name="csrf-token"]').content},body:JSON.stringify({action:a,duration})});
      if(r.status===401){location.href='login.php';return}
      const v=await r.json();if(!r.ok)throw Error(v.error||'Request failed');
      if(v.probe)probe=v.probe;if(v.stress&&data)data.stress=v.stress;
      toast(a==='probe'?'Website check complete':a==='start'?'Test started':'Test stopped');render();await refresh();
    }catch(e){toast(e.message||'Request failed')}
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-action]');if(!b)return;
    if(b.dataset.action==='test')$('test-dialog').showModal();
    if(b.dataset.action==='stop')action('stop');
    if(b.dataset.action==='probe'){b.disabled=true;b.textContent='Checking…';action('probe').finally(()=>{b.disabled=false;b.textContent='Run check'})}
  });
  $('cancel-test').onclick=()=>$('test-dialog').close();
  $('start-test').onclick=()=>{const v=Number($('duration').value);$('test-dialog').close();action('start',v)};
  window.addEventListener('resize',drawCharts);refresh();setInterval(refresh,15000);
})();
