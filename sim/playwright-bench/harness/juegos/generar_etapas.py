"""Genera etapas.json: cada juego del registro tal y como lo proyecta el servidor (uso: python sim/playwright-bench/harness/juegos/generar_etapas.py sim/playwright-bench/harness/juegos/etapas.json, desde la raiz)."""
import json,os,sys,tempfile
os.environ.setdefault("ADMIN_PASS","x"); os.environ.setdefault("SAGA_DATA_DIR",tempfile.mkdtemp())
sys.path.insert(0,'.')
from backend.app.runtime import mision
reg=json.load(open('shared/game_registry.json',encoding='utf-8'))
out={}
import io,base64
from PIL import Image,ImageDraw
im=Image.new('RGB',(640,640));d=ImageDraw.Draw(im)
for y in range(0,640,40):
    for x in range(0,640,40): d.rectangle([x,y,x+39,y+39],fill=((x*37)%256,(y*53)%256,((x+y)*11)%256))
d.ellipse([160,160,480,480],fill=(240,200,60))
b=io.BytesIO(); im.save(b,'WEBP',quality=80); IMG='data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
for i,g in enumerate(reg['games']):
    if g['category'] == 'team' and g['id'] != 'cerradura_tres_llaves': continue  # juegos de grupo: se prueban aparte
    fam=g['family']
    raw={"id":100+i,"title":g['title'],"lat":40.5,"lon":-3.5,"radius":25,"content":g.get('content',''),
         "minigame":{"type":fam,"config":dict(g.get('default_config') or {}, game_id=g['id'], **({'image_data_url':IMG,'image_alt':'Prueba'} if g['id']=='place_mosaic' else {}))}}
    if g.get('node_kind'): raw['kind']=g['node_kind']
    st=mision.project_stage_for_player(raw,include_runtime=True,player_id="SIM_01")
    out[g['id']]={"stage":st,"retired_for":g.get('retired_for'),"title":g['title']}
json.dump(out,open(sys.argv[1],'w',encoding='utf-8'),ensure_ascii=False,indent=1,default=str)
print(len(out))
