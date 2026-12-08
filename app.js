import {clean,dateKey,parseDate,validDate,slotId,backupRows,availableImports,starts,turnMinutes,durationOf,overlaps,defaultPayment} from './store.js';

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
let selected = dateKey(new Date()), current = new Map(), edit, pending, backupFile;
let generation = 0, toastTimer;
let cloud, session, stopDay;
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

const agenda = el('agenda');
let swipeStart;
agenda.addEventListener('touchstart', event => {
  swipeStart = null;
  if (event.touches.length !== 1 || event.target.closest('.account-tools, input')) return;
  const touch = event.touches[0];
  swipeStart = {x:touch.clientX, y:touch.clientY, date:selected};
}, {passive:true});
agenda.addEventListener('touchcancel', () => { swipeStart = null; });
agenda.addEventListener('touchend', event => {
  const start = swipeStart;
  swipeStart = null;
  if (!start || event.touches.length || start.date !== selected || !session?.role) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - start.x;
  const dy = touch.clientY - start.y;
  if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
  // Consume the swipe so the slot under the finger does not open.
  event.preventDefault();
  pick(dateKey(addDays(currentDate(), dx < 0 ? 1 : -1)));
}, {passive:false});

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
function render() {
  stopDay?.();
  if (!session?.role) return;
  const turn=++generation, key=selected;
  showCalendar();
  el('grid').setAttribute('aria-busy','true');
  el('legacy').hidden=true;
  el('count').textContent='Cargando turnos…';
  stopDay = cloud.observe(key, rows => {
    if(turn!==generation)return;
    current=new Map(rows.map(r=>[r.id,r])); drawGrid(); notice('');
    el('grid').removeAttribute('aria-busy');
  }, () => {
    if(turn!==generation)return;
    el('count').textContent='Agenda no disponible';
    el('grid').replaceChildren();
    el('grid').removeAttribute('aria-busy');
    el('legacy').hidden=true;
    notice('No se pudo cargar la agenda compartida. Revisa tu conexión y vuelve a abrir la app.');
  });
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
  if (!edit || !session?.role || el('save').disabled) return;
  const op={...edit};
  const uid=session.user.uid;
  if (remove && !window.confirm('¿Cancelar esta reserva y dejar libre el turno?')) return;
  try {
    let row=null;
    if(!remove) {
      if(!el('client').value.trim()) throw new Error('Escribe el nombre del cliente.');
      row=clean({...op,name:el('client').value,payment:paymentOptions.value});
    }
    el('save').disabled=true; el('remove').disabled=true;
    await cloud.change(op.id,op.revision,row);
    if(session?.user.uid!==uid)return;
    if(el('editor').open)el('editor').close();
    toast(remove?'Turno liberado':'Reserva guardada');
  } catch(e) {
    el('editor-error').textContent=cloudMessage(e);
    el('editor-error').hidden=false;
  }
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
  if (!session?.role) return;
  const uid=session?.user.uid;
  try {
    const rows=await cloud.bookings();
    if (session?.user.uid!==uid || !session.role) return;
    const reservas=rows.map(({date,hour,court,name,note,duration=60,payment=defaultPayment})=>({date,hour,court,name,note,duration,payment}));
    const json=JSON.stringify({app:'agenda-padel',version:3,exportado:new Date().toISOString(),reservas},null,2);
    backupFile=new File([json],'reservas-padel-'+dateKey(new Date())+'.json',{type:'application/json'});
    el('export').disabled=false;
  } catch { el('backup-status').textContent='No se pudo preparar el respaldo.'; }
}
el('backups').onclick=()=>{
  if (!session?.role) return;
  el('backup-status').textContent=''; el('import-preview').hidden=true; pending=null;
  el('copies').showModal(); prepareExport();
};
el('export').onclick=async()=>{
  if(!backupFile || !session?.role)return;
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
  const file=e.target.files[0];if(!file || !session?.role)return;
  const uid=session.user.uid;
  try {
    const rows=backupRows(await file.text());
    const added=availableImports(rows,await cloud.bookings()).length;
    if (session?.user.uid!==uid || !session.role) return;
    el('import-summary').textContent='Turnos que se añadirán: '+added+'. Turnos ya ocupados: '+(rows.length-added)+'.';
    pending=rows;el('confirm-import').disabled=!added;el('import-preview').hidden=false;
  } catch(err){el('backup-status').textContent=err.message;}
};
el('confirm-import').onclick=async()=>{
  if(!pending || !session?.role)return;
  const uid=session.user.uid;
  el('confirm-import').disabled=true;
  try {
    const n=await cloud.restore(pending);
    if (session?.user.uid!==uid || !session.role) return;
    pending=null;el('import-preview').hidden=true;
    el('backup-status').textContent='Reservas añadidas: '+n+'.';
    await prepareExport();
  } catch(e){el('backup-status').textContent=cloudMessage(e);el('confirm-import').disabled=false;}
};

function cloudMessage(error) {
  if (!navigator.onLine || error.code==='unavailable') return 'La agenda compartida necesita conexión. Vuelve a intentarlo al conectarte.';
  if (error.code==='permission-denied') return 'Tu cuenta no tiene permiso para hacer este cambio.';
  if (error.code) return 'No se pudo completar el cambio. Vuelve a intentarlo.';
  return error.message;
}

const actions = {reserva:'Creó una reserva', edicion:'Editó una reserva', cancelacion:'Canceló una reserva', importacion:'Importó reservas'};
el('history').onclick=async()=>{
  const uid=session?.user.uid;
  el('history-list').replaceChildren();
  el('history-status').textContent='Cargando actividad…';
  el('history-dialog').showModal();
  try {
    const events=await cloud.activity();
    if (session?.user.uid!==uid || session.role!=='admin') return;
    const items=events.map(({fecha,accion,correo,instante,turno,cantidad})=>{
      const [hour,court]=turno?.split('-') ?? [];
      const detail=turno ? time(Number(hour))+' · Cancha '+court : cantidad+' reservas';
      const description=fmt(parseDate(fecha),{dateStyle:'short'})+' · '+detail;
      const item=make('li', actions[accion]+' · '+description);
      item.append(make('small',correo+' · '+instante.toDate().toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'})));
      return item;
    });
    el('history-list').replaceChildren(...items);
    el('history-status').textContent=items.length ? '' : 'Todavía no hay cambios registrados.';
  } catch(error) { el('history-status').textContent=cloudMessage(error); }
};

function setAccess(next) {
  if (session && next?.user.uid===session.user.uid && (next.role===undefined || next.role===session.role)) return;
  const changedUser=session?.user.uid!==next?.user.uid;
  session=next;
  const allowed=Boolean(session?.role);
  el('agenda').hidden=!allowed;
  el('sign-in').hidden=allowed;
  el('google').hidden=Boolean(session);
  el('switch-account').hidden=!session;
  el('backups').hidden=!allowed;
  el('history').hidden=session?.role!=='admin';
  el('access-status').textContent=!session ? 'Usa la cuenta de Google que tiene acceso a XTREME PÁDEL.' :
    session.role===undefined ? 'Comprobando el acceso a la agenda…' : 'Esta cuenta no tiene acceso a la agenda.';
  if (session?.role!=='admin' || changedUser) {
    if (el('history-dialog').open) el('history-dialog').close();
    el('history-list').replaceChildren();
  }
  if (!allowed || changedUser) {
    if (el('copies').open) el('copies').close();
    pending=null;
    backupFile=null;
  }
  if (allowed) {
    render();
  } else {
    generation++;
    stopDay?.();
    current.clear();
    for (const name of ['grid','legacy-list']) el(name).replaceChildren();
    if(el('editor').open)el('editor').close();
  }
}

async function start() {
  try {
    cloud=await import('./cloud.js');
    el('google').onclick=async()=>{
      el('google').disabled=true;
      try { await cloud.login(); }
      catch(error) {
        const messages={
          'auth/popup-closed-by-user':'Se cerró la ventana de Google. Toca el botón para volver a abrirla.',
          'auth/popup-blocked':'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes y vuelve a intentarlo.',
          'auth/unauthorized-domain':'Falta autorizar el dominio de la app en Firebase.',
          'auth/operation-not-allowed':'El acceso con Google todavía no está habilitado en Firebase.'
        };
        el('access-status').textContent=messages[error.code] ?? 'No se pudo iniciar sesión con Google. Revisa tu conexión e inténtalo de nuevo.';
      } finally { el('google').disabled=false; }
    };
    const logout=()=>cloud.logout().catch(()=>toast('No se pudo cerrar la sesión. Inténtalo de nuevo.'));
    el('sign-out').onclick=logout;
    el('switch-account').onclick=logout;
    await cloud.connect(setAccess, ()=>{
      el('access-status').textContent='No se pudo comprobar el acceso. Revisa tu conexión y vuelve a abrir la app.';
    });
  } catch {
    el('access-status').textContent='No se pudo preparar el acceso con Google. Revisa tu conexión y vuelve a abrir la app.';
  }
}
window.addEventListener('offline',()=>notice('Sin conexión. Los cambios requieren conexión a internet.'));
window.addEventListener('online',()=>{ if(session?.role)render(); });
start();
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{
  toast('No se pudo preparar la instalación de la app.');
});
