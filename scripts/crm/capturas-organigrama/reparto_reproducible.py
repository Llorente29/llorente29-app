import math
r = lambda x: math.floor(x + 0.5)  # redondeo hacia arriba en el ,5 (82,5 → 83), como la tabla del §11.3
# Reparto reproducible: uno a uno al % más bajo del momento; empate → más sitio (cap - n); nadie pasa del 100 %.
A = {
 'fiscal':  dict(cap=dict(bruno=240,carla=130,dario=320,elena=280), b=dict(bruno=170,carla=96,dario=160,elena=178), g=dict(carla=22,elena=39), n=147),
 'contable':dict(cap=dict(fabio=300,gloria=320,hugo=340), b=dict(fabio=200,gloria=260,hugo=220), g=dict(gloria=40,fabio=30), n=48),
 'laboral': dict(cap=dict(irene=220,jaime=240,lucia=280), b=dict(irene=150,jaime=240,lucia=190), g=dict(irene=10,lucia=20), n=30),
 'renta':   dict(cap=dict(marco=40,nerea=620,oscar=560), b=dict(marco=38,nerea=480,oscar=450), g=dict(nerea=20,oscar=20), n=13),
 'general': dict(cap=dict(ana=260,oscar=240), b=dict(ana=215,oscar=180), g=dict(oscar=13), n=7),
}
tot=0
for k,a in A.items():
    base={p:a['b'][p]+a['g'].get(p,0) for p in a['cap']}
    cur=dict(base); log=[]
    for i in range(a['n']):
        cand=[p for p in cur if cur[p]+1<=a['cap'][p]]
        p=min(cand,key=lambda p:(cur[p]/a['cap'][p], -(a['cap'][p]-cur[p])))
        log.append((p, r(100*cur[p]/a['cap'][p])))
        cur[p]+=1
    T=sum(cur.values()); tot+=T
    print(k, 'total',T,'bitrix',sum(a['b'].values()),'grupo',sum(a['g'].values()),'carga',a['n'])
    for p in a['cap']:
        print(f"  {p:7} b{a['b'][p]:4} g{a['g'].get(p,0):3} base {base[p]:4} ({r(100*base[p]/a['cap'][p])}%) +{cur[p]-base[p]:3} -> {cur[p]:4}/{a['cap'][p]} = {r(100*cur[p]/a['cap'][p])}%")
    print('  primeros:',log[:3],'ultimos:',log[-2:])
print('TOTAL',tot)
