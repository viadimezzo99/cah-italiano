"""Aggiunge una serie di carte (es. social1.py) a data/cards.json, data/carte.txt e alla tabella dell'umorismo, poi classifica e unisce le etichette.

Uso:  python3 tools/social_cards/build_social.py social1 "Satira dei social, serie 1"

Parte sempre dallo stato salvato in git (git checkout dei tre file di dati), quindi si può rilanciare finché la serie non è committata;
una volta committata una serie non va rilanciata (le carte esistono già e lo script si ferma). Le carte esistenti non vengono toccate.
"""
import os, sys, json, subprocess, importlib
HERE=os.path.dirname(os.path.abspath(__file__))
ROOT=os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
mod = importlib.import_module(sys.argv[1]); title = sys.argv[2]
def run(*a): subprocess.check_call(list(a), cwd=ROOT)
# parte sempre dallo stato salvato in git
run("git","checkout","data/cards.json","data/carte.txt","tools/humor/tags_raw.txt")
p=f"{ROOT}/data/cards.json"; d=json.load(open(p,encoding="utf-8"))
nw=max(int(c["id"][1:]) for c in d["white"])+1; nb=max(int(c["id"][1:]) for c in d["black"])+1
old_w={c["text"].lower() for c in d["white"]}; old_b={c["text"].lower() for c in d["black"]}
tags=[]
for t,cat,h in mod.WHITE:
    assert t.lower() not in old_w, t
    d["white"].append({"id":f"w{nw:03d}","text":t,"cat":cat}); tags.append((nw,h)); nw+=1
for b in mod.BLACK:
    assert b.lower() not in old_b, b
    n=min(3,max(1,b.count("____")))
    d["black"].append({"id":f"b{nb:03d}","text":b,"cat":{1:"1 risposta",2:"2 risposte",3:"3 risposte"}[n],"blanks":b.count("____")}); nb+=1
json.dump(d,open(p,"w",encoding="utf-8"),ensure_ascii=False,indent=1); open(p,"a").write("\n")
tp=f"{ROOT}/tools/humor/tags_raw.txt"; raw=open(tp,encoding="utf-8").read()
raw+=("" if raw.endswith("\n") else "\n")+f"# {title}\n"+"".join(f"{i} {h}\n" for i,h in tags)
open(tp,"w",encoding="utf-8").write(raw)
cp=f"{ROOT}/data/carte.txt"; txt=open(cp,encoding="utf-8").read()
txt+=("" if txt.endswith("\n") else "\n")+f"\n# {title}\n"+"".join(t+"\n" for t,_,_ in mod.WHITE)+"".join(b+"\n" for b in mod.BLACK)
open(cp,"w",encoding="utf-8").write(txt)
run("node","tools/classify_cards.mjs"); run("python3","tools/humor/merge_tags.py")
# la classificazione è stata rifatta per tutte: si rimette com'era ciò che non è nuovo (nessuna modifica alle carte esistenti)
d=json.load(open(p,encoding="utf-8")); old=json.loads(subprocess.check_output(["git","show","HEAD:data/cards.json"],cwd=ROOT).decode())
oldw={c["id"]:c for c in old["white"]}
for c in d["white"]:
    cid = c["id"]
    if cid in oldw: c.clear(); c.update(oldw[cid])
json.dump(d,open(p,"w",encoding="utf-8"),ensure_ascii=False,indent=1); open(p,"a").write("\n")
print("nuove bianche:",len(mod.WHITE),"nuove nere:",len(mod.BLACK))
