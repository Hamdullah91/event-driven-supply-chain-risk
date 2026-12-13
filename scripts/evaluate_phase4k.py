"""Phase 4K bounded reproducible evaluation; never writes the research graph.

Offline mode reruns reviewed annotation benchmark and controlled arithmetic.
Optional live mode reads graph and HTTP, optional model mode uses local weights.
All output is written to the explicitly supplied evidence directory.
"""
from __future__ import annotations
import argparse
from collections import Counter
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import platform
import statistics
import subprocess
import time

def dump(path, value):
    path.write_text(json.dumps(value, indent=2, default=str), encoding="utf-8")

def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def offline(output):
    import scripts.evaluate_sec_relation_extractor as nlp
    from src.risk.evaluation import evaluate_default_risk_scenarios
    import spacy
    nlp.REPORT_PATH=output/"sec-relations.json"
    nlp.MISMATCH_PATH=output/"sec-mismatches.jsonl"
    nlp.main()
    rows=[]
    severities={"high":.75,"medium":.5,"critical":1.0}
    for item in evaluate_default_risk_scenarios():
        observed=[item.one_hop.propagated_risk,item.two_hop.propagated_risk,item.three_hop.propagated_risk]
        expected=[severities[item.scenario.severity]*math.prod(item.scenario.dependency_weights[:h])*.7**(h-1) for h in (1,2,3)]
        assert all(math.isclose(a,b,rel_tol=1e-12,abs_tol=1e-12) for a,b in zip(observed,expected))
        rows.append({"scenario":asdict(item.scenario),"expected":expected,"observed":observed})
    result={"annotation_sha256":sha(nlp.GOLD_PATH),"spacy":spacy.__version__,"pipeline":spacy.load("en_core_web_sm").meta["version"],"relation_evaluation":json.loads(nlp.REPORT_PATH.read_text()),"risk_scenarios":rows}
    dump(output/"offline-evaluation.json",result)
    print("PHASE4K_OFFLINE="+json.dumps(result))

def live(output):
    from scripts.audit_phase4h_contracts import audit
    from src.graph.connection import Neo4jConnection
    conn=Neo4jConnection()
    try:
        report,nodes,links=audit(conn)
        from src.nlp.validation.relationship_rules import VALID_RELATIONSHIPS
        from src.graph.geography_repository import ALLOWED as GEOGRAPHY_RULES
        rules=set(VALID_RELATIONSHIPS)|GEOGRAPHY_RULES
        invalid=Counter((nodes[a][0].type,k,nodes[b][0].type) for a,k,b,_,_ in links if (nodes[a][0].type,k,nodes[b][0].type) not in rules)
        report["relationship_types_outside_documented_rules"]=[{"source":a,"type":k,"target":b,"count":count} for (a,k,b),count in sorted(invalid.items())]
        report["canonical_duplicate_count"]=0  # audit rejects missing or duplicate canonical identity
        report["parallel_relationship_groups"]=sum(v>1 for v in Counter((a,k,b) for a,k,b,_,_ in links).values())
        incident={r[0] for r in links}|{r[2] for r in links}
        report["orphans_by_type"]=dict(Counter(ref.type for key,(ref,_) in nodes.items() if key not in incident))
        # Fingerprint only canonical identity and graph properties, never raw data.
        def fingerprint(n,l):
            payload={"nodes":sorted((k,dict(p)) for k,(_,p) in n.items()),"links":sorted(l,key=lambda r:(r[0],r[1],r[2],r[3]))}
            return hashlib.sha256(json.dumps(payload,sort_keys=True,default=str).encode()).hexdigest()
        report["graph_sha256"]=fingerprint(nodes,links)
        again,n2,l2=audit(conn)
        assert report["graph_sha256"]==fingerprint(n2,l2),"Graph changed during read-only audit"
        dump(output/"graph-evaluation.json",report)
        print("PHASE4K_GRAPH="+json.dumps({k:v for k,v in report.items() if k not in ("events","locations")}))
    finally:
        conn.close()

def model(output):
    import os
    os.environ["HF_HUB_OFFLINE"]="1"
    os.environ["TRANSFORMERS_OFFLINE"]="1"
    import torch
    from datasets import load_from_disk
    from sklearn.metrics import classification_report,confusion_matrix
    from src.ml.event_classifier import EventClassifier
    from src.config.settings import Settings
    path=Path(Settings.EVENT_CLASSIFIER_MODEL_PATH)
    weights=path/"model.safetensors"
    if not weights.is_file():
        raise FileNotFoundError("Expected trained local model.safetensors missing; no download or retraining")
    classifier=EventClassifier(path,max_length=Settings.EVENT_CLASSIFIER_MAX_LENGTH,confidence_threshold=Settings.EVENT_CLASSIFIER_CONFIDENCE_THRESHOLD)
    dataset=load_from_disk("data/event_classifier/processed")
    test=dataset["test"]
    # Stored token IDs are the held-out evaluation input; do not reconstruct
    # text from decoded tokens or change the original split.
    truth=[];pred=[];confidence=[];runtime_pred=[];runtime_confidence=[];token_parity=0
    with torch.inference_mode():
        for row in test:
            inputs={k:torch.tensor([row[k]],device=classifier.device) for k in ("input_ids","attention_mask")}
            probs=classifier.model(**inputs).logits.softmax(dim=-1)[0]
            v,i=probs.max(dim=0)
            truth.append(int(row["label"]));pred.append(int(i));confidence.append(float(v))
            token_parity+=int(classifier.tokenizer(row["text"],truncation=True,max_length=classifier.max_length)["input_ids"]==row["input_ids"])
            runtime=classifier.classify(row["text"])
            runtime_pred.append(runtime.event_type);runtime_confidence.append(runtime.confidence)
    ids=sorted(classifier.model.config.id2label)
    labels=[classifier.model.config.id2label[i] for i in ids]
    report={"model_sha256":sha(weights),"tokenizer_sha256":sha(path/"tokenizer.json"),"split_sizes":{k:len(v) for k,v in dataset.items()},"test_file_sha256":sha(Path("data/event_classifier/processed/test/data-00000-of-00001.arrow")),"device":str(classifier.device),"torch":torch.__version__,"runtime_threshold":classifier.confidence_threshold,"max_length":classifier.max_length,"test_source_distribution":dict(Counter(test["source"])),"runtime_token_parity":token_parity,"runtime_prediction_parity":sum(classifier.model.config.id2label[p]==r for p,r in zip(pred,runtime_pred)),"runtime_max_confidence_delta":max(abs(a-b) for a,b in zip(confidence,runtime_confidence)),"labels":labels,"metrics":classification_report(truth,pred,labels=ids,target_names=labels,output_dict=True,zero_division=0),"confusion_matrix":confusion_matrix(truth,pred,labels=ids).tolist(),"confidence":{"min":min(confidence),"median":statistics.median(confidence),"max":max(confidence),"accepted_at_025":sum(v>=.25 for v in confidence),"accepted_at_070":sum(v>=.70 for v in confidence)}}
    dump(output/"classifier-evaluation.json",report)
    print("PHASE4K_CLASSIFIER="+json.dumps(report))

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--offline",action="store_true")
    p.add_argument("--live",action="store_true")
    p.add_argument("--model",action="store_true")
    a=p.parse_args()
    a.output.mkdir(parents=True,exist_ok=True)
    dump(a.output/"environment.json",{"sha":subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),"python":platform.python_version(),"platform":platform.platform()})
    # Collect independent failures without silently marking an unavailable
    # subsystem as passed; still produce the other requested evidence.
    status={}
    for name,enabled,fn in [("offline",a.offline,offline),("live",a.live,live),("model",a.model,model)]:
        if enabled:
            try:
                fn(a.output);status[name]={"status":"PASS"}
            except Exception as exc:
                status[name]={"status":"FAIL_OR_BLOCKED","error_type":type(exc).__name__}
                print("PHASE4K_"+name.upper()+"_FAILED="+type(exc).__name__)
    dump(a.output/"evaluation-status.json",status)
    if any(v["status"]!="PASS" for v in status.values()):raise SystemExit(1)

if __name__=="__main__":
    main()
