import os,random,sys,time,itertools
root=sys.argv[1]; random.seed(4); now=1798243200
F={
"01 Projects":["Kitchen renovation","Second novel","Podcast pilot","Garden studio","Language exchange","Website redesign","Choir tour","Family archive","Marathon plan","Board game prototype","Beehive build","Photo book 2026","Workshop in Lisbon","Tax return","Letterpress cards","River clean-up","Short film","Moving house","Reading challenge","Bike restoration"],
"02 Reading notes":["The Left Hand of Darkness","Invisible Cities","The Dispossessed","Middlemarch","Piranesi","Braiding Sweetgrass","The Name of the Rose","Orlando","Gilead","The Waves","Austerlitz","Wolf Hall","Kindred","The Master and Margarita","Moby-Dick","Silent Spring","The Overstory","Ficciones","Beloved","Station Eleven","A Wizard of Earthsea","The Tombs of Atuan","The Odyssey","Emma","Dracula"],
"03 Ideas":["Maps as memory","Attention is a tide","Small tools","Slow software","The commonplace book","Gardens and cities","Letters never sent","Desire paths","Useful friction","Edges of a village","Names for weather","What libraries know","The long afternoon","Repair as a craft","Notes that argue","Rooms with two doors","Borrowed light","Invisible labour","A theory of shelves","Salt roads","Night trains","Weather in novels","Unfinished things","Walking and thinking"],
"04 People":["Ada Lovelace","Ursula K. Le Guin","Jorge Luis Borges","Rachel Carson","Italo Calvino","Virginia Woolf","Aunt Rosalind","Dr. Okafor","Marta from choir","The Hendersons","Professor Lind","Uncle Piet","Toshiko","Samir","Elena","Old Mr. Finch","Nadia","Captain Bligh"],
"Journal":[f"2026-{m:02d}-{d:02d}" for m in range(1,13) for d in (2,6,11,15,19,24,28)],
"Recipes":["Sourdough","Lemon tart","Miso soup","Dal","Rye crispbread","Plum jam","Pho","Leek and potato soup","Focaccia","Tahini cookies","Kimchi","Fish pie","Apricot chutney","Barley broth"],
"Garden":["Compost","Tomatoes","Apple tree","Frost dates","Bee plants","Pond","Seed swap","Slugs","Roses","Herb spiral","Water butt","Winter beds"],
"Travel":["Lisbon","Orkney","Kyoto","Trieste","Night ferry to Bergen","Sardinia","Packing list","Harris and Lewis","Tbilisi","Ljubljana","Istanbul","Faroe Islands"],
"World of Aldermoor":["The Drowned Abbey","Sable Marches","Queen Ysolde","The Glass Guild","Tidewardens","Fall of Harrowgate","The Lantern War","Ember Coast","Thornwick","Brother Aldous","The Hollow Crown","Saltmere","The Long Causeway","Order of the Wren","Greywater","Kestrel Pass","The Ninth Bell","Mirefolk"],
}
extra={"02 Reading notes":("Chapter notes: ",["Borges","Calvino","Woolf","Carson","Le Guin","Melville","Eliot","Sebald"]),"03 Ideas":("On ",["maps","tides","silence","lists","margins","ladders","fog","keys","thresholds","ink","echoes","harbours","clocks","bridges","dust","orchards"]),"01 Projects":("Log: ",["kitchen","novel","podcast","studio","choir","archive","bike","film"])}
allp=[];by={}
for f,t in F.items():
    t=list(t)
    if f in extra: t+=[extra[f][0].replace(':',' -')+x for x in extra[f][1]]
    by[f]=t; allp+= [(f,x) for x in t]
hubs={"01 Projects":"Second novel","02 Reading notes":"Invisible Cities","03 Ideas":"Maps as memory","04 People":"Ursula K. Le Guin","Journal":"2026-12-24","Recipes":"Sourdough","Garden":"Apple tree","Travel":"Trieste","World of Aldermoor":"Queen Ysolde"}
pref={"01 Projects":["03 Ideas","World of Aldermoor","04 People"],"02 Reading notes":["03 Ideas","04 People"],"03 Ideas":["02 Reading notes","01 Projects"],"04 People":["02 Reading notes","01 Projects"],"Journal":["01 Projects","04 People","Garden"],"Recipes":["Garden","Recipes"],"Garden":["Recipes","Journal"],"Travel":["Travel","03 Ideas"],"World of Aldermoor":["01 Projects","World of Aldermoor"]}
for f,t in allp:
    os.makedirs(f"{root}/{f}",exist_ok=True); L=[]
    orphan=(f=="Journal" and random.random()<.35) or random.random()<.08
    if not orphan:
        if t!=hubs[f] and random.random()<.55: L.append(hubs[f])
        for _ in range(random.randint(1,4)):
            g=f if random.random()<.7 else random.choice(pref[f]); L.append(by[g][int(random.random()**1.8*len(by[g]))])
    p=f"{root}/{f}/{t}.md"; open(p,"w").write(f"Some thoughts about {t.lower()}.\n\n"+"\n".join(f"- [[{x}]]" for x in dict.fromkeys(L) if x!=t)+"\n")
    if f=="Journal":
        a=(now-time.mktime(time.strptime(t,"%Y-%m-%d")))
    else: a=random.random()**2.6*800*86400
    os.utime(p,(now-max(3600,a),)*2)
print(len(allp))
