// 作者：DBAA-LCT｜touch 交互逻辑
/* finesse · register=h5 · morph=A-app-shell · feedback=squeeze-tick-burst+stack+snap */
const app = document.querySelector('.app')
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
const entries = [
 {title:'练了么',icon:'🏋️',hint:'动一动，换个状态',done:false,note:''},
 {title:'学了么',icon:'📖',hint:'今天也读几页',done:false,note:''},
 {title:'喝水了么',icon:'💧',hint:'记得照顾自己',done:false,note:''},
 {title:'早睡了么',icon:'🌙',hint:'把夜晚留给休息',done:false,note:''}
]
const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>'
const list = document.querySelector('#habit-list')
entries.forEach((item,index) => {
 const row = document.createElement('div'); row.className='habit-row'
 row.innerHTML=`<span class="row-symbol" aria-hidden="true">${item.icon}</span><button class="row-title" data-note="${index}">${item.title}<small>${item.hint}</small></button><button class="done-button" data-complete="${index}" aria-label="打卡${item.title}"><span class="button-bg"></span><span class="button-label">打卡</span>${tick}${Array.from({length:6},(_,i)=>`<i class="spark" style="--angle:${i*60}deg"></i>`).join('')}</button>`
 list.appendChild(row)
})
const dateParts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date())
const part = name => Number(dateParts.find(p=>p.type===name).value)
const year=part('year'),month=part('month'),today=part('day')
document.querySelector('[data-date]').textContent=`${month} 月 ${today} 日`
const stack = document.querySelector('#stack')
entries.forEach((item,index)=>{
 const card=document.createElement('button');card.className='stack-card';card.style.setProperty('--i',index);card.style.setProperty('--z',index+1);card.dataset.stack=index
 card.innerHTML=`<div class="stack-head"><span>${item.title}</span><span>${String(index+1).padStart(2,'0')}</span></div><p>${item.hint} · 查看今天的记录 ↗</p>`
 card.setAttribute('aria-label',`展开收藏并查看${item.title}`)
 stack.appendChild(card)
})
const rail=document.querySelector('#snap-rail'),pager=document.querySelector('#pager')
entries.forEach((item,index)=>{
 const card=document.createElement('article');card.className='snap-card'+(index===0?' selected settled':'');card.dataset.index=index
 card.innerHTML=`<div class="card-top"><span>习惯记录</span><span>${String(index+1).padStart(2,'0')} / 04</span></div><h2>${item.title}</h2><p>${item.hint}</p><span class="draw-line" aria-hidden="true"></span>`
 rail.appendChild(card)
 const button=document.createElement('button');button.dataset.page=index;button.className=index===0?'selected':'';button.setAttribute('aria-label',`查看${item.title}的日历`);button.setAttribute('aria-pressed',String(index===0));pager.appendChild(button)
})
let selectedHabit=0, activeNote=-1, epoch=0, stackExpanded=false, settleTimer, scrollFrame,noticeTimer
const tasks=new Set()
function later(callback,ms){const token=setTimeout(()=>{tasks.delete(token);callback()},ms);tasks.add(token);return token}
function announce(text){clearTimeout(noticeTimer);document.querySelector('.announcement').textContent=text;noticeTimer=setTimeout(()=>document.querySelector('.announcement').textContent='',2000)}
function syncSummary(){
 const count=entries.filter(item=>item.done).length
 document.querySelector('[data-count]').textContent=count
 document.querySelector('.summary').classList.toggle('complete',count===4)
 document.querySelector('.ring .fill').style.strokeDashoffset=String(276.46*(1-count/4))
 document.querySelector('[data-summary-copy]').textContent=count===4?'今天的小事都完成了。':count===0?'小事一件件，日子一天天。':`完成了 ${count} 件，按自己的节奏来。`
 entries.forEach((item,index)=>{
  const button=list.querySelector(`[data-complete="${index}"]`)
  button.classList.toggle('completed',item.done)
  button.setAttribute('aria-label',item.done?`编辑${item.title}的随笔`:`打卡${item.title}`)
  list.querySelector(`[data-note="${index}"] small`).textContent=item.done?'今天已完成 · 轻点写随笔':item.hint
 })
 renderMonth()
}
function complete(index){
 const item=entries[index],button=list.querySelector(`[data-complete="${index}"]`)
 if(button.disabled)return
 if(item.done){openNote(index);return}
 if(reduceMotion.matches){item.done=true;syncSummary();announce('已打卡，可以轻点写随笔');return}
 const version=epoch
 button.disabled=true;button.setAttribute('aria-busy','true');button.classList.add('completed','finishing')
 later(()=>{if(version!==epoch)return;item.done=true;syncSummary()},360)
 later(()=>{if(version!==epoch)return;button.classList.remove('finishing');button.disabled=false;button.removeAttribute('aria-busy');announce('已打卡，可以轻点写随笔')},850)
}
function setStack(expanded){stackExpanded=expanded;stack.classList.toggle('expanded',expanded);document.querySelector('#expand').setAttribute('aria-expanded',String(expanded));document.querySelector('#expand').textContent=expanded?'收起 −':'展开 ＋';stack.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-label',expanded?`查看${entries[i].title}的随笔`:'展开收藏模块'))}
const dialog=document.querySelector('#note-dialog')
function openNote(index){
 if(!entries[index].done){announce('先完成打卡，再留一段随笔');return}
 activeNote=index;document.querySelector('#note-habit').textContent=entries[index].icon+' '+entries[index].title+' · 今天已完成'
 document.querySelector('#note-content').value=entries[index].note
 dialog.showModal()
}
function renderMonth(){
 document.querySelector('#month-title').textContent=`${year} 年 ${month} 月`
 document.querySelector('#calendar-habit').textContent=entries[selectedHabit].title
 const days=new Date(year,month,0).getDate(),offset=new Date(year,month-1,1).getDay()
 document.querySelector('#month').innerHTML=['日','一','二','三','四','五','六'].map(d=>`<small>${d}</small>`).join('')+'<span></span>'.repeat(offset)+Array.from({length:days},(_,i)=>`<span class="${i+1===today?'today':''} ${i+1===today&&entries[selectedHabit].done?'checked':''}">${i+1}</span>`).join('')
}
function currentIndex(){const center=rail.scrollLeft+rail.clientWidth/2;return [...rail.children].reduce((best,card,index)=>Math.abs(card.offsetLeft+card.offsetWidth/2-center)<Math.abs(rail.children[best].offsetLeft+rail.children[best].offsetWidth/2-center)?index:best,0)}
function selectCard(index,settled){
 selectedHabit=index
 ;[...rail.children].forEach((card,i)=>{card.classList.toggle('selected',i===index);card.classList.toggle('settled',settled&&i===index)})
 pager.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('selected',i===index);b.setAttribute('aria-pressed',String(i===index))})
 renderMonth()
}
function scrollToCard(index){const card=rail.children[index];rail.scrollTo({left:card.offsetLeft+card.offsetWidth/2-rail.clientWidth/2,behavior:reduceMotion.matches?'instant':'smooth'});if(reduceMotion.matches)selectCard(index,true)}
rail.addEventListener('scroll',()=>{
 clearTimeout(settleTimer)
 if(!scrollFrame)scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;selectCard(currentIndex(),false)})
 settleTimer=setTimeout(()=>selectCard(currentIndex(),true),160)
},{passive:true})
rail.addEventListener('scrollend',()=>{clearTimeout(settleTimer);selectCard(currentIndex(),true)},{passive:true})
rail.addEventListener('keydown',event=>{if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();scrollToCard(Math.max(0,Math.min(3,selectedHabit+(event.key==='ArrowRight'?1:-1))))}})
function switchTab(name){
 const keys=['today','calendar','profile'],index=keys.indexOf(name)
 document.querySelectorAll('.view').forEach(view=>view.hidden=view.id!==name)
 document.querySelectorAll('[data-tab]').forEach(button=>{const active=button.dataset.tab===name;button.classList.toggle('selected',active);if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')})
 document.querySelector('.tab-highlight').style.transform=`translateX(${index*100}%)`
 if(name==='calendar')requestAnimationFrame(()=>{scrollToCard(selectedHabit);selectCard(selectedHabit,true)})
}
app.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return
 if(button.dataset.complete!==undefined)complete(Number(button.dataset.complete))
 if(button.dataset.note!==undefined)openNote(Number(button.dataset.note))
 if(button.dataset.stack!==undefined){if(!stackExpanded)setStack(true);else openNote(Number(button.dataset.stack))}
 if(button.dataset.page!==undefined)scrollToCard(Number(button.dataset.page))
 if(button.dataset.tab)switchTab(button.dataset.tab)
})
document.querySelector('#expand').addEventListener('click',()=>setStack(!stackExpanded))
document.querySelector('#reset').addEventListener('click',()=>{
 epoch++;for(const timer of tasks)clearTimeout(timer);tasks.clear();entries.forEach(e=>{e.done=false;e.note=''})
 list.querySelectorAll('.done-button').forEach(button=>{button.classList.remove('finishing');button.disabled=false;button.removeAttribute('aria-busy')});syncSummary();announce('已重置，可再次体验')
})
document.querySelector('#close-note').addEventListener('click',()=>dialog.close())
document.querySelector('#save-note').addEventListener('click',()=>{entries[activeNote].note=document.querySelector('#note-content').value;dialog.close();announce('随笔已保存')})
document.querySelector('#undo').addEventListener('click',()=>{entries[activeNote].done=false;dialog.close();syncSummary();announce('已撤销打卡')})
document.querySelector('#save-profile').addEventListener('click',()=>{const input=document.querySelector('#nickname'),value=input.value.trim();if(!value){input.setAttribute('aria-invalid','true');document.querySelector('.save-feedback').textContent='填写昵称后再保存。';input.focus();return}input.removeAttribute('aria-invalid');document.querySelector('.profile-card h2').textContent=value;document.querySelector('.save-feedback').textContent='昵称已保存到本次原型。'})
syncSummary()
