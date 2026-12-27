"""Genera etapas.json: cada juego del registro tal y como lo proyecta el servidor (uso: python sim/playwright-bench/harness/juegos/generar_etapas.py sim/playwright-bench/harness/juegos/etapas.json, desde la raiz)."""
import json,os,sys,tempfile
os.environ.setdefault("ADMIN_PASS","x"); os.environ.setdefault("SAGA_DATA_DIR",tempfile.mkdtemp())
sys.path.insert(0,'.')
from backend.app.runtime import mision
reg=json.load(open('shared/game_registry.json',encoding='utf-8'))
out={}
from backend.app.runtime import grupo
# Los juegos de grupo salen con un equipo inventado de tres (los de una partida real salen de sus fichas).
grupo._grupo=lambda main,cfg,pid:('faro',['SIM_01','SIM_02','SIM_03'])
import io,base64
from PIL import Image,ImageDraw
im=Image.new('RGB',(640,640));d=ImageDraw.Draw(im)
for y in range(0,640,40):
    for x in range(0,640,40): d.rectangle([x,y,x+39,y+39],fill=((x*37)%256,(y*53)%256,((x+y)*11)%256))
d.ellipse([160,160,480,480],fill=(240,200,60))
b=io.BytesIO(); im.save(b,'WEBP',quality=80); IMG='data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
for i,g in enumerate(reg['games']):
    fam=g['family']
    raw={"id":100+i,"title":g['title'],"lat":40.5,"lon":-3.5,"radius":25,"content":g.get('content',''),
         "minigame":{"type":fam,"config":dict(g.get('default_config') or {}, game_id=g['id'], **({'image_data_url':IMG,'image_alt':'Prueba'} if g['id']=='place_mosaic' else {}), **({'destino_lat':40.5009,'destino_lon':-3.5} if g['id']=='rumbo_compartido' else {}))}}
    if g.get('node_kind'): raw['kind']=g['node_kind']
    st=mision.project_stage_for_player(raw,include_runtime=True,player_id="SIM_01")
    for k in ('lat','lon'): st[k]=round(st[k],5)  # el control de privacidad no deja más decimales
    out[g['id']]={"stage":st,"retired_for":g.get('retired_for'),"title":g['title']}
json.dump(out,open(sys.argv[1],'w',encoding='utf-8'),ensure_ascii=False,indent=1,default=str)
print(len(out))
