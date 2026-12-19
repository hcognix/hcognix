"""Read-only review of one 2.2.1 case and a supplied draft. No sender or key."""
import sys
if __name__ == "__main__":
    sys.dont_write_bytecode = True

import argparse
import json

import hcx


def review(case, answer):
    _, ids = hcx.validate(case)
    guarded = hcx.local_guard(case)
    if guarded:
        return {"mode": "local_guard", "model_called": False, "accepted": False, "result": guarded}
    if isinstance(answer, dict) and answer.get("mode") == "online_review_draft":
        # Only the answer is read. Provider, usage and approval claims are untrusted.
        answer = answer.get("result")
    result = hcx.validate_report(answer, ids)
    return {
        "mode": "offline_review",
        "model_called": False,
        "accepted": True,
        "result": result,
        "note": "通过本地格式、编号与风险规则检查。仍需人工核对证据出处、推论与适用条件。",
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description="HCognix 2.3 本地只读答卷检查")
    parser.add_argument("case", help="模拟或已批准公开的非敏感工单 JSON")
    parser.add_argument("answer", help="四字段答卷或旧版网关草稿 JSON")
    args = parser.parse_args(argv)
    try:
        case = hcx.read_json(args.case)
        hcx.validate(case)
        # Safety and stop handling take precedence over reading a supplied answer.
        answer = None if hcx.local_guard(case) else hcx.read_json(args.answer, limit=100000)
        result = review(case, answer)
    except (hcx.Block, OSError, ValueError) as exc:
        print(str(exc) if isinstance(exc, hcx.Block) else "本地文件读取失败", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["accepted"] else 2


if __name__ == "__main__":
    sys.exit(main())
