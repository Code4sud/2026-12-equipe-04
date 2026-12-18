#!/usr/bin/env python3
"""Tranche decisive : les codes -EQn sont-ils relis a leur souche par id_equivalence ?"""
import csv, os
from collections import defaultdict

R = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(R, "audit-eqn.txt")


def load(p):
    t = open(p, "rb").read().decode("utf-8", errors="replace").splitlines()
    r = csv.DictReader(t, delimiter=";")
    return [dict(x) for x in r]


L = []
for dos in ("backend/data", "backend/data-fictif"):
    b = os.path.join(R, dos)
    if not os.path.isdir(b):
        continue
    st = load(os.path.join(b, "stocks_magasins.csv"))
    eq = load(os.path.join(b, "referentiel_equivalences.csv"))
    L.append("\n===== %s =====" % dos)

    # groupe = ensemble de id_piece partageant un meme id_equivalence
    grp = defaultdict(set)
    for r in eq:
        g = (r.get("id_equivalence") or "").strip()
        p = (r.get("id_piece") or "").strip()
        if g and p:
            grp[g].add(p)
    tailles = sorted((len(v) for v in grp.values()), reverse=True)
    L.append("groupes d'equivalence : %d | tailles : 1=%d  2=%d  >2=%d (max %d)" % (
        len(grp), sum(1 for t in tailles if t == 1), sum(1 for t in tailles if t == 2),
        sum(1 for t in tailles if t > 2), max(tailles) if tailles else 0))

    # une paire souche / -EQn partage-t-elle un groupe ?
    codes = {(r.get("id_piece") or "").strip() for r in st}
    eqn = sorted(c for c in codes if "-EQ" in c)
    par_groupe = {}
    for g, ps in grp.items():
        for p in ps:
            par_groupe.setdefault(p, set()).update(ps)
    lies = [c for c in eqn if len(par_groupe.get(c, {c})) > 1]
    L.append("codes -EQn presents en stock : %d | relis a une autre piece via id_equivalence : %d"
             % (len(eqn), len(lies)))
    if lies:
        L.append("   OK exemples : %s" % lies[:3])
    ex = eqn[:3]
    for c in ex:
        souche = c.split("-EQ")[0]
        g = sorted(par_groupe.get(c, []))
        L.append("   %s : souche %s %s en stock | groupe d'equivalence = %s"
                 % (c, souche, "PRESENT" if souche in codes else "ABSENT", g[:4]))

    # combien de lignes de stock auraient une cascade niveau 1 operationnelle
    # (equivalence TrouVEE chez un AUTRE magasin)
    stock_par_piece = defaultdict(list)
    for r in st:
        stock_par_piece[(r.get("id_piece") or "").strip()].append(
            (r.get("id_magasin"), int(float(r.get("stock_physique") or 0))))
    utiles = 0
    total = 0
    for p, occ in stock_par_piece.items():
        total += 1
        autres = set()
        for q in par_groupe.get(p, {p}):
            if q == p:
                continue
            for mag, q2 in stock_par_piece.get(q, []):
                if q2 > 0 and mag not in {m for m, q3 in occ if q3 > 0}:
                    autres.add((q, mag, q2))
        if autres:
            utiles += 1
    L.append("pieces en stock ayant au moins une equivalence stockee ailleurs : %d / %d (%.1f%%)"
             % (utiles, total, 100.0 * utiles / max(total, 1)))
    # repli typo : designations proches
    L.append("（rappel) designation generees 'Piece Divers' : %d / %d"
             % (sum(1 for r in st if (r.get("designation") or "").startswith("Pièce Divers")), len(st)))

open(OUT, "w", encoding="utf-8").write("\n".join(L) + "\n")
print("OK")
