#!/usr/bin/env python3
"""Écarts entre une base de référence (sauvegarde finale restaurée, intacte) et la base vivante du VPS.
Produit un rapport et un SQL rejouable sur l'ancienne production (créations, modifications, suppressions).
Usage : python3 -I delta.py <base_reference> <base_vivante> <dossier_sortie>"""
import json, subprocess, sys, os, collections
ref, live, out = sys.argv[1:4]; os.makedirs(out, mode=0o700, exist_ok=True)
def q(db, sql):
    r = subprocess.run(["docker","exec","-i","mbl-db","psql","-U","mbl_admin","-d",db,"-XAtq","-v","ON_ERROR_STOP=1"],
                       input=sql, capture_output=True, text=True, check=True)
    return r.stdout.strip()
meta = json.loads(q(live, r"""
SELECT json_agg(t) FROM (
 SELECT c.oid::regclass::text AS tbl,
  (SELECT json_agg(a.attname ORDER BY k.ord) FROM unnest(i.indkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum) AS pk,
  (SELECT json_agg(json_build_object('n',a.attname,'always',a.attidentity='a','gen',a.attgenerated<>'') ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS cols,
  (SELECT json_agg(DISTINCT f.confrelid::regclass::text) FROM pg_constraint f WHERE f.conrelid=c.oid AND f.contype='f' AND f.confrelid<>c.oid) AS parents
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_index i ON i.indrelid=c.oid AND i.indisprimary
 WHERE c.relkind='r' AND n.nspname NOT IN ('pg_catalog','information_schema')) t"""))
nopk = q(live, "SELECT string_agg(c.oid::regclass::text, ',') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname NOT IN ('pg_catalog','information_schema') AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND i.indisprimary)")
# ordre topologique parents -> enfants
order, seen = [], set(); by = {m["tbl"]: m for m in meta}
def visit(t):
    if t in seen or t not in by: return
    seen.add(t); [visit(p) for p in (by[t]["parents"] or [])]; order.append(t)
for t in sorted(by): visit(t)
report, ins_sql, upd_sql, del_sql = [], [], [], []
def rows(db, m):
    pk = ",".join(f'x."{c}"' for c in m["pk"])
    j = q(db, f"SELECT coalesce(json_agg(json_build_object('k', json_build_array({pk}), 'h', md5(x::text), 'r', to_jsonb(x))), '[]') FROM {m['tbl']} x")
    return {json.dumps(e["k"]): e for e in json.loads(j)}
def lit(v): return "$mbl$" + json.dumps(v, ensure_ascii=False) + "$mbl$"
for t in order:
    m = by[t]; a, b = rows(ref, m), rows(live, m)
    ins = [b[k]["r"] for k in b if k not in a]; dele = [a[k]["r"] for k in a if k not in b]
    upd = [b[k]["r"] for k in b if k in a and a[k]["h"] != b[k]["h"]]
    report.append((t, len(ins), len(upd), len(dele)))
    cols = [c["n"] for c in m["cols"] if not c["gen"]]; setc = [c["n"] for c in m["cols"] if not c["gen"] and not c["always"] and c["n"] not in m["pk"]]
    cl = ",".join(f'"{c}"' for c in cols); ov = " OVERRIDING SYSTEM VALUE" if any(c["always"] for c in m["cols"]) else ""
    pkc = ",".join(f'"{c}"' for c in m["pk"]); pkr = ",".join(f'r."{c}"' for c in m["pk"])
    if ins: ins_sql.append(f"INSERT INTO {t} ({cl}){ov} SELECT {cl} FROM jsonb_populate_recordset(NULL::{t}, {lit(ins)});")
    if upd and setc: upd_sql.append(f"UPDATE {t} x SET ({','.join(chr(34)+c+chr(34) for c in setc)}) = ROW({','.join('r.'+chr(34)+c+chr(34) for c in setc)}) FROM jsonb_populate_recordset(NULL::{t}, {lit(upd)}) r WHERE ({','.join('x.'+chr(34)+c+chr(34) for c in m['pk'])}) = ({pkr});")
    if dele: del_sql.insert(0, f"DELETE FROM {t} WHERE ({pkc}) IN (SELECT {pkr} FROM jsonb_populate_recordset(NULL::{t}, {lit(dele)}) r);")
seqs = q(live, r"""SELECT string_agg(format('SELECT setval(%L, GREATEST((SELECT last_value FROM %s), %s));', s.schemaname||'.'||s.sequencename, quote_ident(s.schemaname)||'.'||quote_ident(s.sequencename), coalesce(s.last_value,1)), E'\n') FROM pg_sequences s WHERE s.schemaname NOT IN ('pg_catalog')""")
with open(f"{out}/replay.sql", "w", opener=lambda p, f: os.open(p, f, 0o600)) as f:
    f.write("-- Rejoue sur l'ancienne production les changements faits sur le VPS depuis la sauvegarde finale\nBEGIN;\n")
    f.write("\n".join(ins_sql + upd_sql + del_sql) + "\n" + (seqs or "") + "\nCOMMIT;\n")
with open(f"{out}/report.tsv", "w") as f:
    f.write("table\tcréées\tmodifiées\tsupprimées\n"); [f.write("%s\t%d\t%d\t%d\n" % r) for r in report]
changed = [r for r in report if any(r[1:])]
print(f"tables comparées : {len(report)} ; sans clé primaire (non couvertes) : {nopk or 'aucune'}")
for r in changed: print("  %-38s +%d ~%d -%d" % r)
print(f"SQL de rejeu : {out}/replay.sql")
