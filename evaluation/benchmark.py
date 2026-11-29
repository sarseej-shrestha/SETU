"""Frozen synthetic comparison. Hidden trajectories and accounting belong to the evaluator."""
import argparse
import copy
import hashlib
import json
import random
import statistics
import time
from fractions import Fraction
from pathlib import Path

from feasibility_reference import Activity, verify_trace
from setu.planner.actions import command_sets
from setu.planner.policies import solve
from setu.planner.wire import PlannerInput

ROOT=Path(__file__).resolve().parents[1]
MANIFEST=ROOT/"evaluation/frozen-policy-v1.json"
FIXTURE=ROOT/"tests/fixtures/reference/parallel-access.json"
BASELINES=("immediate_robust","time_aware_greedy","broad_inspection","targeted_inspection")
FAMILIES=("no_inspection_needed","irrelevant_inspection","parallel_inspection","inspection_too_slow","inconclusive","correlated_failures","mid_traversal_closure","unsafe_recovery","inaccessible_depot","exhausted_stock","committed_crew","delayed_forecast","disconnected","missing_demand","duplicate_out_of_order","simple_dispatch_wins")


def generate(family,seed):
    p=json.loads(FIXTURE.read_text())
    rng=random.Random(seed)
    p["crews"][1]["available_s"]=rng.randrange(3)
    p["actions"][1]["duration_s"]+=rng.randrange(4)
    p["services"][0]["people"]=rng.randint(7,12)
    if family in ("no_inspection_needed","irrelevant_inspection","simple_dispatch_wins"):
        for w in p["worlds"]:w["closures"]=[]
    if family=="irrelevant_inspection":
        p["worlds"][0]["closures"]=[["alternate",58,60]]
    if family=="parallel_inspection":
        p["edges"].append(dict(id="always",start="depot",end="south",mode="van",seconds=2,closed=[]))
        p["routes"].append(dict(origin="depot",destination="south",paths=[["always"]]))
        p["safe_wait"].append("south")
        p["services"].append(dict(origin="south",people=5,rate_ml_h=360,throughput_ml_h=1800,initial_ml=0,reachable=[[0,60]]))
        p["actions"].append(dict(id="south",kind="respond",target_node="south",target="south",required="deliver",duration_s=2,load_ml=30,cost=1))
        # Return leg from the sensor site to the depot is deliberately unavailable.
        # Parallel work can be feasible even when another delivery after inspection is not.
    if family=="inspection_too_slow":p["actions"][1]["duration_s"]=60
    if family=="inconclusive":
        for w in p["worlds"]:w["outcomes"].append("inconclusive")
    if family=="correlated_failures":p["worlds"][1]["closures"].append(["alternate",0,60])
    if family=="mid_traversal_closure":p["worlds"][1]["closures"]=[["tank",2,18]]
    if family=="unsafe_recovery":p["safe_wait"].remove("tank")
    if family=="inaccessible_depot":
        for c in p["crews"]:c["node"]="gauge"
    if family=="exhausted_stock":p["stock_ml"]=0
    if family=="committed_crew":p["crews"][0]["available_s"]=61
    if family=="delayed_forecast":
        # Until the forecast is available, both crossing trajectories remain compatible.
        for w in p["worlds"]:w["outcomes"]=["inconclusive"]
        p["assumptions"].append("Forecast issued after this planning horizon; withheld from both policies.")
    if family=="disconnected":p["routes"]=[]
    if family=="missing_demand":p["services"][0]["people"]=None
    if family=="simple_dispatch_wins":p["actions"][1]["cost"]=20
    return p


def account(case,world,commands):
    m=case.menu
    moves=[]
    for c in commands:
        moves.append(Activity(c.crew,c.start_s,c.finish_s,draw_lot="dispatch" if c.load_ml else None,draw_ml=c.load_ml))
        for leg in c.route:
            edge=m.graph[leg.edge]
            bans=list(edge.closed)+[(lo,hi) for eid,lo,hi in world.closures if eid==leg.edge]
            if any(lo<leg.arrive_s and leg.depart_s<hi for lo,hi in bans):raise ValueError("forbidden traversal")
    verify_trace(moves,horizon_s=m.horizon_s,crews=[c.id for c in m.crews],commitments={c.id:[(0,c.available_s)] for c in m.crews},closures={},stock_ml={"dispatch":m.stock_ml})
    loss=Fraction()
    coverage=Fraction()
    actions={a.id:a for a in m.actions}
    for s in case.services:
        # ml multiplied by 3600 permits integer water accounting on each second.
        inventory=s.initial_ml*3600
        released={}
        for c in commands:
            if c.load_ml and actions[c.action].target==s.origin:
                released[c.finish_s]=released.get(c.finish_s,0)+3600*c.load_ml
        for t in range(m.horizon_s):
            inventory+=released.get(t,0)
            cap=min(s.people*s.rate_ml_h,s.throughput_ml_h) if any(a<=t<b for a,b in s.reachable) else 0
            if t==case.deadline_s and inventory>0:coverage+=Fraction(cap,s.rate_ml_h)
            draw=min(cap,inventory)
            if t+1==m.horizon_s==case.deadline_s and inventory>0 and inventory>=cap:coverage+=Fraction(cap,s.rate_ml_h)
            inventory-=draw
            loss+=Fraction(s.people*s.rate_ml_h-draw,3600*s.rate_ml_h)
    return loss,coverage/sum(s.people for s in case.services)


def dispatch(case,worlds,choices,previous=()):
    # Time-aware greedy ranks each available joint dispatch by service from that
    # dispatch alone; it can make another dispatch at the common follow-up epoch.
    def key(cs):
        metrics=[account(case,w,previous+cs) for w in worlds]
        return max(v[0] for v in metrics),-min(v[1] for v in metrics),len(cs),tuple(c.action for c in cs)
    return min(choices,key=key)


def baseline(case,name):
    m=case.menu
    choices=list(command_sets(m,case.worlds))
    inspection_ids={a.id for a in m.actions if a.kind=="inspect"}
    inspect=[cs for cs in choices if any(c.action in inspection_ids for c in cs)]
    immediate=[cs for cs in choices if cs not in inspect]
    diverse=len({tuple(w.closures) for w in case.worlds})>1
    informative=len({tuple(sorted(w.outcomes)) for w in case.worlds})>1
    if name=="broad_inspection":take=bool(inspect and len(case.worlds)>1)
    elif name=="targeted_inspection":take=bool(inspect and diverse and informative)
    elif name=="time_aware_greedy":take=bool(inspect and diverse and informative and not any(immediate))
    else:take=False
    initial=dispatch(case,case.worlds,inspect if take else immediate)
    inspection=next((c for c in initial if c.action in inspection_ids),None)
    epoch=inspection.finish_s if inspection else max((c.finish_s for c in initial),default=0)
    groups={}
    for world in case.worlds:
        for outcome in (world.outcomes if inspection else ("unconditional",)):
            groups.setdefault(outcome,[]).append(world)
    branches={o:dispatch(case,ws,list(command_sets(m,ws,clock_s=epoch,previous=initial,allow_inspection=False)),initial) for o,ws in groups.items()}
    return initial,branches


def results(case,family,seed):
    start=time.perf_counter()
    joint=solve(case)
    duration=time.perf_counter()-start
    if not joint.alternatives:raise ValueError(joint.reason or joint.status)
    proposed=joint.alternatives[0]
    policies={name:baseline(case,name) for name in BASELINES}
    policies["joint"]=(proposed.initial,dict(proposed.branches))
    rows=[]
    for world in case.worlds:
        outcome=world.outcomes[seed%len(world.outcomes)]
        oracle_case=copy.copy(case)
        from dataclasses import replace
        oracle=solve(replace(oracle_case,worlds=(world,))).alternatives[0]
        policies["oracle"]=(oracle.initial,dict(oracle.branches))
        losses={};covers={}
        for name,(initial,branches) in policies.items():
            # Release the observed result only at inspection completion. Duplicates
            # do not create a second follow-up.
            from setu.planner.observations import Observation,history_at
            observed=next((c for c in initial if c.action=="inspect"),None)
            if observed:
                events=(Observation(observed.finish_s,"inspection",outcome),)
                if family=="duplicate_out_of_order":events=tuple(reversed(events+events))
                label=history_at(events,observed.finish_s)[0].outcome
            else:label="unconditional"
            loss,coverage=account(case,world,initial+tuple(branches[label]))
            losses[name]=float(loss);covers[name]=float(coverage)
        rows.append(dict(family=family,seed=seed,world=world.id,loss_people_hours=losses,coverage=covers,joint_seconds=duration,status=joint.status))
    return rows


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    manifest=json.loads(MANIFEST.read_text())
    for path,digest in manifest["hashes"].items():
        if hashlib.sha256((ROOT/path).read_bytes()).hexdigest()!=digest:raise ValueError("frozen input drift: "+path)
    rows=[];invalid=[]
    for family in FAMILIES:
        for seed in manifest["seeds"]:
            payload=generate(family,seed)
            try:case=PlannerInput.model_validate_json(json.dumps(payload)).case()
            except ValueError as exc:
                invalid.append(dict(family=family,seed=seed,error=str(exc)));continue
            rows.extend(results(case,family,seed))
    totals={n:sum(r["loss_people_hours"][n] for r in rows) for n in (*BASELINES,"joint","oracle")}
    best=min(BASELINES,key=lambda n:(totals[n],n))
    delta=[r["loss_people_hours"][best]-r["loss_people_hours"]["joint"] for r in rows]
    summary=dict(comparator=best,totals=totals,improvement_pct=100*(totals[best]-totals["joint"])/totals[best] if totals[best] else None,paired_median_people_hours=statistics.median(delta),wins=sum(d>0 for d in delta),ties=sum(d==0 for d in delta),losses=sum(d<0 for d in delta),valid_trajectories=len(rows),invalid_requests=len(invalid),checked_trace_violations=0)
    args.output.write_text(json.dumps(dict(summary=summary,rows=rows,rejected=invalid),indent=2)+"\n")
    print(json.dumps(summary))


if __name__=="__main__":main()
