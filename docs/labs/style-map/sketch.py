import math, random, sys, os, re
OUT=sys.argv[1]; EMB=sys.argv[2]
C={1:("#C98B5E","#E6E9FF"),2:("#7A5CFF","#2FD6C4"),3:("#FF8A4D","#FFC46B"),4:("#FF4D8D","#FF9A3D"),5:("#4D6BFF","#E8F0FF")}
NAMES={1:"Окраина",2:"Туманность",3:"Пояс гигантов",4:"Горячий рукав",5:"Край галактики"}
PRICE={1:0,2:120,3:500,4:1500,5:3500}; K={1:8,2:9,3:10,4:11,5:12}
P={1:(185,722),2:(345,604),3:(200,486),4:(355,368),5:(245,250)}
S=160  # region art box px
F='font-family="Nunito,sans-serif" font-weight="800"'
def c(x,y,r,f,o=1): return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{f}" opacity="{o}"/>'
def dots(pts,col,w=3,o=.8): return '<path d="'+''.join(f"M{x} {y}l.1 0" for x,y in pts)+f'" stroke="{col}" stroke-width="{w}" stroke-linecap="round" opacity="{o}"/>'
def pol(cx,cy,r,a): a=math.radians(a); return cx+r*math.cos(a), cy+r*math.sin(a)
def crescent(cx,cy,r,o=.3):
    x1,y1=pol(cx,cy,r,-54); x2,y2=pol(cx,cy,r,144)
    return f'<path d="M{x1:.1f} {y1:.1f}A{r} {r} 0 1 1 {x2:.1f} {y2:.1f}A{r} {r} 0 0 0 {x1:.1f} {y1:.1f}Z" fill="#0B1026" opacity="{o}"/>'
def rim(cx,cy,r):
    rr=r*.8; x1,y1=pol(cx,cy,rr,195); x2,y2=pol(cx,cy,rr,255)
    return f'<path d="M{x1:.1f} {y1:.1f}A{rr} {rr} 0 0 1 {x2:.1f} {y2:.1f}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".5"/>'
def halo(col,cx=50,cy=50,r=46): return c(cx,cy,r,col,.07)+c(cx,cy,r*.82,col,.09)+c(cx,cy,r*.64,col,.11)
def band(cx,cy,r,y1,y2,col,o):
    def hx(y): return math.sqrt(max(r*r-(y-cy)**2,0))
    a,b=hx(y1),hx(y2)
    return f'<path d="M{cx-a:.1f} {y1}L{cx+a:.1f} {y1}A{r} {r} 0 0 1 {cx+b:.1f} {y2}L{cx-b:.1f} {y2}A{r} {r} 0 0 1 {cx-a:.1f} {y1}Z" fill="{col}" opacity="{o}"/>'
def sparkle(x,y,s,col):
    return f'<path d="M{x} {y-s}L{x} {y+s}M{x-s} {y}L{x+s} {y}" stroke="{col}" stroke-width="2" stroke-linecap="round" opacity=".9"/>'+c(x,y,s*.35,col)
# ---- region art, 100-box ----
def art1():
    s=halo("#C98B5E")
    s+=dots([(18,30),(80,20),(84,70),(20,78),(64,86),(30,52),(88,46)],"#FFFFFF",3,.75)
    s+=f'<ellipse cx="48" cy="56" rx="34" ry="12" transform="rotate(-18 48 56)" fill="none" stroke="#E6E9FF" stroke-width="2" stroke-dasharray="1 7" stroke-linecap="round" opacity=".45"/>'
    s+=c(48,56,23,"#C98B5E",.18)+c(48,56,20,"#C98B5E")
    s+=c(41,50,4.5,"#A8714A")+c(55,63,3.5,"#A8714A")+c(54,47,2.5,"#A8714A")+c(43,64,2,"#A8714A")
    s+=crescent(48,56,20)+rim(48,56,20)
    s+=c(77,43,8,"#E6E9FF",.2)+c(77,43,6.5,"#E6E9FF")+crescent(77,43,6.5,.25)
    s+=c(24,27,7,"#FFE8A8",.18)+c(24,27,4,"#FFE8A8")
    return s
def puffs(lst,col,o): return ''.join(c(x,y,r,col,o) for x,y,r in lst)
def art2():
    s=halo("#7A5CFF",44,56)+c(64,36,30,"#2FD6C4",.08)
    s+=puffs([(34,62,15),(49,66,12),(21,67,11),(35,74,13),(52,56,9)],"#7A5CFF",.9)
    s+=puffs([(31,57,8),(44,60,7),(24,63,5)],"#9C86FF",.9)
    s+=puffs([(64,36,13),(76,40,10),(53,40,9),(64,45,11)],"#2FD6C4",.85)
    s+=puffs([(61,32,6),(71,36,5)],"#7FEADF",.9)
    s+=c(56,50,9,"#CFE6FF",.15)+sparkle(56,50,7,"#E6F2FF")
    s+=dots([(16,30),(84,64),(46,16),(28,86),(88,22),(72,82)],"#FFFFFF",3,.75)
    return s
def art3():
    s=halo("#FF8A4D")
    s+=f'<path d="M14 54A40 9 -14 0 1 86 36" fill="none" stroke="#FFC46B" stroke-width="4" stroke-linecap="round" opacity=".7"/>'
    s+=c(50,47,28,"#FF8A4D",.2)+c(50,47,24,"#FF8A4D")
    s+=band(50,47,24,36,41,"#E56A33",.85)+band(50,47,24,50,56,"#FFC46B",.6)+band(50,47,24,60,64,"#E56A33",.6)
    s+=crescent(50,47,24)+rim(50,47,24)
    s+=f'<path d="M86 36A40 9 -14 0 1 14 54" fill="none" stroke="#FFC46B" stroke-width="4" stroke-linecap="round"/>'
    s+=dots([(18,80),(28,84),(40,86),(52,87),(64,86),(76,83),(85,78)],"#FFC46B",4,.9)
    s+=c(80,20,4.5,"#FFC46B")+crescent(80,20,4.5,.25)
    s+=dots([(16,22),(30,14),(90,58)],"#FFFFFF",3,.7)
    return s
def emb_inner(k):
    t=open(os.path.join(EMB,f"sector-{k}.svg")).read()
    t=re.sub(r'^<svg[^>]*>','',t).replace('</svg>','')
    t=re.sub(r'^<circle[^>]*/><circle[^>]*/>','',t)  # drop disc + border
    return t
def art4(): return halo("#FF4D8D")+c(50,50,24,"#FF9A3D",.12)+emb_inner(4)+c(50,50,5,"#FFFFFF",.6)+dots([(12,40),(88,60),(60,10),(40,92)],"#FFB3CE",3,.7)
def art5(): return halo("#4D6BFF")+c(50,50,20,"#4D6BFF",.12)+'<g transform="translate(50 50) scale(1.2) translate(-50 -50)">'+emb_inner(5)+'</g>'+c(50,50,6,"#FFFFFF",.35)+sparkle(84,28,5,"#E8F0FF")+dots([(10,70),(90,84),(30,10)],"#E8F0FF",2.6,.7)
ART={1:art1,2:art2,3:art3,4:art4,5:art5}
def place(k,inner):
    x,y=P[k]; return f'<g transform="translate({x-S/2} {y-S/2}) scale({S/100})">{inner}</g>'
FOG=[("#252B4E",1,[(24,60,15),(40,56,19),(60,56,18),(76,60,14),(50,44,17),(34,46,13),(66,46,12)]),
     ("#323966",1,[(46,40,12),(32,44,9),(62,43,9),(52,52,10)]),
     ("#46507F",.75,[(43,35,6),(30,41,4.5),(59,39,4.5)])]
def fog(k,level):
    a,b=C[k]; g=.18+.16*level
    s=f'<ellipse cx="50" cy="54" rx="48" ry="34" fill="{a}" opacity="{g*.55:.2f}"/><ellipse cx="50" cy="54" rx="41" ry="27" fill="{a}" opacity="{g:.2f}"/>'
    s+=f'<g opacity=".22">{ART[k]()}</g>'
    s+=''.join(puffs(l,col,o) for col,o,l in FOG)
    s+='<rect x="12" y="58" width="76" height="16" rx="8" fill="#252B4E"/>'
    s+=c(40,74,6,a,.18+.2*level)+c(62,73,5,b,.16+.2*level)+c(50,30,5,a,.10+.14*level)
    return s
def current_ring(k):
    a,_=C[k]; x,y=P[k]; r=S/2
    return c(x,y,r*1.30,a,.10)+c(x,y,r*1.14,a,.14)+c(x,y,r*.98,a,.16)
# ---- scene ----
def defs(): return '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#080B1C"/><stop offset="1" stop-color="#0D1230"/></linearGradient></defs>'
def chrome(n):
    s='<rect width="540" height="960" fill="url(#bg)"/>'
    s+=f'<text x="32" y="70" {F} font-size="44" fill="#F4F6FF">Атлас</text><text x="166" y="68" {F} font-size="30" fill="#A9B1E0">{n}/50</text>'
    s+='<circle cx="478" cy="56" r="32" fill="#161B3F" stroke="#fff" stroke-opacity=".25" stroke-width="3"/><path d="M466 44L490 68M490 44L466 68" stroke="#F4F6FF" stroke-width="5" stroke-linecap="round"/>'
    s+=f'<rect x="24" y="116" width="240" height="56" rx="28" fill="#161B3F" stroke="#fff" stroke-opacity=".25" stroke-width="3"/><text x="144" y="154" text-anchor="middle" {F} font-size="26" fill="#F4F6FF">Карточки</text>'
    s+=f'<rect x="276" y="116" width="240" height="56" rx="28" fill="#7EE8FF"/><text x="396" y="154" text-anchor="middle" {F} font-size="26" fill="#0B1026">Сектора</text>'
    return s
def catmull(pts,steps=24):
    out=[]; p=[pts[0]]+pts+[pts[-1]]
    for i in range(1,len(p)-2):
        p0,p1,p2,p3=p[i-1],p[i],p[i+1],p[i+2]
        for j in range(steps):
            t=j/steps;t2=t*t;t3=t2*t
            out.append(tuple(.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in (0,1)))
    out.append(pts[-1]); return out
RIVER=[(80,1000),(185,722),(345,604),(200,486),(355,368),(245,250),(300,150)]
def river():
    pts=catmull(RIVER); d="M"+" L".join(f"{x:.1f},{y:.1f}" for x,y in pts)
    s=''.join(f'<path d="{d}" fill="none" stroke="#CFE0FF" stroke-opacity="{a}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>' for w,a in ((210,.035),(150,.045),(96,.055),(44,.065)))
    r=random.Random(11)
    for _ in range(200):
        i=r.randrange(len(pts)-1); x,y=pts[i]; x2,y2=pts[i+1]
        nx,ny=-(y2-y),(x2-x); L=math.hypot(nx,ny) or 1; o=r.gauss(0,32)
        X,Y=x+nx/L*o,y+ny/L*o
        if Y<192: continue
        s+=c(X,Y,r.choice([1,1,1.4,1.8]),"#E8F0FF",r.choice([.3,.45,.65]))
    for _ in range(8):
        i=r.randrange(len(pts)); x,y=pts[i]
        if y<200: continue
        s+=sparkle(x+r.gauss(0,28),y+r.gauss(0,20),4,"#E8F0FF")
    return s
def bgstars():
    r=random.Random(3); return ''.join(c(r.uniform(8,532),r.uniform(192,932),r.choice([1,1,1.4]),"#CFE0FF",r.choice([.2,.3,.45])) for _ in range(60))
def gem(x,y,sz):
    h=sz/2; return f'<path d="M{x} {y-h}L{x+h*.8} {y}L{x} {y+h}L{x-h*.8} {y}Z" fill="#FFD36B"/><path d="M{x} {y-h}L{x+h*.8} {y}L{x} {y}Z" fill="#fff" opacity=".35"/>'
def lab(k,st,n=0):
    x,y=P[k]; right=x<270; tx=x+S/2+4 if right else x-S/2-4; anc="start" if right else "end"
    if st in("open","current"):
        a="1" if st=="current" else ".8"; col="#6BE3A0" if n==K[k] else "#7EE8FF"
        return f'<text x="{tx}" y="{y}" text-anchor="{anc}" {F} font-size="20" fill="#F4F6FF" opacity="{a}">{NAMES[k]}</text><text x="{tx}" y="{y+24}" text-anchor="{anc}" {F} font-size="18" fill="{col}" opacity=".8">{n}/{K[k]}</text>'
    if st=="next":
        t=str(PRICE[k]); w=len(t)*12+22; gx=tx+8 if right else tx-w+8
        return gem(gx,y,22)+f'<text x="{gx+14}" y="{y+7}" {F} font-size="20" fill="#FFD36B">{t}</text>'
    return ''
def emblem(k,x,y,size):
    t=open(os.path.join(EMB,f"sector-{k}.svg")).read()
    return t.replace('<svg xmlns="http://www.w3.org/2000/svg" ',f'<svg x="{x}" y="{y}" width="{size}" height="{size}" ',1)
def plate(k,n):
    s='<rect x="22" y="800" width="496" height="132" rx="28" fill="#1B1F4A" stroke="#fff" stroke-opacity=".25" stroke-width="3"/>'+emblem(k,42,822,88)
    s+=f'<text x="146" y="852" {F} font-size="26" fill="#F4F6FF">{NAMES[k]}</text><text x="146" y="886" {F} font-size="20" fill="#A9B1E0">видов: {K[k]}</text><text x="146" y="914" {F} font-size="20" fill="#7EE8FF">{n}/{K[k]}</text>'
    s+='<rect x="350" y="838" width="150" height="56" rx="28" fill="#7EE8FF"/>'+gem(384,866,26)+f'<text x="402" y="876" {F} font-size="26" fill="#0B1026">{PRICE[k]}</text>'
    return s
def sel(k):
    x,y=P[k]; return f'<circle cx="{x}" cy="{y}" r="{S/2+6}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>'
FOG_BODY="#1A1F3D"
def edge_y(maxopen): return P[maxopen][1]-70
def fog_wall(maxopen):
    if maxopen>=5: return ''
    e=edge_y(maxopen); r=random.Random(5); s=''
    s+=f'<rect x="-10" y="180" width="560" height="{e-50-180:.0f}" fill="{FOG_BODY}"/>'
    # big irregular billows (body)
    x=-40
    while x<580:
        rr=r.uniform(46,74); s+=c(x,e-50+r.uniform(-14,10),rr,FOG_BODY); x+=rr*r.uniform(.9,1.3)
    # lighter billow tops near the edge
    x=-30
    while x<580:
        rr=r.uniform(28,44); s+=c(x,e-22+r.uniform(-10,8),rr,"#232A52"); x+=rr*r.uniform(1.2,1.8)
    # wisps below the edge
    for _ in range(9):
        cx=r.uniform(0,540); cy=e+r.uniform(-6,26)
        s+=f'<ellipse cx="{cx:.0f}" cy="{cy:.0f}" rx="{r.uniform(55,110):.0f}" ry="{r.uniform(7,13):.0f}" fill="#323A6A" opacity="{r.choice([.25,.32,.4])}"/>'
    for _ in range(5):
        cx=r.uniform(0,540); cy=e-r.uniform(8,30)
        s+=f'<ellipse cx="{cx:.0f}" cy="{cy:.0f}" rx="{r.uniform(60,120):.0f}" ry="{r.uniform(8,14):.0f}" fill="#2C3463" opacity=".55"/>'
    # inner depth and stars
    for _ in range(5):
        y=r.uniform(210,e-80)
        s+=f'<ellipse cx="{r.uniform(40,500):.0f}" cy="{y:.0f}" rx="{r.uniform(90,160):.0f}" ry="{r.uniform(30,50):.0f}" fill="#20264C" opacity=".7"/>'
    for _ in range(26):
        y=r.uniform(196,e-40); s+=c(r.uniform(10,530),y,r.choice([1,1.3,1.8]),"#CFE0FF",r.choice([.2,.3,.45]))
    for _ in range(3):
        y=r.uniform(220,e-70); s+=sparkle(r.uniform(40,500),y,4,"#CFE0FF")
    return s
def fog_glow(k,nxt):
    a,b=C[k]; x,y=P[k]; m=1.8 if nxt else 1
    return c(x,y,92,a,.07*m)+c(x,y,72,a,.10*m)+c(x,y,52,a,.13*m)+c(x+14,y-10,30,b,.10*m)+c(x,y,18,a,.14*m)
def scene(st,total,prog,extra=''):
    s=chrome(total)+bgstars()+river()
    mo=max(k for k in P if st[k] in("open","current"))
    for k in P:
        if st[k]=="current": s+=current_ring(k)
    for k in P:
        if st[k] in("open","current"): s+=place(k,ART[k]())
    s+=fog_wall(mo)
    for k in P:
        if k>mo: s+=fog_glow(k,st[k]=="next")
    for k in P: s+=lab(k,st[k],prog.get(k,0))
    return s+extra
def write(name,body):
    open(os.path.join(OUT,name+".svg"),"w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960" width="540" height="960">{defs()}{body}</svg>')
A={1:"current",2:"next",3:"locked",4:"locked",5:"locked"}
B={1:"open",2:"current",3:"open",4:"next",5:"locked"}
PB={1:8,2:6,3:3}
write("1-start",scene(A,1,{1:1}))
C4={1:"open",2:"open",3:"open",4:"current",5:"next"}
write("4-late",scene(C4,31,{1:8,2:9,3:7,4:2}))
write("2-mid",scene(B,17,PB))
write("3-plate",scene(B,17,PB,sel(4)+plate(4,0)))
# region sheet: each art open and fogged, at 160 and 80 px
sheet='<rect width="1000" height="230" fill="#0B1026"/>'
for k in P:
    x=20+(k-1)*196
    sheet+=f'<g transform="translate({x} 20) scale(1.6)">{ART[k]()}</g>'
    sheet+=f'<text x="{x+80}" y="212" text-anchor="middle" {F} font-size="20" fill="#A9B1E0">{k} · {NAMES[k]}</text>'
open(os.path.join(OUT,"5-regions.svg"),"w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 230" width="1000" height="230">{sheet}</svg>')
# standalone region assets preview (100 box) for size estimate
for k in P:
    open(os.path.join(OUT,f"_region-{k}.svg"),"w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{ART[k]()}</svg>')
