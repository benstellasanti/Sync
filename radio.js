(() => {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'radio-collector-db-v1';
const SELECTION_KEY = 'radio-collector-last-selection-v1';
let radios = [], pointsGroups = [];
const fields = ['id','nombre','estado','ciudad','subgrupo','frecuencia','estilos','direccion','telefono','email','facebook','twitter','sitio_web','url_radiobox','lat','lon','ele','fecha','descripcion'];
const clean = s => String(s || '') .replace(/&nbsp;/gi,' ').replace(/&#91;/gi,'[').replace(/&#93;/gi,']').replace(/\s+/g,' ').trim();
const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const normUrl = s => { s=clean(s); return s && !/^https?:\/\//i.test(s) ? 'https://' + s : s; };
function extractRadioBoxUrl(...values){
 for(const value of values){
  const matches=String(value||'').match(/https?:\/\/(?:www\.)?onlineradiobox\.com\/[A-Za-z0-9._~%/-]*/ig)||[];
  if(matches.length){let url=matches[0].replace(/[.,;)\]]+$/,'');if(!url.endsWith('/'))url+='/';return url;}
 }
 return '';
}
let cityCatalog={};
function stateKey(value){const v=clean(value).toLocaleLowerCase('en-US');return Object.keys(cityCatalog).find(k=>k.toLocaleLowerCase('en-US')===v)||'';}
function setCityOptions(state,clear,selectedValue){const select=$('level2');if(!select)return;const key=stateKey(state);select.innerHTML='';const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=key?'Selecciona una ciudad de '+key:'Selecciona primero un estado…';select.append(placeholder);(cityCatalog[key]||[]).forEach(city=>{const option=document.createElement('option');option.value=city.toUpperCase();option.textContent=city.toUpperCase();select.append(option);});select.disabled=!key;if(clear)select.value='';else if(selectedValue){const wanted=clean(selectedValue).toLocaleLowerCase('en-US');let match=[...select.options].find(option=>option.value&&option.value.toLocaleLowerCase('en-US')===wanted);if(!match){match=document.createElement('option');match.value=clean(selectedValue).toUpperCase();match.textContent=clean(selectedValue).toUpperCase()+' (detectada)';select.append(match);}select.value=match.value;}}
function setStateFromValue(value,city){const key=stateKey(value);$('level1').value=key;setCityOptions(key,false,city);}
function rememberSelection(){const estado=clean($('level1').value),ciudad=clean($('level2').value);if(!estado||!ciudad){say('Selecciona un estado y una ciudad antes de recordar la selección.',true);return;}try{localStorage.setItem(SELECTION_KEY,JSON.stringify({estado,ciudad}));say('Selección recordada: '+estado.toUpperCase()+' · '+ciudad.toUpperCase());}catch(err){say('No se pudo recordar la selección: '+err.message,true);}}
function restoreSelection(){try{const saved=JSON.parse(localStorage.getItem(SELECTION_KEY)||'null');if(saved&&stateKey(saved.estado)){setStateFromValue(saved.estado,saved.ciudad);}}catch(err){console.warn('No se pudo recuperar la selección:',err);}}
function resolveCity(state,value){const key=stateKey(state),needle=clean(value).toLocaleLowerCase('en-US');return (cityCatalog[key]||[]).find(city=>city.toLocaleLowerCase('en-US')===needle)||clean(value);}
async function loadCityCatalog(){try{const response=await fetch('cities-us.json?v=20261220');if(!response.ok)throw Error('HTTP '+response.status);const data=await response.json();cityCatalog=data.states||{};const select=$('level1');Object.keys(cityCatalog).sort((a,b)=>a.localeCompare(b,'en')).forEach(state=>{const option=document.createElement('option');option.value=state;option.textContent=state.toUpperCase();select.append(option);});restoreSelection();}catch(err){console.error('No se pudo cargar el catálogo de ciudades:',err);say('No se pudo cargar la lista de ciudades. Puedes escribir el estado y la ciudad manualmente.',true);}}

function save(){ try{localStorage.setItem(KEY,JSON.stringify({radios,points_groups:pointsGroups}));}catch(e){say('No se pudo guardar: '+e.message,true);} render(); }
function load(){ try{const d=JSON.parse(localStorage.getItem(KEY)||'{}');radios=Array.isArray(d.radios)?d.radios:[];pointsGroups=Array.isArray(d.points_groups)?d.points_groups:[];}catch(e){radios=[];pointsGroups=[];} render(); }
function say(s,bad){$('message').textContent=s;$('message').style.color=bad?'#ff7777':'#42ed82';}
function duplicate(r){return radios.some(x=>(r.url_radiobox&&x.url_radiobox&&r.url_radiobox.toLowerCase()===x.url_radiobox.toLowerCase())||(!r.url_radiobox&&!x.url_radiobox&&clean(x.nombre).toLowerCase()===clean(r.nombre).toLowerCase()&&clean(x.ciudad).toLowerCase()===clean(r.ciudad).toLowerCase()));}
function parseText(raw){
 const lines=raw.split(/\r?\n/).map(clean).filter(Boolean), r={}; fields.forEach(k=>r[k]=k==='estilos'?[]:'');

 if(/(?:^|\s)Nombre\s*:/i.test(raw)){
  const labelMap={'nombre':'nombre','frecuencia':'frecuencia','dirección':'direccion','direccion':'direccion','teléfono':'telefono','telefono':'telefono','sitio web':'sitio_web','escuchar online':'url_radiobox','facebook':'facebook','twitter':'twitter','descripción':'descripcion','descripcion':'descripcion','e-mail':'email','email':'email'};
  const labelPattern=/(?:^|\s)(Nombre|Frecuencia|Dirección|Direccion|Teléfono|Telefono|Sitio web|Escuchar online|Facebook|Twitter|Descripción|Descripcion|E-mail|Email)\s*:/gi;
  const matches=[...raw.matchAll(labelPattern)];
  matches.forEach((m,i)=>{const start=m.index+m[0].length;const end=i+1<matches.length?matches[i+1].index:raw.length;const key=labelMap[m[1].toLowerCase()];let value=clean(raw.slice(start,end));if(key)r[key]=value;});
  ['sitio_web','url_radiobox','facebook','twitter'].forEach(k=>{if(r[k])r[k]=normUrl(r[k]);});
  const addressMatch=r.direccion.match(/,\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/i);
  if(addressMatch){const codes={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'District of Columbia'};r.estado=codes[addressMatch[1].toUpperCase()]||addressMatch[1].toUpperCase();}
  const cityMatch=r.direccion.match(/,\s*([^,]+),\s*[A-Z]{2}\s+\d{5}/i);if(cityMatch){const candidate=clean(cityMatch[1]);r.ciudad=/\d|\b(?:hwy|highway|us|road|rd|street|st|avenue|ave)\b/i.test(candidate)?candidate.split(/\s+/).slice(-1)[0]:candidate;}else{const fallback=r.direccion.match(/\s([A-Za-z][A-Za-z.'-]+),\s*[A-Z]{2}\s+\d{5}/i);if(fallback)r.ciudad=clean(fallback[1]);}
  r.lat='';r.lon='';r.estilos=[];r.id='radio-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
  return r;
 }

 const ignored=/^(atr[aá]s|info|los escuchantes|favoritos|escuchar|escuchar en|home)$/i;
 const useful=lines.filter(x=>!ignored.test(x)&&!/^\d+$/.test(x)&&!/^los estilos:/i.test(x));
 r.nombre=useful[0]||'';
 const freqLine=lines.find(x=>/\b\d+(?:[.,]\d+)?\s*(?:MHz|kHz)\b/i.test(x));
 if(freqLine){const m=freqLine.match(/(\d+(?:[.,]\d+)?)\s*(MHz|kHz)\s*,?\s*(FM|AM|DAB\+?)?/i);if(m)r.frecuencia=m[1].replace(',','.')+' '+m[2].toUpperCase()+(m[3]?' '+m[3].toUpperCase():'');const before=freqLine.split(',')[0];if(before&&before!==r.nombre)r.ciudad=clean(before);}
 const styles=lines.find(x=>/^los estilos:/i.test(x));if(styles)r.estilos=styles.split(':').slice(1).join(':').split(/[,;|]/).map(clean).filter(Boolean);
 const labels={'dirección':'direccion','direccion':'direccion','número de teléfono':'telefono','numero de telefono':'telefono','teléfono':'telefono','telefono':'telefono','e-mail':'email','email':'email','facebook':'facebook','sitio web':'sitio_web'};
 for(let i=0;i<lines.length;i++){const k=labels[lines[i].toLowerCase().replace(/:$/,'')];if(k&&lines[i+1])r[k]=k==='sitio_web'||k==='facebook'?normUrl(lines[i+1]):lines[i+1];}
 const inline=lines.join('\n');
 const m=inline.match(/https?:\/\/(?:www\.)?onlineradiobox\.com\/[^\s]+/i);if(m)r.url_radiobox=m[0].replace(/[.,);]+$/,'');
 const listen=inline.match(/Escuchar\s+(.+?)\s+-\s+(https?:\/\/\S+)/i);if(listen)r.nombre=r.nombre||clean(listen[1]);
 r.direccion=r.direccion||'';
 const addr=r.direccion.match(/,\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/i);
 if(addr){const codes={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'District of Columbia'};const code=addr[1].toUpperCase();r.estado=codes[code]||code;}
 r.lat='';r.lon='';
 r.descripcion=lines.map(x=>x.replace(/\s*Escuchar\s+.+?\s+-\s+https?:\/\/\S+.*$/i,'').trim()).filter(x=>x&&!ignored.test(x)&&!/^los estilos:/i.test(x)&&!/^escuchar\b/i.test(x)&&!Object.keys(labels).includes(x.toLowerCase())&&!/^\d+$/.test(x)&&!/^https?:\/\//i.test(x)).slice(-1).join(' ');
 r.id='radio-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
 return r;
}
function addRadio(r){if(!r.nombre)return false;if(duplicate(r))return false;radios.push(r);return true;}
function parseTextRecords(raw){const chunks=raw.split(/(?=\bNombre\s*:)/i).map(x=>x.trim()).filter(Boolean);return (chunks.length?chunks:[raw]).map(parseText).filter(r=>r.nombre);}
$('paste').addEventListener('input',()=>{const raw=$('paste').value;if(!raw.trim())return;try{const first=raw.split(/(?=\bNombre\s*:)/i)[0];const r=parseText(first);setStateFromValue(r.estado||'',r.ciudad||'');}catch(e){console.error(e);}});
$('level1').addEventListener('change',()=>setCityOptions($('level1').value,true));
$('remember').addEventListener('click',rememberSelection);
$('add').addEventListener('click',async()=>{const btn=$('add');try{const raw=$('paste').value.trim();if(!raw){say('Pega primero el texto de una ficha.',true);return;}const records=parseTextRecords(raw);if(!records.length){say('No pude detectar el nombre de la emisora.',true);return;}btn.disabled=true;let added=0,skipped=0,located=0;try{for(const r of records){r.estado=(clean($('level1').value)||r.estado).toUpperCase();r.ciudad=resolveCity(r.estado,$('level2').value||r.ciudad).toUpperCase();r.subgrupo=[r.estado,r.ciudad].filter(Boolean).join('/');if(duplicate(r)){skipped++;continue;}btn.textContent='Procesando '+(added+skipped+1)+' de '+records.length+'…';if(r.direccion){try{const point=await geocodeAddress(r.direccion,r.estado);if(point){r.lat=point.lat;r.lon=point.lon;located++;}}catch(err){console.warn('Geocodificación:',err);}}if(addRadio(r))added++;else skipped++;}if(added){$('paste').value='';save();}say('Agregadas: '+added+'. Duplicadas/omitidas: '+skipped+'. Direcciones ubicadas: '+located+'.');}finally{btn.disabled=false;btn.textContent='＋ Agregar emisora';}}catch(e){say('Error al procesar la ficha: '+e.message,true);console.error(e);}finally{btn.disabled=false;btn.textContent='＋ Agregar emisora';}});
function render(){
 $('count').textContent=radios.length+' emisora'+(radios.length===1?'':'s');
 const q=$('filter').value.toLowerCase();
 const filtered=radios.filter(r=>[r.nombre,r.estado,r.ciudad,r.frecuencia,(r.estilos||[]).join(' '),r.direccion,r.telefono,r.sitio_web,r.descripcion].join(' ').toLowerCase().includes(q));
 const groups=new Map();
 filtered.forEach(r=>{
  const state=clean(r.estado)||'SIN ESTADO';
  const city=clean(r.ciudad)||'SIN CIUDAD';
  if(!groups.has(state))groups.set(state,new Map());
  const cities=groups.get(state);
  if(!cities.has(city))cities.set(city,[]);
  cities.get(city).push(r);
 });
 const root=$('list');root.innerHTML='';
 if(!filtered.length){root.innerHTML='<p class="empty">'+(radios.length?'No hay coincidencias.':'Todavía no hay emisoras. Agrega una ficha o importa un GPX.')+'</p>';return;}
 const addStation=(r,parent)=>{
  const el=document.createElement('article');el.className='station';
  const info=document.createElement('div');info.className='station-info';
  const title=document.createElement('strong');title.className='station-title';title.textContent=r.nombre||'Emisora sin nombre';info.append(title);
  const details=document.createElement('div');details.className='station-details';
  const addDetail=(label,value,url)=>{if(!value)return;const row=document.createElement('div');row.className='station-detail'+(url?' station-link-detail':'');const key=document.createElement('span');key.className='detail-label';key.textContent=label+':';const val=url?document.createElement('a'):document.createElement('span');val.className='detail-value';val.textContent=value;if(url){val.href=url;val.target='_blank';val.rel='noopener noreferrer';}row.append(key,val);details.append(row);};
  addDetail('Frecuencia',r.frecuencia);addDetail('Estilo',(r.estilos||[]).join(', '));addDetail('Dirección',r.direccion);addDetail('Teléfono',r.telefono,r.telefono?'tel:'+r.telefono:'');addDetail('E-mail',r.email,r.email?'mailto:'+r.email:'');addDetail('Sitio web',r.sitio_web,normUrl(r.sitio_web));addDetail('Facebook',r.facebook,normUrl(r.facebook));addDetail('Twitter',r.twitter,normUrl(r.twitter));addDetail('Escuchar online',r.url_radiobox,r.url_radiobox);
  if(r.url_radiobox){const copy=document.createElement('button');copy.type='button';copy.className='copy-link';copy.textContent='Copiar enlace RadioBox';copy.addEventListener('click',async()=>{try{if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(r.url_radiobox);else{const temp=document.createElement('textarea');temp.value=r.url_radiobox;temp.style.position='fixed';temp.style.opacity='0';document.body.append(temp);temp.select();const ok=document.execCommand('copy');temp.remove();if(!ok)throw Error('El navegador no permitió copiar.');}copy.textContent='Enlace copiado';setTimeout(()=>copy.textContent='Copiar enlace RadioBox',1800);}catch(err){say('No se pudo copiar el enlace: '+err.message,true);}});details.append(copy);}
  if(r.descripcion){const p=document.createElement('div');p.className='station-detail station-description';const key=document.createElement('span');key.className='detail-label';key.textContent='Descripción:';const val=document.createElement('span');val.className='detail-value';val.textContent=r.descripcion;p.append(key,val);details.append(p);}
  if(details.childNodes.length)info.append(details);
  const del=document.createElement('button');del.textContent='Eliminar';del.className='station-delete';del.addEventListener('click',()=>{radios=radios.filter(x=>x.id!==r.id);save();});
  el.append(info,del);parent.append(el);
 };
 groups.forEach((cities,state)=>{
  const stateFolder=document.createElement('details');stateFolder.className='tree-folder tree-state';stateFolder.open=true;
  const stateSummary=document.createElement('summary');stateSummary.className='tree-summary tree-state-summary';
  const stateIcon=document.createElement('span');stateIcon.className='tree-icon';stateIcon.textContent='📁';
  const stateName=document.createElement('span');stateName.textContent=state;
  const stateCount=document.createElement('span');stateCount.className='tree-count';stateCount.textContent=[...cities.values()].reduce((n,items)=>n+items.length,0)+' emisoras';
  stateSummary.append(stateIcon,stateName,stateCount);stateFolder.append(stateSummary);
  cities.forEach((stations,city)=>{
   const cityFolder=document.createElement('details');cityFolder.className='tree-folder tree-city';
   const citySummary=document.createElement('summary');citySummary.className='tree-summary tree-city-summary';
   const cityIcon=document.createElement('span');cityIcon.className='tree-icon';cityIcon.textContent='📁';
   const cityName=document.createElement('span');cityName.textContent=city;
   const cityCount=document.createElement('span');cityCount.className='tree-count';cityCount.textContent=stations.length+' emisora'+(stations.length===1?'':'s');
   citySummary.append(cityIcon,cityName,cityCount);cityFolder.append(citySummary);
   const stationList=document.createElement('div');stationList.className='tree-stations';
   stations.sort((a,b)=>clean(a.nombre).localeCompare(clean(b.nombre),'es')).forEach(r=>addStation(r,stationList));
   cityFolder.append(stationList);stateFolder.append(cityFolder);
  });
  root.append(stateFolder);
 });
}
$('formatCatalog').addEventListener('click',async()=>{
 const btn=$('formatCatalog');if(!radios.length){say('Importa primero un GPX, JSON o CSV.',true);return;}
 btn.disabled=true;const original=btn.textContent;btn.textContent='Preparando GPX…';
 try{
  formatCatalog();
  say('Reconstruyendo fichas y buscando coordenadas para OsmAnd…');
  const result=await geocodeMissingRadios();
  const valid=radios.filter(r=>validCoordinates(r.lat,r.lon)).length;
  const missing=radios.length-valid;
  if(!valid){say('No se generó el GPX: ninguna emisora tiene coordenadas. Revisa que las direcciones estén completas.',true);return;}
  download('radio-collector-osmand.gpx',gpx(),'application/gpx+xml;charset=utf-8');
  say('GPX OsmAnd generado: '+valid+' emisora(s) con ficha formateada.'+(missing?' '+missing+' sin ubicación, omitidas.':'')+(result.firstError?' Aviso: '+result.firstError:''));
 }catch(err){say('No se pudo preparar el GPX: '+err.message,true);}
 finally{btn.disabled=false;btn.textContent=original;}
});
$('filter').addEventListener('input',render);
$('clear').addEventListener('click',()=>{if(radios.length&&confirm('¿Vaciar todas las emisoras guardadas en este navegador?')){radios=[];pointsGroups=[];save();say('Catálogo vacío.');}});
function parseGpx(text){const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))throw Error('El archivo GPX no es válido.');const out=[];Array.from(doc.getElementsByTagNameNS('*','wpt')).forEach(w=>{const get=n=>{const e=[...w.children].find(x=>x.localName===n);return e?clean(e.textContent):'';};const ext=w.querySelector('extensions');const type=ext?[...ext.children].find(x=>x.localName==='type'):null;const path=type?clean(type.textContent):'';const parts=path.split('/').filter(Boolean);const r={};fields.forEach(k=>r[k]=k==='estilos'?[]:'');r.id='radio-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);r.nombre=get('name');r.estado=parts[0]||'';r.ciudad=parts.length>1?parts[parts.length-1]:'';r.subgrupo=path;r.lat=w.getAttribute('lat')||'';r.lon=w.getAttribute('lon')||'';r.ele=get('ele');r.fecha=get('time');r.descripcion=get('desc');parseLegacyDescription(r);if(r.nombre)out.push(r);});mergeImported(out);const group=doc.getElementsByTagNameNS('*','points_groups')[0];if(group)pointsGroups.push(group.outerHTML);return out.length; }

function parseCsvRows(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}
  else if(ch==='"')quoted=true;
  else if(ch===','){row.push(cell);cell='';}
  else if(ch==='\\n'){row.push(cell.replace(/\\r$/,''));rows.push(row);row=[];cell='';}
  else cell+=ch;
 }
 if(cell.length||row.length){row.push(cell.replace(/\\r$/,''));rows.push(row);}
 return rows.filter(r=>r.some(v=>clean(v)));
}
function normalizeImported(record){
 const r={};fields.forEach(k=>r[k]=k==='estilos'?[]:'');
 fields.forEach(k=>{if(record[k]!==undefined&&record[k]!==null)r[k]=record[k];});
 r.nombre=clean(r.nombre);if(!r.nombre)return null;
 ['estado','ciudad','subgrupo','frecuencia','direccion','telefono','email','facebook','twitter','sitio_web','url_radiobox','descripcion','lat','lon','ele','fecha'].forEach(k=>r[k]=clean(r[k]));
 if(!Array.isArray(r.estilos))r.estilos=clean(r.estilos).split(/[;,|]/).map(clean).filter(Boolean);
 r.sitio_web=normUrl(r.sitio_web);r.facebook=normUrl(r.facebook);r.twitter=normUrl(r.twitter);r.url_radiobox=normUrl(r.url_radiobox);
 r.id=clean(r.id)||('radio-'+Date.now()+'-'+Math.random().toString(36).slice(2,7));
 if(!r.subgrupo)r.subgrupo=[r.estado,r.ciudad].filter(Boolean).join('/');
 return r;
}
function parseLegacyDescription(r){
 const raw=String(r.descripcion||'').trim();if(!raw)return;
 const lines=raw.split(/\r?\n/).map(clean).filter(Boolean);
 const labelMap={'nombre':'nombre','frecuencia':'frecuencia','dirección':'direccion','direccion':'direccion','teléfono':'telefono','telefono':'telefono','sitio web':'sitio_web','escuchar online':'url_radiobox','facebook':'facebook','twitter':'twitter','descripción':'descripcion','descripcion':'descripcion','e-mail':'email','email':'email'};
 const labelRx=/^\s*(Nombre|Frecuencia|Dirección|Direccion|Teléfono|Telefono|Sitio web|Escuchar online|Facebook|Twitter|Descripción|Descripcion|E-mail|Email)\s*:\s*(.*)$/i;
 for(let i=0;i<lines.length;i++){
  const m=lines[i].match(labelRx);if(!m)continue;
  const key=labelMap[m[1].toLowerCase()];let value=clean(m[2]);
  if(!value&&lines[i+1]&&!labelRx.test(lines[i+1]))value=lines[i+1];
  if(key&&value&&!r[key])r[key]=value;
 }
 const parts=raw.split(/\s+\|\s+/).map(clean).filter(Boolean);
 parts.forEach(part=>{
  if(!r.frecuencia&&/\b\d+(?:[.,]\d+)?\s*(?:MHz|kHz)\b/i.test(part))r.frecuencia=part;
  if(!r.url_radiobox&&/onlineradiobox\.com\//i.test(part))r.url_radiobox=part;
  if(!r.facebook&&/facebook\.com\//i.test(part))r.facebook=part;
  if(!r.twitter&&/(?:twitter|x)\.com\//i.test(part))r.twitter=part;
  if(!r.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part))r.email=part;
  if(!r.telefono&&/^\+?\d[\d ()-]{6,}$/.test(part))r.telefono=part;
  if(!r.sitio_web&&/^https?:\/\//i.test(part)&&!/(?:onlineradiobox|facebook|twitter|x)\.com\//i.test(part))r.sitio_web=part;
  if(!r.direccion&&/\d+.*(?:,|\b(?:street|st|road|rd|hwy|highway|avenue|ave|blvd|drive|dr)\b)/i.test(part)&&!/^https?:/i.test(part))r.direccion=part;
 });
 const online=extractRadioBoxUrl(r.url_radiobox,raw);r.url_radiobox=online;
 const phone=raw.match(/\+?\d[\d ()-]{7,}\d/);if(!r.telefono&&phone)r.telefono=phone[0];
 const address=raw.match(/\d{1,6}\s+[^|\n,]+(?:,\s*[^|\n,]+){1,3}(?:,?\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?)?/i);
 if(!r.direccion&&address)r.direccion=clean(address[0]);
 ['sitio_web','facebook','twitter','url_radiobox'].forEach(k=>r[k]=normUrl(r[k]));
}
function formatCatalog(){
 let changed=0;
 radios.forEach(r=>{
  const before=JSON.stringify(r);
  fields.forEach(k=>{if(r[k]===undefined||r[k]===null)r[k]=k==='estilos'?[]:'';});
  r.nombre=clean(r.nombre);
  ['estado','ciudad','subgrupo','frecuencia','direccion','telefono','email','facebook','twitter','sitio_web','url_radiobox','descripcion','lat','lon','ele','fecha'].forEach(k=>r[k]=clean(r[k]));
  if(!Array.isArray(r.estilos))r.estilos=clean(r.estilos).split(/[;,|]/).map(clean).filter(Boolean);
  parseLegacyDescription(r);
  r.sitio_web=normUrl(r.sitio_web);r.facebook=normUrl(r.facebook);r.twitter=normUrl(r.twitter);r.url_radiobox=normUrl(r.url_radiobox);
  if(!r.subgrupo)r.subgrupo=[r.estado,r.ciudad].filter(Boolean).join('/');
  if(JSON.stringify(r)!==before)changed++;
 });
 save();
 say('Fichas reconstruidas. Registros revisados: '+radios.length+'. Ahora prepara el GPX para OsmAnd.');
}
function osmandDescription(r){
 const value=(v,fallback)=>clean(v)||fallback;
 const onlineUrl=extractRadioBoxUrl(r.url_radiobox,r.descripcion);
 return [
  'Escuchar online:',
  value(onlineUrl,'[sin enlace]'),
  '',
  'Nombre: '+value(r.nombre,'[sin nombre]'),
  'Frecuencia: '+value(r.frecuencia,'[sin frecuencia]'),
  'Dirección: '+value(r.direccion,'[sin dirección]'),
  'Teléfono: '+value(r.telefono,'[sin teléfono]'),
  '',
  'Sitio web:',
  value(r.sitio_web,'[sin enlace]'),
  '',
  'Facebook: '+value(r.facebook,'[sin enlace]'),
  'Twitter: '+value(r.twitter,'[sin enlace]'),
  'Descripción: '+value(r.descripcion,'[sin descripción]')
 ].join('\n');
}
function mergeImported(records){
 let added=0,updated=0,skipped=0;
 records.forEach(source=>{
  const r=normalizeImported(source);if(!r){skipped++;return;}
  const existing=radios.find(x=>(r.url_radiobox&&x.url_radiobox&&r.url_radiobox.toLowerCase()===x.url_radiobox.toLowerCase())||(!r.url_radiobox&&!x.url_radiobox&&clean(x.nombre).toLowerCase()===r.nombre.toLowerCase()&&clean(x.ciudad).toLowerCase()===r.ciudad.toLowerCase()));
  if(!existing){radios.push(r);added++;return;}
  let changed=false;
  fields.forEach(k=>{
   const empty=existing[k]===undefined||existing[k]===null||existing[k]===''||(Array.isArray(existing[k])&&!existing[k].length);
   const incoming=r[k];
   if(empty&&incoming!==''&&incoming!==undefined&&incoming!==null&&(!Array.isArray(incoming)||incoming.length)){existing[k]=incoming;changed=true;}
  });
  if(changed)updated++;else skipped++;
 });
 return {added,updated,skipped};
}
$('gpxFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const before=radios.length;parseGpx(await f.text());save();say('GPX importado. Nuevas emisoras: '+(radios.length-before));}catch(err){say(err.message,true);}e.target.value='';});
$('dataFile').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const raw=await file.text();let records=[];
  if(/\.json$/i.test(file.name)||/^\s*[\[{]/.test(raw)){
   const data=JSON.parse(raw);records=Array.isArray(data)?data:(Array.isArray(data.radios)?data.radios:null);
   if(!records)throw Error('El JSON no contiene una lista de emisoras reconocida.');
   if(Array.isArray(data.points_groups))pointsGroups.push(...data.points_groups);
  }else{
   const rows=parseCsvRows(raw.replace(/^\uFEFF/,''));
   if(rows.length<2)throw Error('El CSV no contiene registros.');
   const headers=rows.shift().map(h=>clean(h).toLowerCase());
   records=rows.map(row=>{const obj={};headers.forEach((h,i)=>{if(fields.includes(h))obj[h]=row[i]??'';});return obj;});
  }
  const result=mergeImported(records);save();
  say('Importación completada. Nuevas: '+result.added+'. Actualizadas: '+result.updated+'. Sin cambios/omitidas: '+result.skipped+'.');
 }catch(err){say('No se pudo importar el archivo: '+err.message,true);}
 e.target.value='';
});

function download(name,data,type){const blob=new Blob([data],{type});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
const US_STATES=['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming','District of Columbia'];
async function geocodeAddress(address,state){
 const base=clean(address);if(!base)return null;
 const isUS=US_STATES.some(x=>x.toLowerCase()===clean(state).toLowerCase())||/,[ ]*[A-Z]{2}[ ]+\d{5}(?:-\d{4})?\b/i.test(base);
 const queries=[clean([base,state,isUS?'United States':''].filter(Boolean).join(', ')),clean(base+(isUS?', United States':''))].filter((q,i,a)=>q&&a.indexOf(q)===i);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let lastError='';
 for(const query of queries){
  const params=new URLSearchParams({format:'jsonv2',limit:'1',q:query});
  if(isUS)params.set('countrycodes','us');
  try{
   const response=await fetch('https://nominatim.openstreetmap.org/search?'+params.toString(),{headers:{'Accept':'application/json','Accept-Language':'en'},signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('Nominatim HTTP '+response.status);
   const data=await response.json();
   if(Array.isArray(data)&&data.length){
    const lat=Number(data[0].lat),lon=Number(data[0].lon);
    if(Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180)return {lat:String(lat),lon:String(lon)};
   }
  }catch(err){lastError=err.name==='TimeoutError'?'Tiempo de espera agotado en Nominatim.':err.message;console.warn('Nominatim:',err);}
  await pause(1100);
 }
 // Segundo proveedor de geocodificación, como respaldo si Nominatim no encuentra la dirección.
 for(const query of queries){
  try{
   const params=new URLSearchParams({q:query,limit:'1',lang:'en'});
   const response=await fetch('https://photon.komoot.io/api/?'+params.toString(),{headers:{'Accept':'application/json'},signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('Photon HTTP '+response.status);
   const data=await response.json();
   const feature=Array.isArray(data.features)?data.features[0]:null;
   if(feature&&Array.isArray(feature.geometry?.coordinates)){
    const lon=Number(feature.geometry.coordinates[0]),lat=Number(feature.geometry.coordinates[1]);
    const country=clean(feature.properties?.country).toLowerCase();
    if(Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180&&(!isUS||!country||country==='united states'))return {lat:String(lat),lon:String(lon)};
   }
  }catch(err){lastError=err.name==='TimeoutError'?'Tiempo de espera agotado en Photon.':err.message;console.warn('Photon:',err);}
  await pause(1100);
 }
 if(lastError)throw Error('Fallaron los servicios de geolocalización. '+lastError);
 return null;
}
async function geocodeMissingRadios(){let found=0,unresolved=0,firstError='';for(const r of radios){if(validCoordinates(r.lat,r.lon))continue;if(!r.direccion){unresolved++;continue;}try{const point=await geocodeAddress(r.direccion,r.estado);if(point){r.lat=point.lat;r.lon=point.lon;found++;}else unresolved++;}catch(err){unresolved++;if(!firstError)firstError=err.message;console.warn('No se pudo ubicar '+r.nombre,err);}}if(found)save();return {found,unresolved,firstError};}
function validCoordinates(latValue,lonValue){const latText=clean(latValue),lonText=clean(lonValue);if(!latText||!lonText)return false;const lat=Number(latText),lon=Number(lonText);return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180;}
function gpx(){
 const groupTags=[];
 pointsGroups.forEach(raw=>{
  const doc=new DOMParser().parseFromString('<root>'+raw+'</root>','application/xml');
  Array.from(doc.getElementsByTagName('*')).filter(el=>el.localName==='group').forEach(el=>groupTags.push(new XMLSerializer().serializeToString(el)));
 });
 const known=new Set(groupTags.map(tag=>{
  const m=tag.match(/\bname=["']([^"']+)["']/i);return m?m[1]:'';
 }).filter(Boolean));
 const paths=[...new Set(radios.map(r=>r.subgrupo||[r.estado,r.ciudad].filter(Boolean).join('/')).filter(Boolean))];
 paths.forEach(path=>{
  if(!known.has(path)){
   groupTags.push('<group name="'+esc(path)+'" color="#42ED82" background="circle"/>');
   known.add(path);
  }
 });
 let s='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Radio Collector" xmlns="http://www.topografix.com/GPX/1/1" xmlns:osmand="https://osmand.net/docs/technical/osmand-file-formats/osmand-gpx"><metadata><name>Radio Collector</name></metadata>\n';
 radios.forEach(r=>{
  const lat=Number(r.lat),lon=Number(r.lon);
  if(!validCoordinates(r.lat,r.lon))return;
  const type=r.subgrupo||[r.estado,r.ciudad].filter(Boolean).join('/');
  s+='<wpt lat="'+esc(r.lat)+'" lon="'+esc(r.lon)+'">';
  if(r.ele)s+='<ele>'+esc(r.ele)+'</ele>';
  if(r.fecha)s+='<time>'+esc(r.fecha)+'</time>';
  s+='<name>'+esc(r.nombre)+'</name>';
  if(type)s+='<type>'+esc(type)+'</type>';
  const listenUrl=extractRadioBoxUrl(r.url_radiobox,r.descripcion);
  if(/^https?:\/\//i.test(listenUrl))s+='<link href="'+esc(listenUrl)+'"><text>Escuchar online</text></link>';
  const desc=osmandDescription(r);
  s+='<desc>'+esc(desc)+'</desc>';
  s+='</wpt>\n';
 });
 if(groupTags.length)s+='<extensions><osmand:points_groups>'+groupTags.join('')+'</osmand:points_groups></extensions>';
 s+='</gpx>';
 return s;
}
function csv(){const cols=fields;const val=v=>'"'+String(Array.isArray(v)?v.join(';'):v||'').replace(/"/g,'""')+'"';return '\ufeff'+cols.join(',')+'\r\n'+radios.map(r=>cols.map(k=>val(r[k])).join(',')).join('\r\n');}
function json(){const hierarchy={};radios.forEach(r=>{const a=r.estado||'Sin estado',b=r.ciudad||'Sin ciudad';hierarchy[a]??={};hierarchy[a][b]??=[];hierarchy[a][b].push(r);});return JSON.stringify({radios,points_groups:pointsGroups,por_estado_y_ciudad:hierarchy},null,2);}
document.querySelectorAll('[data-export]').forEach(b=>b.addEventListener('click',async()=>{if(!radios.length){say('No hay emisoras para exportar.',true);return;}const t=b.dataset.export;if(t==='gpx'){b.disabled=true;const original=b.textContent;b.textContent='Buscando ubicaciones…';say('Buscando coordenadas a partir de las direcciones…');try{const result=await geocodeMissingRadios();const valid=radios.filter(r=>validCoordinates(r.lat,r.lon)).length;const missing=radios.length-valid;if(!valid){const detail=radios.some(r=>!r.direccion)?' Hay fichas sin dirección.':result.unresolved?' No hubo coincidencias para las direcciones guardadas.':'';const cause=result.firstError?' Detalle del servicio: '+result.firstError:'';say('No se generó el GPX: no se encontró ninguna ubicación.'+detail+cause,true);return;}download('radio-collector-osmand.gpx',gpx(),'application/gpx+xml;charset=utf-8');say('GPX generado con '+valid+' emisora(s) ubicadas automáticamente.'+(missing?' '+missing+' dirección(es) no pudieron localizarse y se omitieron.':''));}catch(err){say('Error al preparar GPX: '+err.message,true);}finally{b.disabled=false;b.textContent=original;}}if(t==='csv')download('radio-collector.csv',csv(),'text/csv;charset=utf-8');if(t==='json')download('radio-collector.json',json(),'application/json;charset=utf-8');if(t==='m3u')download('radio-collector.m3u','#EXTM3U\\n'+radios.filter(r=>r.url_radiobox).map(r=>'#EXTINF:-1,'+r.nombre+'\\n'+r.url_radiobox).join('\\n')+'\\n','audio/x-mpegurl;charset=utf-8');}));
load();
loadCityCatalog();
})();