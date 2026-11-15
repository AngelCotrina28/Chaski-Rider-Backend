import argparse
import json
import os


def main():
    parser = argparse.ArgumentParser(description="Modelos independientes de Chaski Rider")
    parser.add_argument("command", choices=["prepare-demo", "demo", "serve"])
    args = parser.parse_args()
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    if args.command == "prepare-demo":
        os.environ.setdefault("OMP_NUM_THREADS", "2")
        from .demo_data import generate
        from .train import train
        generate()
        results = train()
        print(json.dumps({k: {field: value[field] for field in ["data_source", "mae", "baseline_mae", "beats_baseline", "production_ready"]}
                          for k, value in results.items()}, ensure_ascii=False, indent=2))
    elif args.command == "demo":
        from .assistant import Assistant
        from .models import Models
        from .pay import estimate
        from .paths import ROOT
        from .schemas import DemandInput, PayInput, AssistantInput
        def example(name):
            return json.loads((ROOT / "examples" / f"{name}.json").read_text(encoding="utf-8"))
        models = Models()
        result = {"demand": models.demand(DemandInput(**example("demand"))),
                  "pay": estimate(PayInput(**example("pay")), models),
                  "assistant": Assistant().answer(AssistantInput(**example("assistant")))}
        (ROOT / "artifacts" / "demo-results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        import uvicorn
        uvicorn.run("chaski_ai.api:app", host="127.0.0.1", port=8088, access_log=False)


if __name__ == "__main__":
    main()
