"""Confronta il foglio Excel con l'app Salesiani. Non modifica mai l'Excel e non si collega a nulla.
  aggiorna.py stati FILE.xlsx elenco.txt   -> stati verificati nell'app da riportare nell'Excel
  aggiorna.py invio FILE.xlsx elenco.txt   -> blocchi di testo con le sole differenze da inviare all'app
elenco.txt contiene il testo sotto "Elenco per il confronto" di aggiorna.html, copiato tale e quale."""
import sys, json, hashlib, datetime as dt, openpyxl
def d(v): return v.strftime('%Y-%m-%d') if isinstance(v,(dt.datetime,dt.date)) else None
def testo(o): return json.dumps(o,ensure_ascii=False,separators=(',',':'))
def sha(t,n=16): return hashlib.sha256(t.encode()).hexdigest()[:n]
def firma(o): return {**o,'impronta':sha(testo(o),8)}
def s(v): return str(v).strip() if v is not None and str(v).strip() else None
def leggi(f):
    wb=openpyxl.load_workbook(f,data_only=True); att=[];voti=[];ann=[]
    for foglio in('Attività','Completate'):
        for r in wb[foglio].iter_rows(min_row=2,max_col=15,values_only=True):
            if not r[0]: continue
            if not d(r[1]): sys.exit(f'{r[0]}: data di consegna mancante o non valida')
            n=s(r[7]); a=dict(id=s(r[0]),consegna=d(r[1]),presunta=bool(n and r[4]=='Interrogazione' and 'presunta' in n),materia=s(r[3]),tipo=s(r[4]),
              descrizione=s(r[5]),assegnata=d(r[8]),inserita=d(r[9]),archiviata=(d(r[11]) or d(r[1])) if foglio=='Completate' else None,
              rif_registro=s(r[10]),testo_registro=s(r[14]),avvertenza=n,stato=s(r[6]) or 'Da fare')
            if a['stato'] not in('Da fare','Parziale','Ripassare','Fatto'): sys.exit(f"{a['id']}: stato non previsto {a['stato']!r}")
            if a['tipo'] not in('Compito','Verifica','Interrogazione','Materiale') or not a['materia'] or not a['descrizione']: sys.exit(f"{a['id']}: tipo, materia o descrizione non validi")
            att.append(firma(a))
    if len({a['id'] for a in att})!=len(att): sys.exit('ID duplicati nel file')
    for r in wb['Voti'].iter_rows(min_row=2,max_col=24,values_only=True):
        if s(r[0]) and d(r[1]) and isinstance(r[2],(int,float)):
            v=int(r[2]) if float(r[2]).is_integer() else r[2]
            voti.append(firma(dict(materia=s(r[0]),data=d(r[1]),voto=v,tipo=s(r[3]),descrizione=s(r[4]),periodo=s(r[8]))))
        if s(r[17]) and d(r[18]): ann.append(firma(dict(materia=s(r[17]),data=d(r[18]),codice=s(r[19]) or '?',significato=s(r[20]),descrizione=None if s(r[21])=='(nessuna descrizione)' else s(r[21]))))
    return att,voti,ann
def elenco(f):
    t=open(f,encoding='utf-8').read().strip(); h,_,j=t.partition('|')
    if sha(j)!=h: sys.exit('elenco.txt non è una copia fedele dell'elenco nella pagina: ricopialo')
    return json.loads(j)
if __name__=='__main__':
    cmd,f,e=sys.argv[1:4]; att,voti,ann=leggi(f); E=elenco(e); app={x[0]:(x[1],x[2]) for x in E['attivita']}; oggi=dt.date.today()
    if cmd=='stati':
        out=[]
        for a in att:
            v=app.get(a['id'],(None,None))[1]
            if not v or v==a['stato']: continue
            if a['archiviata'] is None: out.append(dict(id=a['id'],foglio='Attività',da=a['stato'],a=v))
            elif a['consegna']>=oggi.isoformat(): out.append(dict(id=a['id'],foglio='Completate',da=a['stato'],a=v,riporta_in_attivita=True))
        print(json.dumps(out,ensure_ascii=False,indent=1))
    elif cmd=='invio':
        lim=(oggi-dt.timedelta(days=29)).isoformat()
        righe=[('attivita',a) for a in att if app.get(a['id'],(None,))[0]!=a['impronta'] and (a['id'] in app or a['consegna']>=lim)]
        base={}
        for k,xs in(('voti',voti),('annotazioni',ann)):
            ci=set(E[k]); ora={x['impronta'] for x in xs}
            righe+=[(k,x) for x in xs if x['impronta'] not in ci]
            if ci-ora: base[k+'_togli']=sorted(ci-ora)
        if len(base.get('voti_togli',[]))>5: sys.exit('Troppi voti da togliere: il foglio Voti va controllato prima di inviare')
        blocchi=[base]
        for k,x in righe:
            if len(testo(blocchi[-1]))+len(testo(x))>4000: blocchi.append({})
            blocchi[-1].setdefault(k,[]).append(x)
        blocchi[-1]['ultimo']=True
        print(f'{len(righe)} differenze, {len(blocchi)} blocchi da inviare in ordine, uno alla volta:')
        for b in blocchi: print(f'\n{sha(testo(b))}|{testo(b)}')
    else: sys.exit(__doc__)
