#!/usr/bin/env python3
"""Radio Collector: servidor local sin dependencias externas (Python 3.9+)."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote
from xml.etree import ElementTree as ET
from email.parser import BytesParser
from email.policy import default
import csv, html, io, json, re, uuid

HOST, PORT = "127.0.0.1", 8080
DB = Path(__file__).resolve().parent / "radios_db.json"
MAX_BODY = 15 * 1024 * 1024
FIELDS = ["id","nombre","estado","ciudad","subgrupo","frecuencia","estilos","direccion","telefono","email","facebook","sitio_web","url_radiobox","lat","lon","ele","fecha","descripcion"]
BLANK = {k: ([] if k == "estilos" else "") for k in FIELDS}
OSMAND_NS = "https://osmand.net/docs/technical/osmand-file-formats/osmand-gpx"

def clean(v):
    return re.sub(r"\s+", " ", html.unescape(str(v or ""))).strip()

def tagname(tag):
    return tag.rsplit("}", 1)[-1].lower()

def child(node, name):
    for x in node:
        if tagname(x.tag) == name:
            return clean(x.text)
    return ""

def coord(v):
    try:
        n = float(v)
        return n if -180 <= n <= 180 else ""
    except (ValueError, TypeError):
        return ""

def url(v):
    v = clean(v)
    if v and not re.match(r"https?://", v, re.I):
        v = "https://" + v
    return v

def frequency(s):
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(MHz|kHz)\s*,?\s*(FM|AM|DAB\+?)?", s, re.I)
    if not m: return ""
    return m.group(1).replace(",", ".") + " " + m.group(2).upper() + ((" " + m.group(3).upper()) if m.group(3) else "")

def parse_desc(desc, r):
    text = html.unescape(desc or "")
    lines = [clean(x) for x in text.replace("\r", "").split("\n") if clean(x)]
    m = re.search(r"https?://(?:www\.)?onlineradiobox\.com/[^\s<>\"']+", text, re.I)
    if m and not r["url_radiobox"]: r["url_radiobox"] = m.group(0).rstrip(".,);")
    labels = {"direccion":"direccion","dirección":"direccion","telefono":"telefono","teléfono":"telefono","email":"email","e-mail":"email","facebook":"facebook","sitio web":"sitio_web"}
    for i, line in enumerate(lines):
        low = line.lower().rstrip(":")
        if low in labels and i+1 < len(lines) and not r[labels[low]]:
            k = labels[low]; r[k] = url(lines[i+1]) if k == "sitio_web" else lines[i+1]
        inline = re.match(r"^(direcci[oó]n|tel[eé]fono|email|e-mail|facebook|sitio web)\\s*:\\s*(.+)$", line, re.I)
        if inline:
            k = labels[inline.group(1).lower()]
            if not r[k]: r[k] = url(inline.group(2)) if k in ("sitio_web","facebook") else inline.group(2)
        if low.startswith("estilos:"):
            r["estilos"] = [clean(x) for x in re.split("[,;|]", line.split(":",1)[1]) if clean(x)]
        if low.startswith("escuchar en radiobox:"): r["url_radiobox"] = url(line.split(":",1)[1])
        if low.startswith("ciudad:"):
            value = line.split(":",1)[1]
            r["ciudad"] = r["ciudad"] or re.split(r",\s*[A-Z]{2}\b", value)[0].strip()
            r["frecuencia"] = r["frecuencia"] or frequency(value)
    for line in lines:
        m = re.search(r"Escuchar(?:\s+en\s+RadioBox)?\s+(.+?)\s+-\s+(https?://\S+)", line, re.I)
        if m:
            r["nombre"] = r["nombre"] or clean(m.group(1))
            r["url_radiobox"] = r["url_radiobox"] or m.group(2).rstrip(".,")
    r["descripcion"] = r["descripcion"] or clean(text)

def parse_gpx(raw):
    try: root = ET.fromstring(raw)
    except ET.ParseError as e: raise ValueError("GPX inválido: " + str(e))
    radios, groups = [], {}
    for el in root.iter():
        if tagname(el.tag) == "points_groups":
            for g in el:
                if tagname(g.tag) == "group" and clean(g.attrib.get("name")):
                    groups[clean(g.attrib["name"])] = {k:clean(v) for k,v in g.attrib.items()}
    for w in (x for x in root.iter() if tagname(x.tag) == "wpt"):
        r = dict(BLANK); r["id"] = str(uuid.uuid4())
        r["lat"], r["lon"] = coord(w.get("lat")), coord(w.get("lon"))
        r["nombre"], r["ele"], r["fecha"] = child(w,"name"), child(w,"ele"), child(w,"time")
        r["descripcion"], r["subgrupo"] = child(w,"desc"), child(w,"type")
        p = [x for x in r["subgrupo"].split("/") if x]
        if p:
            r["estado"] = p[0]
            if len(p) >= 2: r["ciudad"] = p[-1]
        parse_desc(r["descripcion"], r)
        if r["nombre"]: radios.append(r)
    return radios, list(groups.values())

def parse_text(data):
    lines = [clean(x) for x in html.unescape(data.get("text","")).replace("\r","").split("\n") if clean(x)]
    r = dict(BLANK); r["id"] = str(uuid.uuid4())
    for k in ("estado","ciudad"): r[k] = clean(data.get(k))
    r["lat"], r["lon"] = coord(data.get("lat")), coord(data.get("lon"))
    noise = {"atrás","atras","info","los escuchantes","favoritos"}
    useful, seen = [], set()
    for line in lines:
        m = re.match(r"Escuchar\s+(.+?)\s+-\s+(https?://\S+)", line, re.I)
        if m:
            key = (clean(m.group(1)).casefold(),m.group(2).rstrip("/").casefold())
            if key not in seen:
                seen.add(key); r["nombre"] = r["nombre"] or clean(m.group(1)); r["url_radiobox"] = r["url_radiobox"] or m.group(2).rstrip(".,")
            continue
        if line.lower().strip(":") in noise: continue
        useful.append(line)
    if "Info" in lines:
        i = lines.index("Info")
        for x in lines[i+1:]:
            if x.lower() not in noise and not x.lower().startswith("los estilos"):
                r["nombre"] = r["nombre"] or x; break
    for line in useful:
        m = re.search(r"https?://(?:www\.)?onlineradiobox\.com/\S+",line,re.I)
        if m and not r["url_radiobox"]: r["url_radiobox"] = m.group(0).rstrip(".,);")
        m = re.match(r"(.+?)\s*,\s*(\d+(?:[.,]\d+)?\s*(?:MHz|kHz)\b.*)",line,re.I)
        if m:
            r["ciudad"] = r["ciudad"] or clean(m.group(1)); r["frecuencia"] = r["frecuencia"] or frequency(m.group(2))
        low = line.lower()
        if low.startswith("los estilos:") or low.startswith("estilos:"):
            r["estilos"] = [clean(x) for x in re.split("[,;|]",line.split(":",1)[1]) if clean(x)]
    labels = {"dirección":"direccion","direccion":"direccion","número de teléfono":"telefono","numero de telefono":"telefono","teléfono":"telefono","telefono":"telefono","sitio web":"sitio_web","e-mail":"email","email":"email","facebook":"facebook"}
    for i,line in enumerate(useful[:-1]):
        key = labels.get(line.lower().rstrip(":"))
        if key and not r[key]: r[key] = url(useful[i+1]) if key in ("sitio_web","facebook") else useful[i+1]
    prose = []
    for x in useful:
        if x == r["nombre"] or x.lower().startswith(("los estilos:","estilos:")): continue
        if re.search(r"https?://",x) or frequency(x) or x in (r["direccion"],r["telefono"],r["email"],r["sitio_web"],r["facebook"]): continue
        if x.isdigit() or x.lower() in noise or x.lower().rstrip(":") in labels: continue
        prose.append(x)
    r["descripcion"] = clean(" ".join(prose))
    r["url_radiobox"] = re.sub(r"/Escuchar.*$", "/", r["url_radiobox"], flags=re.I).rstrip(".,")
    if not r["nombre"]: raise ValueError("No se pudo detectar el nombre de la emisora.")
    return r

def load():
    if not DB.exists(): return {"radios":[],"points_groups":[]}
    try:
        d = json.loads(DB.read_text(encoding="utf-8"))
        if isinstance(d,list): d = {"radios":d,"points_groups":[]}
        d.setdefault("radios",[]); d.setdefault("points_groups",[])
        return d
    except Exception as e: raise RuntimeError("No se pudo leer radios_db.json: " + str(e))

def save(d):
    tmp = DB.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding="utf-8")
    tmp.replace(DB)

def key(r):
    u = clean(r.get("url_radiobox")).rstrip("/").casefold()
    return ("url",u) if u else ("name-city",clean(r.get("nombre")).casefold(),clean(r.get("ciudad")).casefold())

def merge(d,r):
    for old in d["radios"]:
        if key(old) == key(r):
            for f in FIELDS:
                v = r.get(f)
                if f != "id" and v not in ("",None,[]): old[f] = sorted(set((old.get(f) or [])+v),key=str.casefold) if f=="estilos" else v
            return False
    for f in FIELDS: r.setdefault(f,[] if f=="estilos" else "")
    d["radios"].append(r); return True

def ordered(radios):
    return sorted(radios,key=lambda r:(clean(r.get("estado")).casefold(),clean(r.get("ciudad")).casefold(),clean(r.get("nombre")).casefold()))

def hierarchical(radios):
    out = {}
    for r in ordered(radios):
        out.setdefault(r.get("estado") or "Sin estado",{}).setdefault(r.get("ciudad") or "Sin ciudad",[]).append(r)
    return out

def export_gpx(d):
    root = ET.Element("gpx",{"version":"1.1","creator":"Radio Collector","xmlns":"http://www.topografix.com/GPX/1/1"})
    ET.SubElement(ET.SubElement(root,"metadata"),"name").text = "radios_db"
    for r in ordered(d["radios"]):
        attrs = {}
        if r.get("lat") != "": attrs["lat"] = str(r["lat"])
        if r.get("lon") != "": attrs["lon"] = str(r["lon"])
        w = ET.SubElement(root,"wpt",attrs)
        for tag,k in (("ele","ele"),("time","fecha"),("name","nombre")):
            if r.get(k) not in ("",None): ET.SubElement(w,tag).text = str(r[k])
        desc = []
        for label,k in (("Estado","estado"),("Ciudad","ciudad"),("Frecuencia","frecuencia")):
            if r.get(k): desc.append(label+": "+str(r[k]))
        if r.get("estilos"): desc.append("Estilos: "+", ".join(r["estilos"]))
        for label,k in (("Direccion","direccion"),("Telefono","telefono"),("Email","email"),("Facebook","facebook"),("Sitio web","sitio_web"),("Escuchar en RadioBox","url_radiobox")):
            if r.get(k): desc.append(label+": "+str(r[k]))
        if r.get("descripcion"): desc.append(r["descripcion"])
        ET.SubElement(w,"desc").text = "\n".join(desc)
        subgroup = r.get("subgrupo") or (str(r["estado"])+"/"+str(r["ciudad"]) if r.get("estado") and r.get("ciudad") else "")
        if subgroup: ET.SubElement(w,"type").text = subgroup
    ext = ET.SubElement(root,"extensions")
    pg = ET.SubElement(ext,"{"+OSMAND_NS+"}points_groups")
    groups = {g.get("name"):g for g in d["points_groups"] if g.get("name")}
    for r in d["radios"]:
        name = r.get("subgrupo") or (str(r.get("estado"))+"/"+str(r.get("ciudad")) if r.get("estado") and r.get("ciudad") else "")
        if name and name not in groups: groups[name] = {"name":name,"background":"circle","pinned":"false"}
    for g in groups.values(): ET.SubElement(pg,"{"+OSMAND_NS+"}group",{k:str(v) for k,v in g.items() if v is not None})
    ET.register_namespace("osmand",OSMAND_NS)
    return ET.tostring(root,encoding="utf-8",xml_declaration=True)

def exports(d,fmt):
    if fmt=="gpx": return export_gpx(d),"radios_osmand.gpx","application/gpx+xml"
    if fmt=="json": return json.dumps(hierarchical(d["radios"]),ensure_ascii=False,indent=2).encode(),"radios_jerarquico.json","application/json"
    if fmt=="m3u":
        lines=["#EXTM3U"]
        for r in ordered(d["radios"]):
            if r.get("url_radiobox"): lines += ["#EXTINF:-1,"+r.get("nombre","Emisora"),r["url_radiobox"]]
        return ("\n".join(lines)+"\n").encode(),"radios.m3u","audio/x-mpegurl"
    if fmt=="csv":
        s=io.StringIO(newline=""); w=csv.DictWriter(s,fieldnames=FIELDS); w.writeheader()
        for r in ordered(d["radios"]):
            x=dict(r); x["estilos"]="; ".join(x.get("estilos") or []); w.writerow(x)
        return ("\ufeff"+s.getvalue()).encode("utf-8"),"radios.csv","text/csv; charset=utf-8"
    raise ValueError("Formato de exportación no válido.")

PAGE = r'''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Radio Collector</title><style>
:root{color-scheme:dark;--bg:#080d0b;--panel:#101a15;--line:#294333;--txt:#c6f7d2;--muted:#87ae94;--green:#42ed82}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:14px system-ui}header{padding:16px max(16px,calc((100% - 1200px)/2));background:#0a120d;border-bottom:1px solid var(--line)}h1{font-size:20px;margin:0}header p,.hint{color:var(--muted);font-size:12px}main{max-width:1200px;margin:22px auto;padding:0 16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:15px;margin-bottom:14px}h2{font-size:15px;margin:0 0 12px}.row,.downloads{display:flex;gap:8px;flex-wrap:wrap;align-items:center}input,textarea{background:#0b130e;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:10px;font:inherit}textarea{width:100%;min-height:150px;margin:8px 0}button,.dl{border:1px solid #346449;background:#14291c;color:var(--green);border-radius:8px;padding:9px 12px;font-weight:650;cursor:pointer;text-decoration:none;font-size:12px}.primary{background:#1d6a3a;color:white}.danger{color:#ff9b9b;border-color:#744343;background:#291515}.fields{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.fields label{font-size:11px;color:var(--muted)}.fields input{width:100%;margin-top:4px}.count{color:var(--green)}#status{min-height:20px;color:var(--green)}.table{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}td,th{text-align:left;padding:10px;border-bottom:1px solid var(--line)}th{color:var(--muted)}td button{padding:5px 8px}@media(max-width:760px){.grid{grid-template-columns:1fr}.fields{grid-template-columns:1fr 1fr}}</style></head><body><header><h1>Radio Collector</h1><p>OsmAnd GPX + Online Radio Box · almacenamiento local persistente</p></header><main>
<div class="grid"><section class="panel"><h2>1. Importar GPX de OsmAnd</h2><input id="file" type="file" accept=".gpx"><p class="hint">Fusiona waypoints y conserva los grupos OsmAnd.</p><button id="gpx" class="primary">Importar GPX</button></section>
<section class="panel"><h2>2. Pegar ficha Online Radio Box</h2><div class="fields"><label>Estado<input id="estado" placeholder="ALABAMA"></label><label>Ciudad<input id="ciudad" placeholder="Albertville"></label><label>Latitud<input id="lat" type="number" step="any"></label><label>Longitud<input id="lon" type="number" step="any"></label></div><textarea id="text" placeholder="Pega el contenido copiado de Online Radio Box..."></textarea><button id="add" class="primary">Procesar y acumular</button></section></div>
<section class="panel"><div class="row" style="justify-content:space-between"><h2>Emisoras acumuladas <span id="count" class="count">0</span></h2><button id="clear" class="danger">Limpiar lista</button></div><p class="hint">Orden: estado → ciudad → nombre. Guardado automático en radios_db.json.</p><div class="downloads"><a class="dl" href="/export/gpx">GPX OsmAnd</a><a class="dl" href="/export/csv">CSV</a><a class="dl" href="/export/json">JSON jerárquico</a><a class="dl" href="/export/m3u">M3U</a></div><p id="status" role="status"></p><div class="table"><table><thead><tr><th>Estado</th><th>Ciudad</th><th>Emisora</th><th>Frecuencia</th><th>Estilos</th><th>RadioBox</th><th></th></tr></thead><tbody id="rows"></tbody></table></div></section></main>
<script>
const $=x=>document.getElementById(x), say=x=>$('status').textContent=x;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function req(path,opt){let r=await fetch(path,opt),d=await r.json().catch(()=>({error:'Respuesta inválida'}));if(!r.ok)throw Error(d.error||r.statusText);return d}
async function refresh(){let d=await req('/api/radios');$('count').textContent=d.radios.length;$('rows').innerHTML=d.radios.map(r=>'<tr><td>'+esc(r.estado)+'</td><td>'+esc(r.ciudad)+'</td><td><b>'+esc(r.nombre)+'</b><div class="hint">'+esc(r.subgrupo)+'</div></td><td>'+esc(r.frecuencia)+'</td><td>'+esc((r.estilos||[]).join(', '))+'</td><td>'+(r.url_radiobox?'<a class="dl" target="_blank" rel="noopener" href="'+esc(r.url_radiobox)+'">Abrir</a>':'')+'</td><td><button class="danger" data-id="'+esc(r.id)+'">Borrar</button></td></tr>').join('')}
$('gpx').onclick=async()=>{let f=$('file').files[0];if(!f){say('Selecciona un GPX.');return}let fd=new FormData();fd.append('file',f);try{let d=await req('/api/import/gpx',{method:'POST',body:fd});say('GPX: '+d.added+' nuevas, '+d.updated+' fusionadas. Total: '+d.total);await refresh()}catch(e){say(e.message)}};
$('add').onclick=async()=>{try{let d=await req('/api/import/text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:$('text').value,estado:$('estado').value,ciudad:$('ciudad').value,lat:$('lat').value,lon:$('lon').value})});say(d.added?'Emisora agregada.':'Emisora existente: datos fusionados.');$('text').value='';await refresh()}catch(e){say(e.message)}};
$('rows').onclick=async e=>{let id=e.target.dataset.id;if(!id)return;if(!confirm('¿Borrar esta emisora?'))return;try{await req('/api/radio/'+encodeURIComponent(id),{method:'DELETE'});say('Emisora eliminada.');await refresh()}catch(x){say(x.message)}};
$('clear').onclick=async()=>{if(!confirm('¿Eliminar TODAS las emisoras?'))return;try{await req('/api/clear',{method:'POST'});say('Lista vaciada.');await refresh()}catch(e){say(e.message)}};
refresh().catch(e=>say(e.message));
</script></body></html>'''

def reply(h, code, data):
    b=json.dumps(data,ensure_ascii=False).encode()
    h.send_response(code); h.send_header("Content-Type","application/json; charset=utf-8"); h.send_header("Content-Length",str(len(b))); h.send_header("Cache-Control","no-store"); h.end_headers(); h.wfile.write(b)

def upload_part(body, content_type):
    msg=BytesParser(policy=default).parsebytes(("Content-Type: "+content_type+"\r\nMIME-Version: 1.0\r\n\r\n").encode()+body)
    for p in msg.iter_parts():
        if p.get_content_disposition()=="form-data" and p.get_filename(): return p.get_payload(decode=True),p.get_filename()
    raise ValueError("No se recibió archivo.")

class Handler(BaseHTTPRequestHandler):
    def log_message(self,fmt,*args): print("[%s] %s"%(self.log_date_time_string(),fmt%args))
    def body(self):
        n=int(self.headers.get("Content-Length","0"))
        if n<1 or n>MAX_BODY: raise ValueError("Solicitud vacía o superior a 15 MB.")
        return self.rfile.read(n)
    def file(self,data,name,mime):
        self.send_response(200); self.send_header("Content-Type",mime); self.send_header("Content-Disposition",'attachment; filename="'+name+'"'); self.send_header("Content-Length",str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        p=urlparse(self.path).path
        try:
            d=load()
            if p=="/":
                b=PAGE.encode(); self.send_response(200); self.send_header("Content-Type","text/html; charset=utf-8"); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b); return
            if p=="/api/radios": return reply(self,200,{"radios":ordered(d["radios"])})
            if p.startswith("/export/"):
                data,name,mime=exports(d,p.rsplit("/",1)[-1]); return self.file(data,name,mime)
            return reply(self,404,{"error":"Ruta no encontrada."})
        except Exception as e: return reply(self,500,{"error":str(e)})
    def do_POST(self):
        p=urlparse(self.path).path
        try:
            body=self.body(); d=load()
            if p=="/api/import/gpx":
                raw,name=upload_part(body,self.headers.get("Content-Type",""))
                if not name.lower().endswith(".gpx"): raise ValueError("El archivo debe ser .gpx.")
                radios,groups=parse_gpx(raw); added=updated=0
                for r in radios:
                    if merge(d,r): added+=1
                    else: updated+=1
                known={g.get("name") for g in d["points_groups"]}
                for g in groups:
                    if g.get("name") not in known: d["points_groups"].append(g); known.add(g.get("name"))
                save(d); return reply(self,200,{"added":added,"updated":updated,"total":len(d["radios"])})
            if p=="/api/import/text":
                r=parse_text(json.loads(body.decode("utf-8"))); added=merge(d,r); save(d)
                return reply(self,200,{"added":added,"total":len(d["radios"])})
            if p=="/api/clear":
                d["radios"]=[]; save(d); return reply(self,200,{"success":True})
            return reply(self,404,{"error":"Ruta no encontrada."})
        except (ValueError,UnicodeDecodeError,json.JSONDecodeError) as e: return reply(self,400,{"error":str(e)})
        except Exception as e: return reply(self,500,{"error":str(e)})
    def do_DELETE(self):
        m=re.fullmatch(r"/api/radio/(.+)",urlparse(self.path).path)
        if not m: return reply(self,404,{"error":"Ruta no encontrada."})
        try:
            d=load(); rid=unquote(m.group(1)); old=len(d["radios"]); d["radios"]=[r for r in d["radios"] if r.get("id")!=rid]
            if old==len(d["radios"]): return reply(self,404,{"error":"Emisora no encontrada."})
            save(d); return reply(self,200,{"success":True})
        except Exception as e: return reply(self,500,{"error":str(e)})

def main():
    load()
    server=ThreadingHTTPServer((HOST,PORT),Handler)
    print("Radio Collector: http://%s:%s"%(HOST,PORT))
    print("Base persistente:",DB)
    print("Ctrl+C para detener.")
    try: server.serve_forever()
    except KeyboardInterrupt: print("\nServidor detenido.")
    finally: server.server_close()

if __name__=="__main__": main()
