import {bookings,change,clean,dateKey,parseDate,validDate,slotId,backupRows,restore,availableImports,starts,turnMinutes,durationOf,overlaps,defaultPayment} from './store.js';

const el = id => document.getElementById(id);
const paymentOptions = el('booking-form').elements.namedItem('payment');
// Safari can allow pinch gestures even with a fixed viewport scale.
if (window.matchMedia('(pointer: coarse)').matches) {
  const stopPinch = event => event.preventDefault();
  document.addEventListener('gesturestart', stopPinch, {passive:false});
  document.addEventListener('gesturechange', stopPinch, {passive:false});
}
const dayNames = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
const fmt = (date,options) => date.toLocaleDateString('es-CL',options);
const capital = s => s.charAt(0).toUpperCase()+s.slice(1);
function time(hour) {
  const minutes = Math.round(hour * 60) % 1440;
  return [Math.floor(minutes / 60),minutes % 60].map(n=>String(n).padStart(2,'0')).join(':');
}
const addDays = (d,n) => { const copy = new Date(d); copy.setDate(copy.getDate()+n); return copy; };
const make = (tag,txt) => { const node=document.createElement(tag); node.textContent=txt; return node; };
const receipts = 'BroadcastChannel' in window ? new BroadcastChannel('padel:'+new URL('./',location.href).pathname) : null;
let selected = dateKey(new Date()), current = new Map(), edit, pending, backupFile;
let generation = 0, toastTimer;
const currentDate = () => parseDate(selected);
function toast(text) {
  clearTimeout(toastTimer); el('toast').textContent=text; el('toast').hidden=false;
  toastTimer=setTimeout(()=>{el('toast').hidden=true;},2800);
}
function notice(message) {
  el('failure').textContent = message;
  el('failure').hidden = !message;
}
function pick(date) {
  if (!validDate(date)) return;
  selected = date; render();
}
function showCalendar() {
  const d=currentDate(), today=dateKey(new Date()), monday=addDays(d,-((d.getDay()+6)%7));
  el('jump').value=selected;
  el('month').textContent=capital(fmt(d,{month:'long',year:'numeric'}));
  el('heading').textContent=capital(fmt(d,{weekday:'long',day:'numeric',month:'long'}));
  const buttons=dayNames.map((label,i)=>{
    const day=addDays(monday,i), key=dateKey(day), btn=make('button','');
    btn.type='button'; btn.className='day'; btn.disabled=!validDate(key);
    btn.setAttribute('aria-label',fmt(day,{dateStyle:'full'}));
    btn.setAttribute('aria-pressed',String(key===selected));
    if (key===today) btn.setAttribute('aria-current','date');
    btn.append(make('span',label),make('strong',String(day.getDate())));
    btn.onclick=()=>pick(key); return btn;
  });
  el('days').replaceChildren(...buttons);
}
function drawGrid() {
  const rows=[];
  const previous=[...current.values()].filter(row=>durationOf(row)===60).sort((a,b)=>a.hour-b.hour || a.court-b.court);
  const legacyButtons=previous.map(row=>{
    const button=make('button',time(row.hour)+' · Cancha '+row.court+' · '+row.name);
    button.dataset.payment=row.payment ?? defaultPayment;
    if (button.dataset.payment !== 'Pendiente') button.append(make('small',button.dataset.payment));
    button.type='button';button.onclick=()=>openBooking(row.hour,row.court,row);
    return button;
  });
  el('legacy-list').replaceChildren(...legacyButtons);
  el('legacy').hidden=previous.length===0;
  let free=0;
  for(const hour of starts){
    const tr=make('tr',''), th=make('th',time(hour));
    th.scope='row'; tr.append(th);
    for(let court=1;court<=3;court++){
      const td=make('td',''), row=current.get(slotId(selected,hour,court));
      const held=previous.filter(old=>overlaps(old,{date:selected,hour,court,duration:turnMinutes}));
      const occupied=Boolean(row || held.length);
      if(!occupied)free++;
      const label=held.length ? 'Reserva anterior' : (row?.name ?? '+');
      const button=make('button',label);
      button.type='button'; button.className=occupied ? 'slot booked' : 'slot';
      const reservation=held.length ? held[0] : row;
      let description=occupied ? label : 'libre';
      if (reservation && held.length <= 1) {
        const payment=reservation.payment ?? defaultPayment;
        td.dataset.payment=payment;
        if (payment !== 'Pendiente') button.append(make('small',payment));
        description+=', '+payment;
      }
      button.setAttribute('aria-label','Cancha '+court+', '+time(hour)+', '+description);
      button.onclick=()=>{
        if(held.length===1) openBooking(held[0].hour,court,held[0]);
        else if(held.length) el('legacy').scrollIntoView({block:'center'});
        else openBooking(hour,court,row);
      };
      td.append(button); tr.append(td);
    }
    rows.push(tr);
  }
  el('grid').replaceChildren(...rows);
  el('count').textContent=current.size+(current.size===1?' reserva':' reservas')+' · '+free+(free===1?' turno libre':' turnos libres');
}
async function render() {
  const turn=++generation, key=selected;
  showCalendar(); el('grid').replaceChildren(); el('legacy').hidden=true; el('count').textContent='Cargando turnos…';
  try {
    const rows=await bookings(key);
    if(turn!==generation)return;
    current=new Map(rows.map(r=>[r.id,r])); drawGrid(); notice('');
  } catch {
    if(turn!==generation)return;
    el('count').textContent='Agenda no disponible';
    notice('No se pudo leer la agenda en este dispositivo. Vuelve a abrirla en modo normal y comprueba el espacio disponible.');
  }
}
function openBooking(hour,court,row) {
  const duration=row ? durationOf(row) : turnMinutes;
  edit={date:selected,hour,court,duration,id:slotId(selected,hour,court),revision:row?.revision??null,note:row?.note??''};
  el('editor-title').textContent=row?'Editar reserva':'Nueva reserva';
  el('slot-info').textContent=capital(fmt(currentDate(),{weekday:'short',day:'numeric',month:'short',year:'numeric'}))+' · '+time(hour)+' · Cancha '+court;
  el('client').value=row?.name??'';
  paymentOptions.value=row?.payment ?? defaultPayment;
  el('editor-error').hidden=true; el('remove').hidden=!row;
  el('editor').showModal();
  if (!row) el('client').focus();
}
async function commit(remove=false) {
  if (!edit || el('save').disabled) return;
  const op={...edit};
  if (remove && !window.confirm('¿Cancelar esta reserva y dejar libre el turno?')) return;
  try {
    let row=null;
    if(!remove) {
      if(!el('client').value.trim()) throw new Error('Escribe el nombre del cliente.');
      row=clean({...op,name:el('client').value,payment:paymentOptions.value});
    }
    el('save').disabled=true; el('remove').disabled=true;
    await change(op.id,op.revision,row);
    if(el('editor').open)el('editor').close();
    receipts?.postMessage('cambio'); await render(); toast(remove?'Turno liberado':'Reserva guardada');
  } catch(e) {el('editor-error').textContent=e.message;el('editor-error').hidden=false;}
  finally {el('save').disabled=false;el('remove').disabled=false;}
}
el('previous').onclick=()=>pick(dateKey(addDays(currentDate(),-7)));
el('next').onclick=()=>pick(dateKey(addDays(currentDate(),7)));
el('today').onclick=()=>pick(dateKey(new Date()));
el('jump').onchange=e=>pick(e.target.value);
el('booking-form').onsubmit=e=>{e.preventDefault();commit();};
el('remove').onclick=()=>commit(true);
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
el('editor').onclose=()=>{edit=null;};
async function prepareExport() {
  backupFile=null; el('export').disabled=true;
  try {
    const rows=await bookings();
    const reservas=rows.map(({date,hour,court,name,note,duration=60,payment=defaultPayment})=>({date,hour,court,name,note,duration,payment}));
    const json=JSON.stringify({app:'agenda-padel',version:3,exportado:new Date().toISOString(),reservas},null,2);
    backupFile=new File([json],'reservas-padel-'+dateKey(new Date())+'.json',{type:'application/json'});
    el('export').disabled=false;
  } catch { el('backup-status').textContent='No se pudo preparar el respaldo.'; }
}
el('backups').onclick=()=>{
  el('backup-status').textContent=''; el('import-preview').hidden=true; pending=null;
  el('copies').showModal(); prepareExport();
};
el('export').onclick=async()=>{
  if(!backupFile)return;
  try{
    if(navigator.canShare?.({files:[backupFile]})) {
      await navigator.share({files:[backupFile],title:'Respaldo de reservas de pádel'});
    } else {
      const url=URL.createObjectURL(backupFile), a=document.createElement('a');
      a.href=url;a.download=backupFile.name;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
  } catch(e){if(e.name!=='AbortError')el('backup-status').textContent='No se pudo exportar el archivo. Inténtalo otra vez.';}
};
el('import').onclick=()=>{el('file').value='';el('file').click();};
el('file').onchange=async e=>{
  pending=null;el('import-preview').hidden=true;el('backup-status').textContent='';
  const file=e.target.files[0];if(!file)return;
  try {
    const rows=backupRows(await file.text());
    const added=availableImports(rows,await bookings()).length;
    el('import-summary').textContent='Turnos que se añadirán: '+added+'. Turnos ya ocupados: '+(rows.length-added)+'.';
    pending=rows;el('confirm-import').disabled=!added;el('import-preview').hidden=false;
  } catch(err){el('backup-status').textContent=err.message;}
};
el('confirm-import').onclick=async()=>{
  if(!pending)return;
  el('confirm-import').disabled=true;
  try {
    const n=await restore(pending);pending=null;el('import-preview').hidden=true;
    el('backup-status').textContent='Reservas añadidas: '+n+'.';
    receipts?.postMessage('cambio');await render();await prepareExport();
  } catch(e){el('backup-status').textContent=e.message;el('confirm-import').disabled=false;}
};
function refresh() {
  render();
  if(el('copies').open) prepareExport();
}
if(receipts) receipts.onmessage=refresh;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
window.addEventListener('pageshow',refresh);
render();
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{
  toast('No se pudo preparar el uso sin conexión.');
});
