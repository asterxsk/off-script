from pathlib import Path
import json,re,shutil,sys
B=Path(sys.argv[1]);M=B/'node_modules';W=Path('web')
def rows(n):
 for r in (B/(n+'.txt')).read_text().splitlines():
  if r and r[0]!='#':yield r.split('\t')
regions={r[0]:r[1] for r in rows('admin1CodesASCII')}
countries={r[0]:r[4] for r in rows('countryInfo')}
cities=[[r[1],regions.get(r[8]+'.'+r[10],''),countries.get(r[8],r[8]),r[17],r[8],r[2]+','+r[3]] for r in sorted(rows('cities15000'),key=lambda r:-int(r[14])) if r[17]]
def js(n,d):
 (W/(n+'.js')).write_text('const '+n+'='+json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')+';\n')
js('cities',cities)
print(len(cities))
icons={}
for i in 'mic audio-lines notebook-pen bell settings search plus file-pen-line arrow-left check x chevron-right chevron-down pencil trash trash-2 clock-3 copy download file-text calendar-days calendar-plus ellipsis pause play square lock lock-open pin pin-off lightbulb users-round map-pin globe hard-drive circle-check info refresh-cw sparkles list-filter arrow-up-right arrow-right rotate-ccw loader-circle list-checks notebook book-open shield-check wifi-off circle-stop headphones type folder-open message-circle audio-waveform pen-line circle-plus sliders-horizontal feather sun moon monitor file-down bold italic underline strikethrough code heading list list-ordered table quote minus a-large-small pilcrow'.split():
 p=M/'lucide-static/icons'/(i+'.svg')
 if p.exists():icons[i]=re.sub(r'^.*?<svg[^>]*>|</svg>','',p.read_text(),flags=re.S).strip()
 else:print('missing',i)
js('icons',icons)
for f in ['dm-sans','newsreader']:
 p=M/'@fontsource-variable'/f
 shutil.copy(p/'files'/(f+'-latin-wght-normal.woff2'),W/(f+'.woff2'))
 shutil.copy(p/'LICENSE','licenses/'+f+'.txt')
shutil.copy(M/'lucide-static/LICENSE','licenses/lucide.txt')
