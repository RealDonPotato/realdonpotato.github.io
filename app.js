(() => {
  const TOTAL = 195;
  const ALIASES = new Map(Object.entries({
    'united states of america':['usa','us','united states','america'], 'united kingdom':['uk','great britain','britain','england'],
    'russia':['russian federation'], 'south korea':['republic of korea','korea south'], 'north korea':['democratic peoples republic of korea','korea north','dprk'],
    'iran':['islamic republic of iran'], 'syria':['syrian arab republic'], 'laos':['lao peoples democratic republic'], 'moldova':['republic of moldova'],
    'tanzania':['united republic of tanzania'], 'bolivia':['plurinational state of bolivia'], 'venezuela':['bolivarian republic of venezuela'],
    'brunei':['brunei darussalam'], 'vietnam':['viet nam'], 'czechia':['czech republic'], 'ivory coast':['cote divoire','cote d ivoire'],
    'cape verde':['cabo verde'], 'eswatini':['swaziland'], 'north macedonia':['macedonia'], 'turkey':['turkiye'], 'the netherlands':['holland','netherlands'],
    'bahamas':['the bahamas'], 'gambia':['the gambia'], 'uae':['united arab emirates'], 'micronesia':['federated states of micronesia'],
    'vatican city':['holy see','vatican'], 'congo':['republic of the congo','republic of congo'], 'democratic republic of the congo':['dr congo','drc','congo kinshasa'],
    'east timor':['timor leste'], 'myanmar':['burma'], 'egypt':['arab republic of egypt'], 'palestine':['state of palestine'],
    'switzerland':['swiss confederation'], 'antarctica':[]
  }));
  const $ = id => document.getElementById(id);
  const views = {start:$('startView'),game:$('gameView'),results:$('resultsView')};
  let mode='timed', countries=[], byKey=new Map(), found=new Set(), seconds=180, tick=null, active=false, paused=false, cameraToken=0, typeTimer=null, projection=null, path=null, svg=null, land=null, rotation=[-18,-18], scale=220, drag=null, timerExpired=false, missedOnly=null, sound=true;
  const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  const aliasNorm = new Map();
  function register(country){
    const forms=[country.name, ...(country.altNames||[]), ...(ALIASES.get(normalize(country.name))||[])];
    for(const form of forms){ const key=normalize(form); if(key && !aliasNorm.has(key)) aliasNorm.set(key,country); }
  }
  const editDistance=(a,b)=>{let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=row;}return prev[b.length];};
  function resolve(raw){const key=normalize(raw);if(!key)return null;if(aliasNorm.has(key))return {country:aliasNorm.get(key),exact:true};const candidates=new Map();for(const [form,c] of aliasNorm){if(Math.abs(form.length-key.length)>(key.length<7?1:2))continue;const d=editDistance(form,key),limit=key.length<7?1:2;if(d<=limit){const old=candidates.get(c.id);if(!old||d<old.d)candidates.set(c.id,{country:c,d});}}if(candidates.size!==1)return null;return {country:[...candidates.values()][0].country,exact:false};}
  async function loadMap(){
    try{
      const base='https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m';
      const [topoRes,namesRes]=await Promise.all([fetch(base+'.json'),fetch(base+'.tsv')]);if(!topoRes.ok||!namesRes.ok)throw new Error('Atlas data unavailable');
      const topo=await topoRes.json(), rows=(await namesRes.text()).trim().split(/\r?\n/).slice(1).map(l=>l.split('\t'));
      const nameMap=new Map(rows.map(([id,name])=>[String(id).padStart(3,'0'),name]));
      const features=topojson.feature(topo,topo.objects.countries).features;
      countries=features.map(f=>{let id=String(f.id).padStart(3,'0'),name=nameMap.get(id);if(!name)return null;return {id,name,feature:f};}).filter(Boolean);
      // The reference answer set is the 193 UN members plus Palestine and Vatican City.
      const excluded=new Set(['010','016','074','086','158','162','166','175','239','260','316','344','383','446','474','500','530','531','534','535','540','570','574','580','581','612','630','638','652','654','660','663','666','744','772','796','850','876']);
      countries=countries.filter(c=>!excluded.has(c.id));
      countries.forEach(register);
      document.querySelectorAll('.progress-numbers').forEach(el=>el.innerHTML=`<b id="score">0</b><span> / ${countries.length}</span>`);
      drawGlobe();
    }catch(err){console.error(err);$('inputHint').textContent='The atlas could not load. Check your connection and reload.';$('startBtn').disabled=true;$('startBtn').style.opacity='.5';}
  }
  function drawGlobe(){svg=d3.select('#globe');projection=d3.geoOrthographic().translate([380,310]).scale(scale).clipAngle(90).precision(.2);path=d3.geoPath(projection);svg.append('circle').attr('class','ocean').attr('cx',380).attr('cy',310).attr('r',scale);land=svg.append('g').selectAll('path').data(countries).join('path').attr('class','country').attr('data-id',d=>d.id).attr('d',d=>path(d.feature));svg.append('circle').attr('class','globe-outline').attr('cx',380).attr('cy',310).attr('r',scale);updateGlobe();
    svg.on('pointerdown',(event)=>{drag={x:event.clientX,y:event.clientY,rotation:projection.rotate(),moved:false};svg.node().setPointerCapture(event.pointerId);});svg.on('pointermove',(event)=>{if(!drag)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(drag.moved){projection.rotate([drag.rotation[0]+dx*.35,Math.max(-80,Math.min(80,drag.rotation[1]-dy*.35))]);updateGlobe();}});svg.on('pointerup',()=>{drag=null;});
  }
  function updateGlobe(){if(!land)return;projection.scale(scale).rotate(rotation);land.attr('d',d=>path(d.feature)).classed('found',d=>found.has(d.id));svg.select('.ocean').attr('r',scale);svg.select('.globe-outline').attr('r',scale);}
  function setView(which){Object.values(views).forEach(v=>v.classList.add('hidden'));views[which].classList.remove('hidden');}
  function startRound(practice=false,subset=null){clearInterval(tick);clearTimeout(typeTimer);mode=practice?'practice':'timed';missedOnly=subset;found.clear();seconds=180;active=true;paused=false;timerExpired=false;cameraToken++;rotation=[-18,-18];scale=220;setView('game');$('modeLabel').textContent=practice?'PRACTICE MODE':'TIMED CHALLENGE';$('timerBlock').classList.toggle('hidden',practice);$('practiceStat').classList.toggle('hidden',!practice);$('score').textContent='0';$('foundStat').textContent='0';$('progressFill').style.width='0%';$('recentList').innerHTML='<span class="empty-recent">Your discoveries will appear here.</span>';if(subset){$('roundEyebrow').textContent='MISSED SET';$('progress-numbers').innerHTML='<b id="score">0</b><span> / '+subset.length+'</span>';}else{$('roundEyebrow').textContent='ROUND 01';$('progress-numbers').innerHTML='<b id="score">0</b><span> / '+countries.length+'</span>';}updateGlobe();$('guessInput').value='';$('guessInput').focus();if(!practice){renderTimer();tick=setInterval(()=>{if(!active||paused)return;seconds--;renderTimer();if(seconds<=0){clearInterval(tick);finishRound(true);}},1000);}}
  function renderTimer(){$('timer').textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;$('timer').classList.toggle('urgent',seconds<=30);}
  function inputChanged(){clearTimeout(typeTimer);const raw=$('guessInput').value;if(normalize(raw).length<3)return;const match=resolve(raw);if(match&&match.exact)typeTimer=setTimeout(()=>{if(active&&!paused&&resolve($('guessInput').value)?.country.id===match.country.id)accept(match.country);},420);}
  function submitGuess(){const raw=$('guessInput').value,match=resolve(raw);if(!match)return;accept(match.country);}
  function accept(country){if(!active||paused||found.has(country.id))return;found.add(country.id);$('guessInput').value='';clearTimeout(typeTimer);updateScore();updateGlobe();const list=$('recentList');if(list.querySelector('.empty-recent'))list.innerHTML='';const chip=document.createElement('span');chip.className='recent-chip';chip.textContent=country.name;list.prepend(chip);$('inputHint').textContent='Nice find. Keep going!';const toast=$('focusToast');toast.textContent=`✳  ${country.name}  ·  FOUND`;toast.classList.add('show');focusCountry(country);if(found.size>=(missedOnly?missedOnly.length:countries.length)){setTimeout(()=>finishRound(false),1400);} }
  function updateScore(){const score=found.size,total=missedOnly?missedOnly.length:countries.length;$('score').textContent=score;$('foundStat').textContent=score;$('progressFill').style.width=`${Math.min(100,score/total*100)}%`;}
  function focusCountry(country){const token=++cameraToken,center=d3.geoCentroid(country.feature),target=[-center[0],-center[1]];const fromRot=rotation.slice(),fromScale=scale;const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;const begin=performance.now(),duration=630;function animate(now){if(token!==cameraToken)return;const t=Math.min(1,(now-begin)/duration),e=ease(t);rotation=[fromRot[0]+(target[0]-fromRot[0])*e,fromRot[1]+(target[1]-fromRot[1])*e];scale=fromScale+(300-fromScale)*e;updateGlobe();if(t<1)requestAnimationFrame(animate);else{const p=land.filter(d=>d.id===country.id);p.classed('pending',true);setTimeout(()=>{if(token!==cameraToken)return;p.classed('pending',false);$('focusToast').classList.remove('show');const backStart=performance.now();function back(now2){if(token!==cameraToken)return;const u=Math.min(1,(now2-backStart)/620),v=ease(u);rotation=[target[0]+(-18-target[0])*v,target[1]+(-18-target[1])*v];scale=300+(220-300)*v;updateGlobe();if(u<1)requestAnimationFrame(back);}requestAnimationFrame(back);},500);}}
    requestAnimationFrame(animate);
  }
  function finishRound(timeUp=false){if(!active)return;active=false;paused=false;clearInterval(tick);clearTimeout(typeTimer);cameraToken++;$('pauseOverlay').classList.add('hidden');setView('results');const score=found.size,total=missedOnly?missedOnly.length:countries.length,percent=Math.round(score/total*100),missed=(missedOnly?missedOnly.map(id=>countries.find(c=>c.id===id)).filter(Boolean):countries).filter(c=>!found.has(c.id));$('resultMode').textContent=mode==='practice'?'PRACTICE MODE':'TIMED CHALLENGE';$('finalScore').textContent=score;$('coveragePercent').textContent=percent+'%';$('coverageFill').style.width=percent+'%';$('missedCount').textContent=missed.length;$('resultMessage').textContent=score===total?'Every country found. What a trip.':timeUp?'Time is up. There’s always more to discover.':`${score} countries found. A lovely trip around the globe.`;const list=$('missedList');list.innerHTML='';missed.forEach(c=>{const el=document.createElement('span');el.className='missed-chip';el.textContent=c.name;list.append(el);});$('showMissed').textContent='SHOW ALL ↓';$('showMissed').dataset.expanded='false';}
  function togglePause(){if(!active||mode==='practice')return;paused=!paused;$('pauseOverlay').classList.toggle('hidden',!paused);if(paused){cameraToken++;$('focusToast').classList.remove('show');}else{$('guessInput').focus();}}
  document.querySelectorAll('.mode-card').forEach(btn=>btn.addEventListener('click',()=>{mode=btn.dataset.mode;document.querySelectorAll('.mode-card').forEach(b=>b.classList.toggle('selected',b===btn));}));
  $('startBtn').addEventListener('click',()=>startRound(mode==='practice'));
  $('guessInput').addEventListener('input',inputChanged);$('guessInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submitGuess();}});
  $('pauseBtn').addEventListener('click',togglePause);$('resumeBtn').addEventListener('click',togglePause);$('endBtn').addEventListener('click',()=>finishRound(false));
  $('retryBtn').addEventListener('click',()=>startRound(mode==='practice'));
  $('practiceMissedBtn').addEventListener('click',()=>{const ids=countries.filter(c=>!found.has(c.id)).map(c=>c.id);startRound(true,ids);});
  $('showMissed').addEventListener('click',()=>{const expanded=$('showMissed').dataset.expanded==='true';$('showMissed').dataset.expanded=String(!expanded);$('showMissed').textContent=expanded?'SHOW ALL ↓':'SHOW LESS ↑';$('missedList').style.maxHeight=expanded?'120px':'none';});
  $('clearRecent').addEventListener('click',()=>{$('recentList').innerHTML='<span class="empty-recent">Your discoveries will appear here.</span>';});
  $('soundToggle').addEventListener('click',()=>{sound=!sound;$('soundToggle').textContent=sound?'♫':'♪';$('soundToggle').title=sound?'Sound on':'Sound off';});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)togglePause();});
  loadMap();
})();

